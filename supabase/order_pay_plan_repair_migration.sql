-- order_pay_plan_repair_migration.sql  (2026-12-21)
-- 2026-12-21 以前，开单时分期没有真正存进去（见 order_currency_method_migration.sql），首期已收的单因此不能再设后面几期和收款阶段。
-- 让店长可以补设：只限「系统里存成 1 期、但只收了一部分」的单，已收的期数和比例必须和收款记录一样。其他单规则不变。
-- 替换 order_pay_five_migration.sql 的 order_set_pay_plan；之后如重跑那个文件，要再跑一次本文件。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
CREATE OR REPLACE FUNCTION public.order_set_pay_plan(p_order uuid,p_splits jsonb,p_stages jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; cur numeric[]; nw numeric[]; n integer; i integer; txt text; missing boolean;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','cancelled','closed','completed','after_sales') OR o.payment_status='paid' THEN RAISE EXCEPTION '这张单现在的状态不能改分期'; END IF;
 IF jsonb_typeof(p_splits) IS DISTINCT FROM 'array' OR jsonb_array_length(p_splits) NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION '分期只能是 1 至 5 期'; END IF;
 cur:=_order_splits(to_jsonb(o)->'pay_splits',o.installments); nw:=_order_splits(p_splits,NULL); n:=array_length(nw,1);
 IF EXISTS(SELECT 1 FROM unnest(nw) v WHERE v IS NULL OR v<1 OR v<>trunc(v)) OR (SELECT sum(v) FROM unnest(nw) v)<>100 THEN
  RAISE EXCEPTION '每期都要填整数，加起来要等于 100%%'; END IF;
 IF NOT _pay_stages_ok(p_stages,n) THEN RAISE EXCEPTION '收款阶段不正确：后一期不能比前一期更早收'; END IF;
 -- 开单时分期没存进去的单（只存成 1 期，却只收了一部分）：可以补设，但已收那几期的比例要和收款记录一样
 missing:=array_length(cur,1)=1 AND coalesce((SELECT sum(pct) FROM order_payments WHERE order_id=p_order),0) BETWEEN 1 AND 99;
 IF missing AND EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND (seq>n OR pct IS DISTINCT FROM nw[seq])) THEN
  RAISE EXCEPTION '已收款的那一期比例要和收款记录一样'; END IF;
 IF NOT missing AND nw<>cur AND (o.status<>'pending_payment' OR o.payment_status<>'unpaid' OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order)) THEN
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
REVOKE ALL ON FUNCTION public.order_set_pay_plan(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_set_pay_plan(uuid,jsonb,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

-- 还没收齐、分期没存好或没设收款阶段的单
SELECT o.order_no AS 订单, o.status AS 状态, o.installments AS 期数, o.pay_splits::text AS 比例, coalesce(o.pay_stages::text,'没设定') AS 收款阶段,
 (SELECT coalesce(sum(pct),0) FROM order_payments WHERE order_id=o.id) AS 已收百分比
FROM orders o WHERE o.payment_status='partial' AND o.status NOT IN ('cancelled','closed','completed') ORDER BY o.created_at DESC LIMIT 50;
