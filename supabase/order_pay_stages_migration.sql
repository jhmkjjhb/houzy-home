-- order_pay_stages_migration.sql  (2026-12-21, user confirmed)
-- 分期可以选「什么时候收」：before_ship 发货前 / on_arrival 到货时 / on_completion 完工签收前（只限第 3 期）。
-- 到了阶段没付清就挡住：发货入口有店里、厂家、仓库，所以检查放在数据库，从哪边点都一样。
-- 店长及以上可填原因放行；客户签收前必须付清 100%（customer_submit_signature）不变，也不能放行。
-- 没选过阶段的旧单（pay_stages 为 NULL）完全照旧。
-- 依赖：order_visibility_migration.sql、order_drafts_migration.sql。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pay_stages jsonb;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pay_stage_waivers jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 各期占比：和付款链接的算法一致
CREATE OR REPLACE FUNCTION public._order_splits(p_splits jsonb,p_n integer)
RETURNS numeric[] LANGUAGE plpgsql IMMUTABLE SET search_path=public,pg_temp AS $$
DECLARE r numeric[]; n integer:=greatest(coalesce(p_n,1),1); e numeric;
BEGIN
 IF jsonb_typeof(p_splits)='array' AND jsonb_array_length(p_splits)>0 THEN
  SELECT array_agg(v::numeric ORDER BY i) INTO r FROM jsonb_array_elements_text(p_splits) WITH ORDINALITY t(v,i); RETURN r;
 END IF;
 e:=floor(100.0/n); r:=array_fill(e,ARRAY[n]); r[n]:=100-e*(n-1); RETURN r;
END $$;

-- 第 1 期是订金（null）；后面每期一个阶段，不能比前一期更早；完工签收前只限第 3 期
CREATE OR REPLACE FUNCTION public._pay_stages_ok(p_stages jsonb,p_n integer)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public,pg_temp AS $$
DECLARE i integer; k integer; prev integer:=0;
BEGIN
 IF jsonb_typeof(p_stages) IS DISTINCT FROM 'array' OR jsonb_array_length(p_stages)<>p_n OR p_stages->>0 IS NOT NULL THEN RETURN false; END IF;
 FOR i IN 1..p_n-1 LOOP
  k:=CASE p_stages->>i WHEN 'before_ship' THEN 1 WHEN 'on_arrival' THEN 2 WHEN 'on_completion' THEN 3 END;
  IF k IS NULL OR k<prev OR (k=3 AND i<2) THEN RETURN false; END IF;
  prev:=k;
 END LOOP;
 RETURN true;
END $$;

-- 到这个关口（1=发货 2=安装）还没付清的最早一期；没有就返回 NULL
CREATE OR REPLACE FUNCTION public._pay_stage_unpaid_seq(o public.orders,p_gate integer)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s numeric[]; i integer; need numeric:=0; paid numeric; k integer;
BEGIN
 IF o.pay_stages IS NULL THEN RETURN NULL; END IF;
 s:=_order_splits(to_jsonb(o)->'pay_splits',o.installments);
 SELECT coalesce(sum(pct),0) INTO paid FROM order_payments
  WHERE order_id=o.id AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL);
 FOR i IN 1..array_length(s,1) LOOP
  need:=need+s[i];
  k:=CASE o.pay_stages->>(i-1) WHEN 'before_ship' THEN 1 WHEN 'on_arrival' THEN 2 WHEN 'on_completion' THEN 3 ELSE 0 END;
  IF k BETWEEN 1 AND p_gate AND paid<need
   AND NOT coalesce(o.pay_stage_waivers,'{}'::jsonb) ? (o.pay_stages->>(i-1)) THEN RETURN i; END IF;
 END LOOP;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public._raise_pay_stage(p_seq integer,p_what text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 -- 厂家、仓库、物流只知道款没到，不给期数和金额
 IF coalesce(auth_user_level(),0)>=1 THEN
  RAISE EXCEPTION '第 % 期款还没付清，不能%。请到「付款进度」确认收款，或由店长填写原因放行。',p_seq,p_what;
 END IF;
 RAISE EXCEPTION '货款未到，请联系门店';
END $$;

CREATE OR REPLACE FUNCTION public._guard_order_pay_stage()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE rpc boolean:=current_setting('houzy.pay_plan_rpc',true) IS NOT DISTINCT FROM 'on'; q integer; n integer;
BEGIN
 n:=array_length(_order_splits(to_jsonb(NEW)->'pay_splits',NEW.installments),1);
 IF TG_OP='INSERT' THEN
  IF coalesce(NEW.pay_stage_waivers,'{}'::jsonb)<>'{}'::jsonb THEN RAISE EXCEPTION '放行只能由店长在付款进度里办理'; END IF;
  IF NEW.pay_stages IS NOT NULL AND NOT _pay_stages_ok(NEW.pay_stages,n) THEN RAISE EXCEPTION '收款阶段不正确'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.pay_stages IS DISTINCT FROM OLD.pay_stages AND NEW.pay_stages IS NOT NULL AND NOT _pay_stages_ok(NEW.pay_stages,n) THEN
  RAISE EXCEPTION '收款阶段不正确：后一期不能比前一期更早收';
 END IF;
 IF NOT rpc AND (NEW.pay_stage_waivers IS DISTINCT FROM OLD.pay_stage_waivers OR (OLD.pay_stages IS NOT NULL AND
   (NEW.pay_stages IS DISTINCT FROM OLD.pay_stages OR (to_jsonb(NEW)->'pay_splits') IS DISTINCT FROM (to_jsonb(OLD)->'pay_splits') OR NEW.installments IS DISTINCT FROM OLD.installments))) THEN
  RAISE EXCEPTION '分期和收款阶段只能由店长在付款进度里修改';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  IF NEW.status IN ('shipped','in_transit','arrived') AND OLD.status NOT IN ('shipped','in_transit','arrived','installing') THEN
   q:=_pay_stage_unpaid_seq(NEW,1); IF q IS NOT NULL THEN PERFORM _raise_pay_stage(q,'发货'); END IF;
  ELSIF NEW.status='installing' THEN
   q:=_pay_stage_unpaid_seq(NEW,2); IF q IS NOT NULL THEN PERFORM _raise_pay_stage(q,'进入安装'); END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_order_pay_stage ON public.orders;
CREATE TRIGGER trg_guard_order_pay_stage BEFORE INSERT OR UPDATE ON public.orders
 FOR EACH ROW EXECUTE FUNCTION public._guard_order_pay_stage();

-- 单件商品发货（厂家发货、代厂家发货、仓库发货都走这里）
CREATE OR REPLACE FUNCTION public._guard_item_pay_stage()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; q integer;
BEGIN
 IF NEW.item_status IN ('shipped','arrived') AND coalesce(OLD.item_status,'pending') NOT IN ('shipped','arrived','damaged') THEN
  SELECT * INTO o FROM orders WHERE id=NEW.order_id;
  q:=_pay_stage_unpaid_seq(o,1); IF q IS NOT NULL THEN PERFORM _raise_pay_stage(q,'发货'); END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_item_pay_stage ON public.order_items;
CREATE TRIGGER trg_guard_item_pay_stage BEFORE UPDATE OF item_status ON public.order_items
 FOR EACH ROW EXECUTE FUNCTION public._guard_item_pay_stage();

CREATE OR REPLACE FUNCTION public._pay_plan_actor(p_order uuid)
RETURNS public.profiles LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE;
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active=true;
 IF me.id IS NULL OR coalesce(auth_user_level(),0)<2 OR NOT _order_visible(p_order) THEN
  RAISE EXCEPTION '只有这张单的店长及以上可以操作';
 END IF;
 RETURN me;
END $$;

-- 改分期 / 改收款阶段：有收款记录后只能改还没收的那几期的阶段
CREATE OR REPLACE FUNCTION public.order_set_pay_plan(p_order uuid,p_splits jsonb,p_stages jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; cur numeric[]; nw numeric[]; n integer; i integer; txt text;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','cancelled','closed','completed','after_sales') OR o.payment_status='paid' THEN RAISE EXCEPTION '这张单现在的状态不能改分期'; END IF;
 IF jsonb_typeof(p_splits) IS DISTINCT FROM 'array' OR jsonb_array_length(p_splits) NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION '分期只能是 1 至 3 期'; END IF;
 cur:=_order_splits(to_jsonb(o)->'pay_splits',o.installments); nw:=_order_splits(p_splits,NULL); n:=array_length(nw,1);
 IF EXISTS(SELECT 1 FROM unnest(nw) v WHERE v IS NULL OR v<1 OR v<>trunc(v)) OR (SELECT sum(v) FROM unnest(nw) v)<>100 THEN
  RAISE EXCEPTION '每期都要填整数，加起来要等于 100%%'; END IF;
 IF NOT _pay_stages_ok(p_stages,n) THEN RAISE EXCEPTION '收款阶段不正确：后一期不能比前一期更早收'; END IF;
 IF nw<>cur AND (o.status<>'pending_payment' OR o.payment_status<>'unpaid' OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order)) THEN
  RAISE EXCEPTION '这张单已有收款记录，不能再改分期比例'; END IF;
 IF o.pay_stages IS NOT NULL THEN
  FOR i IN 1..n LOOP
   IF EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND seq=i) AND p_stages->(i-1) IS DISTINCT FROM o.pay_stages->(i-1) THEN
    RAISE EXCEPTION '第 % 期已收款，不能再改收款阶段',i; END IF;
  END LOOP;
 END IF;
 PERFORM set_config('houzy.pay_plan_rpc','on',true);
 -- 阶段改了，之前的放行作废
 UPDATE orders SET installments=n,pay_splits=(jsonb_populate_record(o,jsonb_build_object('pay_splits',p_splits))).pay_splits,pay_stages=p_stages,updated_at=now(),
  pay_stage_waivers=CASE WHEN o.pay_stages IS DISTINCT FROM p_stages OR nw<>cur THEN '{}'::jsonb ELSE pay_stage_waivers END WHERE id=p_order;
 PERFORM set_config('houzy.pay_plan_rpc','off',true);
 SELECT string_agg('第'||k||'期 '||nw[k]||'%'||CASE p_stages->>(k-1) WHEN 'before_ship' THEN '（发货前收）' WHEN 'on_arrival' THEN '（到货时收）' WHEN 'on_completion' THEN '（完工签收前收）' ELSE '' END,'，' ORDER BY k)
  INTO txt FROM generate_series(1,n) k;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'',me.id,me.role,me.name,CASE WHEN n=1 THEN '改分期：全款一次付清' ELSE '分期与收款阶段：'||txt END);
 RETURN jsonb_build_object('ok',true);
END $$;

CREATE OR REPLACE FUNCTION public.order_waive_pay_stage(p_order uuid,p_stage text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; q integer;
BEGIN
 me:=_pay_plan_actor(p_order);
 IF p_stage IS NULL OR p_stage NOT IN ('before_ship','on_arrival') THEN RAISE EXCEPTION '这个阶段不能放行'; END IF;
 IF length(btrim(coalesce(p_reason,'')))=0 OR length(p_reason)>500 THEN RAISE EXCEPTION '请填写 500 字以内的放行原因'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','pending_payment','cancelled','closed','completed','after_sales') THEN RAISE EXCEPTION '这张单现在的状态不能放行'; END IF;
 IF p_stage='on_arrival' AND o.needs_install=false THEN RAISE EXCEPTION '不用安装的单，付清才能签收，不能放行'; END IF;
 IF NOT coalesce(o.pay_stages,'[]'::jsonb) ? p_stage THEN RAISE EXCEPTION '这张单没有设在这个阶段收款'; END IF;
 q:=_pay_stage_unpaid_seq(o,CASE p_stage WHEN 'before_ship' THEN 1 ELSE 2 END);
 IF q IS NULL THEN RAISE EXCEPTION '这个阶段的款已付清或已放行'; END IF;
 PERFORM set_config('houzy.pay_plan_rpc','on',true);
 UPDATE orders SET pay_stage_waivers=pay_stage_waivers||jsonb_build_object(p_stage,jsonb_build_object('by',me.name,'at',now())),updated_at=now() WHERE id=p_order;
 PERFORM set_config('houzy.pay_plan_rpc','off',true);
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'',me.id,me.role,me.name,'⚠ 未付清先放行：'||CASE p_stage WHEN 'before_ship' THEN '允许先发货' ELSE '允许先安装' END||'；原因：'||btrim(p_reason));
 RETURN jsonb_build_object('ok',true);
END $$;

REVOKE ALL ON FUNCTION public._pay_stage_unpaid_seq(public.orders,integer),public._raise_pay_stage(integer,text),
 public._pay_plan_actor(uuid),public.order_set_pay_plan(uuid,jsonb,jsonb),public.order_waive_pay_stage(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_set_pay_plan(uuid,jsonb,jsonb),public.order_waive_pay_stage(uuid,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
