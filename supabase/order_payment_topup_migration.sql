-- order_payment_topup_migration.sql  (2026-12-27)
-- 商品单收款改成和整装一样：期数和每期应收不变，一期可以分几次收，收满才算这一期收齐；多收的自动补到下一期。
--   以前：少收也算这一期收完，差额推到后面，最后一期少收就多出一期「余款」。
-- order_payments.partial=true：这一期先收的一部分（比例记 0），不算收齐；补满的那一笔 partial=false、记这一期的比例。
--   所以按比例算进度、挡发货的地方照旧；看「这一期收了没有」的地方都要加 NOT partial。
-- 先跑 order_record_payment_actual / payment_slip_duplicate / order_finance_recon。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.order_payments ADD COLUMN IF NOT EXISTS partial boolean NOT NULL DEFAULT false;
ALTER TABLE public.order_payments DROP CONSTRAINT IF EXISTS order_payments_order_id_seq_key;
CREATE UNIQUE INDEX IF NOT EXISTS order_payments_one_full_per_seq ON public.order_payments(order_id,seq) WHERE NOT partial;
CREATE INDEX IF NOT EXISTS order_payments_order_seq ON public.order_payments(order_id,seq);

CREATE OR REPLACE FUNCTION public._order_extra_due(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT EXISTS(SELECT 1 FROM orders o, unnest(_order_splits(to_jsonb(o)->'pay_splits',o.installments)) WITH ORDINALITY t(v,i)
  WHERE o.id=p_order AND v=0 AND NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=o.id AND p.seq=i AND NOT p.partial AND (p.method IS DISTINCT FROM 'cash' OR p.verified_at IS NOT NULL)));
$function$;

CREATE OR REPLACE FUNCTION public._pay_stage_unpaid_seq(o orders, p_gate integer)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s numeric[]; i integer; need numeric:=0; paid numeric; k integer;
BEGIN
 IF o.pay_stages IS NULL THEN RETURN NULL; END IF;
 s:=_order_splits(to_jsonb(o)->'pay_splits',o.installments);
 SELECT coalesce(sum(pct),0) INTO paid FROM order_payments
  WHERE order_id=o.id AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL);
 FOR i IN 1..array_length(s,1) LOOP
  need:=need+s[i];
  k:=CASE o.pay_stages->>(i-1) WHEN 'before_ship' THEN 1 WHEN 'on_arrival' THEN 2 WHEN 'on_completion' THEN 3 ELSE 0 END;
  IF k BETWEEN 1 AND p_gate
   AND (paid<need OR (s[i]=0 AND NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND seq=i AND NOT partial AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL))))
   AND NOT coalesce(o.pay_stage_waivers,'{}'::jsonb) ? (o.pay_stages->>(i-1)) THEN RETURN i; END IF;
 END LOOP;
 RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public._order_finance_plan(o orders)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s numeric[]; adj numeric[]; n int; base numeric; used numeric := 0; v numeric; r jsonb := '[]'; i int;
BEGIN
 IF jsonb_typeof(to_jsonb(o)->'pay_splits') = 'array' THEN SELECT array_agg(x::numeric ORDER BY k) INTO s FROM jsonb_array_elements_text(to_jsonb(o)->'pay_splits') WITH ORDINALITY z(x,k); END IF;
 IF s IS NULL THEN RETURN jsonb_build_array(o.amount); END IF;
 n := array_length(s,1);
 IF jsonb_typeof(o.pay_adjust) = 'array' AND jsonb_array_length(o.pay_adjust) = n THEN
  SELECT array_agg(x::numeric ORDER BY k) INTO adj FROM jsonb_array_elements_text(o.pay_adjust) WITH ORDINALITY z(x,k);
 ELSE adj := array_fill(0::numeric, ARRAY[n]); END IF;
 base := o.amount - (SELECT sum(x) FROM unnest(adj) x);
 FOR i IN 1..n LOOP
  SELECT sum(p.amount) INTO v FROM order_payments p WHERE p.order_id = o.id AND p.seq = i HAVING bool_or(NOT p.partial);
  IF v IS NULL THEN v := CASE WHEN i = n THEN o.amount - used ELSE round(base*s[i]/100,2) + adj[i] END; END IF;
  used := used + v; r := r || to_jsonb(round(v,2));
 END LOOP;
 RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public._order_payment_quote(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE o orders%ROWTYPE;doc jsonb;currency text;n integer;splits numeric[];s integer;total numeric;recorded numeric;due numeric;
 stop_with text;each numeric;adj numeric[];
BEGIN
 SELECT * INTO o FROM orders WHERE id=p_order;
 IF o.id IS NULL THEN RETURN jsonb_build_object('payable',false,'reason','not_found'); END IF;
 doc:=to_jsonb(o);currency:=upper(coalesce(doc->>'currency','MYR'));total:=o.amount;
 IF o.status='draft' OR o.draft_pending THEN stop_with:='draft';
 ELSIF lower(coalesce(o.status,'')) IN ('cancelled','canceled','closed','void','refunded') THEN stop_with:='closed';
 ELSIF o.status='pending_payment' AND o.payment_status='unpaid' AND _order_hold_deadline(o.id)<=now()
  AND NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order) THEN stop_with:='expired';
 ELSIF currency<>'MYR' THEN stop_with:='currency';
 ELSIF coalesce(total,0)<=0 THEN stop_with:='invalid_amount';
 ELSIF o.payment_status='paid' OR lower(coalesce(doc->>'hitpay_status','')) IN ('completed','paid','succeeded','success') THEN stop_with:='paid';
 ELSIF lower(coalesce(doc->>'hitpay_status',''))='review' THEN stop_with:='review';
 ELSIF EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND method='cash' AND verified_at IS NULL) THEN stop_with:='pending_verify';
 END IF;
 IF stop_with IS NOT NULL THEN RETURN jsonb_build_object('payable',false,'reason',stop_with); END IF;
 IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN
  SELECT array_agg((v)::numeric ORDER BY i) INTO splits FROM jsonb_array_elements_text(doc->'pay_splits') WITH ORDINALITY t(v,i);
  n:=array_length(splits,1);
 ELSE
  n:=greatest(coalesce((doc->>'installments')::integer,1),1);each:=floor(100.0/n);
  splits:=array_fill(each,ARRAY[n]);splits[n]:=100-each*(n-1);
 END IF;
 -- 补录加的钱单独分摊：先按百分比算原来的金额，再加这一期分到的
 IF jsonb_typeof(o.pay_adjust)='array' AND jsonb_array_length(o.pay_adjust)=n THEN
  SELECT array_agg((v)::numeric ORDER BY i) INTO adj FROM jsonb_array_elements_text(o.pay_adjust) WITH ORDINALITY t(v,i);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 SELECT min(g) INTO s FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=p_order AND p.seq=g AND NOT p.partial);
 IF s IS NULL THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 SELECT coalesce(sum(p.amount),0) INTO recorded FROM order_payments p WHERE p.order_id=p_order;
 due:=CASE WHEN s=n THEN total-recorded ELSE round((total-(SELECT sum(v) FROM unnest(adj) v))*splits[s]/100,2)+adj[s]
  -(SELECT coalesce(sum(p.amount),0) FROM order_payments p WHERE p.order_id=p_order AND p.seq=s) END;
 due:=least(due,total-recorded); -- 不能超过整张单还欠的；这一期已经先收了一部分的，只收还差的
 IF due<=0 THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 RETURN jsonb_build_object('payable',true,'seq',s,'installments',n,'pct',splits[s],'amount',due,'currency',currency,'order_no',o.order_no);
END $function$;

CREATE OR REPLACE FUNCTION public.hitpay_record_payment(p_request text, p_reference text, p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE l order_payment_links%ROWTYPE;o orders%ROWTYPE;q jsonb;paid numeric;expected numeric;doc jsonb;first_pct numeric;counted numeric;s integer;n integer;splits numeric[];each numeric;remaining numeric;fully boolean:=false;
BEGIN
 SELECT * INTO l FROM order_payment_links WHERE payment_request_id=p_request;
 IF l.id IS NOT NULL THEN SELECT * INTO o FROM orders WHERE id=l.order_id FOR UPDATE;
 ELSE
  SELECT * INTO o FROM orders WHERE hitpay_payment_id=p_request AND p_request IS NOT NULL FOR UPDATE;
  IF o.id IS NULL THEN SELECT * INTO o FROM orders WHERE order_no=p_reference AND p_reference IS NOT NULL FOR UPDATE; END IF;
 END IF;
 IF o.id IS NULL THEN RETURN jsonb_build_object('result','ignored'); END IF;
 SELECT * INTO l FROM order_payment_links WHERE id=l.id;
 IF l.status='paid' OR (l.id IS NULL AND o.hitpay_paid_at IS NOT NULL AND o.hitpay_payment_id=p_request) THEN RETURN jsonb_build_object('result','duplicate','order_id',o.id); END IF;
 IF l.status='review' OR (l.id IS NULL AND o.hitpay_status='review' AND o.hitpay_payment_id=p_request) THEN RETURN jsonb_build_object('result','review','order_id',o.id); END IF;
 paid:=coalesce(p_amount,l.amount);
 q:=_order_payment_quote(o.id);expected:=(q->>'amount')::numeric;
 s:=(q->>'seq')::integer;
 IF paid IS NULL OR NOT coalesce((q->>'payable')::boolean,false) OR (l.id IS NOT NULL AND (l.seq<>s OR paid<>expected)) OR (l.id IS NULL AND paid<>expected AND paid<>o.amount-(SELECT coalesce(sum(amount),0) FROM order_payments WHERE order_id=o.id)) THEN
  -- Money arrived that does not match. Never mark it paid; a person decides.
  UPDATE order_payment_links SET status='review',paid_amount=paid,paid_at=now() WHERE id=l.id;
  UPDATE orders SET hitpay_status='review' WHERE id=o.id;
  PERFORM _hitpay_log(o.id,o.status,'HitPay 收到 '||coalesce(paid::text,'未知金额')||'，与当前应收 '||coalesce(expected::text,'无')||' 不符，未计入，请店长核对');
  RETURN jsonb_build_object('result','review','order_id',o.id);
 END IF;
 doc:=to_jsonb(o);
 n:=(q->>'installments')::integer;
 IF l.id IS NULL AND paid<>expected THEN
  -- An older whole-order link settled everything still unpaid: credit each remaining installment.
  IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN
   SELECT array_agg((v)::numeric ORDER BY i) INTO splits FROM jsonb_array_elements_text(doc->'pay_splits') WITH ORDINALITY t(v,i);
  ELSE each:=floor(100.0/n);splits:=array_fill(each,ARRAY[n]);splits[n]:=100-each*(n-1); END IF;
  remaining:=paid;
  FOR s IN SELECT g FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=o.id AND p.seq=g AND NOT p.partial) ORDER BY g LOOP
   each:=CASE WHEN s=n THEN remaining ELSE greatest(round(o.amount*splits[s]/100,2)-(SELECT coalesce(sum(p.amount),0) FROM order_payments p WHERE p.order_id=o.id AND p.seq=s),0) END;remaining:=remaining-each;
   INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at) VALUES(o.id,s,splits[s],each,'hitpay',now(),now());
  END LOOP;
 ELSE
  INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at) VALUES(o.id,s,(q->>'pct')::numeric,paid,'hitpay',now(),now());
 END IF;
 UPDATE order_payment_links SET status='paid',paid_amount=paid,paid_at=now() WHERE id=l.id;
 UPDATE order_payment_links SET status='superseded' WHERE order_id=o.id AND status='open' AND seq=l.seq AND id<>l.id;
 SELECT coalesce(sum(pct) FILTER(WHERE method<>'cash' OR verified_at IS NOT NULL),0) INTO counted FROM order_payments WHERE order_id=o.id;
 IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN first_pct:=(doc->'pay_splits'->>0)::numeric;
 ELSE first_pct:=CASE WHEN n=1 THEN 100 ELSE floor(100.0/n) END; END IF;
 fully:=NOT coalesce((_order_payment_quote(o.id)->>'payable')::boolean,false) OR (counted>=100 AND NOT _order_extra_due(o.id));
 -- Progress only moves forward: only an order still awaiting payment becomes paid.
 UPDATE orders SET payment_status=CASE WHEN fully THEN 'paid' ELSE 'partial' END,
  status=CASE WHEN status='pending_payment' AND counted>=first_pct THEN 'paid' ELSE status END,
  hitpay_status=CASE WHEN fully THEN 'completed' ELSE 'partial' END,
  hitpay_paid_at=CASE WHEN fully THEN now() ELSE hitpay_paid_at END,
  hitpay_amount=CASE WHEN fully THEN amount ELSE hitpay_amount END
 WHERE id=o.id;
 PERFORM _hitpay_log(o.id,o.status,'HitPay 收款 '||paid::text||(CASE WHEN n>1 THEN '（第'||coalesce(l.seq::text,'余下各')||'期）' ELSE '' END));
 RETURN jsonb_build_object('result','recorded','order_id',o.id,'fully_paid',fully);
END $function$;

CREATE OR REPLACE FUNCTION public.auto_expire_unpaid_orders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE item record;o orders%ROWTYPE;h order_payment_holds%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM payment_hold_policy WHERE singleton AND enabled) THEN RETURN; END IF;
 FOR item IN SELECT ord.id FROM orders ord JOIN order_payment_holds hold ON hold.order_id=ord.id
  WHERE ord.status='pending_payment' AND NOT ord.draft_pending AND ord.payment_status='unpaid' AND hold.expires_at<=now()
  ORDER BY ord.id LIMIT 500 FOR UPDATE OF ord SKIP LOCKED LOOP
  SELECT * INTO o FROM orders WHERE id=item.id;
  SELECT * INTO h FROM order_payment_holds WHERE order_id=item.id FOR UPDATE;
  IF o.status<>'pending_payment' OR o.draft_pending OR o.payment_status<>'unpaid' OR h.expires_at>now()
   OR o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success')
   OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND (pct>0 OR partial)) THEN CONTINUE; END IF;
  UPDATE orders SET status='cancelled',updated_at=now() WHERE id=o.id;
  UPDATE order_payment_holds SET expired_at=now(),updated_at=now() WHERE order_id=o.id;
  INSERT INTO order_logs(order_id,status,operator_role,operator_name,notes)
  VALUES(o.id,'cancelled','system','系统自动','待付款挂单到期作废；已延期'||h.extend_count||'/2次。保留订单及日志。');
 END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.extend_payment_hold(p_order_id uuid, p_days integer, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE o orders%ROWTYPE;h order_payment_holds%ROWTYPE;p payment_hold_policy%ROWTYPE;actor profiles%ROWTYPE;
BEGIN
 IF NOT _payment_hold_access(p_order_id) THEN RAISE EXCEPTION '无此门店订单操作权限'; END IF;
 IF length(trim(coalesce(p_reason,'')))=0 OR length(p_reason)>500 THEN RAISE EXCEPTION '请填写500字以内延期原因'; END IF;
 SELECT * INTO p FROM payment_hold_policy WHERE singleton=true;
 IF NOT p.enabled THEN RAISE EXCEPTION '挂单延期规则尚未启用'; END IF;
 IF p_days IS NULL OR p_days<1 OR p_days>60 THEN RAISE EXCEPTION '延长天数须为1至60的整数天'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 SELECT * INTO h FROM order_payment_holds WHERE order_id=p_order_id FOR UPDATE;
 IF h.order_id IS NULL OR o.status<>'pending_payment' OR o.draft_pending OR o.payment_status<>'unpaid' THEN RAISE EXCEPTION '仅未付款的待付款订单可延期'; END IF;
 IF o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success','review')
  OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND (pct>0 OR partial)) THEN RAISE EXCEPTION '已有付款或收款记录，请先核对付款状态'; END IF;
 IF h.expired_at IS NOT NULL OR h.expires_at<=now() THEN RAISE EXCEPTION '挂单已过期，不能通过延期恢复'; END IF;
 IF h.extend_count>=2 THEN RAISE EXCEPTION '延期次数已用完（2/2）'; END IF;
 IF h.expires_at+make_interval(days=>p_days)>coalesce(o.payment_window_started_at,o.created_at)+make_interval(days=>p.max_hold_days)
  THEN RAISE EXCEPTION '超过挂单上限：付款窗口起最长60天，请减少延长天数'; END IF;
 UPDATE order_payment_holds SET expires_at=expires_at+make_interval(days=>p_days),
  extend_count=extend_count+1,updated_at=now() WHERE order_id=p_order_id RETURNING * INTO h;
 UPDATE orders SET deadline_at=h.expires_at,updated_at=now() WHERE id=p_order_id;
 SELECT * INTO actor FROM profiles WHERE id=auth.uid();
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(o.id,o.status,actor.id,actor.role,actor.name,'待付款挂单延期第'||h.extend_count||'/2次，延长'||p_days||'天；原因：'||trim(p_reason));
 RETURN jsonb_build_object('expires_at',h.expires_at,'extend_count',h.extend_count);
END $function$;

CREATE OR REPLACE FUNCTION public.reactivate_cancelled_order(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE o orders%ROWTYPE; actor profiles%ROWTYPE; v_exp timestamptz := now() + interval '24 hours';
BEGIN
 IF NOT _payment_hold_access(p_order_id) THEN RAISE EXCEPTION '无此门店订单操作权限'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.status<>'cancelled' THEN RAISE EXCEPTION '只有「已取消」的订单可以重新启用'; END IF;
 IF o.payment_status<>'unpaid' OR o.hitpay_paid_at IS NOT NULL
  OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success')
  OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND (pct>0 OR partial))
  THEN RAISE EXCEPTION '这张单收过钱，不能直接启用，请用「管理员强制改状态」处理'; END IF;
 -- 先重设挂单期限，再改状态：状态触发器会把 deadline_at 同步成这个期限
 INSERT INTO order_payment_holds(order_id,expires_at) VALUES(o.id,v_exp)
 ON CONFLICT (order_id) DO UPDATE SET expires_at=v_exp, expired_at=NULL, updated_at=now();
 UPDATE orders SET status='pending_payment', completed_at=NULL, deadline_at=v_exp, updated_at=now() WHERE id=o.id;
 SELECT * INTO actor FROM profiles WHERE id=auth.uid();
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(o.id,'pending_payment',actor.id,actor.role,actor.name,'重新启用已取消订单，付款期限重新计 24 小时（至 '||to_char(v_exp AT TIME ZONE 'Asia/Kuala_Lumpur','MM-DD HH24:MI')||'）');
 RETURN jsonb_build_object('expires_at',v_exp);
END $function$;

CREATE OR REPLACE FUNCTION public.order_set_pay_plan(p_order uuid, p_splits jsonb, p_stages jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 IF missing AND EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND NOT partial AND (seq>n OR pct IS DISTINCT FROM nw[seq])) THEN
  RAISE EXCEPTION '已收款的那一期比例要和收款记录一样'; END IF;
 IF NOT missing AND nw<>cur AND (o.status<>'pending_payment' OR o.payment_status<>'unpaid' OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order)) THEN
  RAISE EXCEPTION '这张单已有收款记录，不能再改分期比例'; END IF;
 IF o.pay_stages IS NOT NULL THEN
  FOR i IN 1..n LOOP
   IF EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND seq=i AND NOT partial) AND p_stages->(i-1) IS DISTINCT FROM o.pay_stages->(i-1) THEN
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
END $function$;

CREATE OR REPLACE FUNCTION public._spread_order_addon()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s numeric[]; n integer; due integer[]; k integer; delta numeric; each numeric; got numeric; total numeric; base numeric; adj numeric[]; i integer; me profiles%ROWTYPE; note text; stage text; stages jsonb;
BEGIN
 IF TG_OP='INSERT' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF current_setting('houzy.pay_adjust_rpc',true) IS NOT DISTINCT FROM 'on' THEN RETURN NEW; END IF;
 NEW.pay_adjust:=OLD.pay_adjust;
 -- 分期重新设过，之前分摊的作废
 IF to_jsonb(NEW)->'pay_splits' IS DISTINCT FROM to_jsonb(OLD)->'pay_splits' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF NEW.amount IS NULL OR OLD.amount IS NULL OR NEW.amount=OLD.amount OR OLD.status='draft' OR OLD.draft_pending
  OR NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=NEW.id) THEN RETURN NEW; END IF;
 s:=_order_splits(to_jsonb(NEW)->'pay_splits',NEW.installments); n:=array_length(s,1);
 SELECT array_agg(g ORDER BY g) INTO due FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=NEW.id AND p.seq=g AND NOT p.partial);
 k:=coalesce(array_length(due,1),0);
 IF jsonb_typeof(OLD.pay_adjust)='array' AND jsonb_array_length(OLD.pay_adjust)=n THEN
  SELECT array_agg(v::numeric ORDER BY o) INTO adj FROM jsonb_array_elements_text(OLD.pay_adjust) WITH ORDINALITY t(v,o);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 SELECT * INTO me FROM profiles WHERE id=auth.uid();
 delta:=NEW.amount-OLD.amount;

 IF delta<0 THEN
  IF k=0 THEN RETURN NEW; END IF;
  SELECT coalesce(sum(amount),0),coalesce(sum(amount) FILTER(WHERE seq=due[1]),0) INTO total,got FROM order_payments WHERE order_id=NEW.id;
  i:=CASE WHEN got>0 THEN due[1] ELSE due[1]-1 END; -- 最后一个收过钱的期
  IF total>=NEW.amount THEN
   -- 调低后已收的够整张单（零头不收了、补录删掉）：后面没钱要收的期拿掉，这一期就是最后一期
   UPDATE order_payments SET partial=false,pct=(SELECT sum(v) FROM unnest(s[i:n]) v) WHERE id=(SELECT id FROM order_payments WHERE order_id=NEW.id AND seq=i
    ORDER BY (NOT partial) DESC,(method='cash' AND verified_at IS NULL) DESC NULLS LAST,paid_at DESC,id LIMIT 1);
   NEW:=jsonb_populate_record(NEW,jsonb_build_object('pay_splits',to_jsonb(s[1:i-1]||(SELECT sum(v) FROM unnest(s[i:n]) v)),'installments',i,'pay_adjust',to_jsonb(adj[1:i]),
    'pay_stages',CASE WHEN jsonb_typeof(NEW.pay_stages)='array' AND jsonb_array_length(NEW.pay_stages)=n THEN (SELECT jsonb_agg(v ORDER BY x) FROM jsonb_array_elements(NEW.pay_stages) WITH ORDINALITY z(v,x) WHERE x<=i) ELSE NEW.pay_stages END,
    'payment_status',CASE WHEN EXISTS(SELECT 1 FROM order_payments WHERE order_id=NEW.id AND method='cash' AND verified_at IS NULL) THEN NEW.payment_status ELSE 'paid' END));
   INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,'订单金额调低，已收的够整张单，后面没有款要收了');
  ELSIF got>0 AND i<n THEN
   -- 这一期先收了一部分，调低后够了：算收齐，多出来的补到下一期
   base:=NEW.amount-(SELECT sum(v) FROM unnest(adj) v);
   delta:=got-round(base*s[i]/100,2)-adj[i];
   IF delta>=0 THEN
    UPDATE order_payments SET partial=false,pct=s[i] WHERE id=(SELECT id FROM order_payments WHERE order_id=NEW.id AND seq=i
     ORDER BY (method='cash' AND verified_at IS NULL) DESC NULLS LAST,paid_at DESC,id LIMIT 1);
    IF delta>0 AND delta<round(base*s[i+1]/100,2)+adj[i+1] THEN adj[i]:=adj[i]+delta; adj[i+1]:=adj[i+1]-delta; NEW.pay_adjust:=to_jsonb(adj); END IF;
    INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,'订单金额调低，第 '||i||' 期已收的够了，算收齐');
   END IF;
  END IF;
  RETURN NEW;
 END IF;

 IF k>0 THEN
  each:=round(delta/k,2);
  FOR i IN 1..k LOOP adj[due[i]]:=adj[due[i]]+CASE WHEN i=k THEN delta-each*(k-1) ELSE each END; END LOOP;
  NEW.pay_adjust:=to_jsonb(adj);
  note:=CASE WHEN s[due[1]]=0 THEN ' 加到还没收的补录款' ELSE ' 平均分到还没收的第 '||array_to_string(due,'、')||' 期' END;
 ELSE
  -- 全部收齐后才加钱：后面多一期「补录款」。比例记 0，应收金额就是加的钱
  IF OLD.status IN ('completed','after_sales','closed','cancelled') OR n>=20
   OR (SELECT coalesce(sum(pct),0) FROM order_payments WHERE order_id=NEW.id)<100 THEN RETURN NEW; END IF;
  stage:=CASE WHEN OLD.status IN ('shipped','in_transit','arrived') THEN 'on_arrival' WHEN OLD.status IN ('installing','pending_confirm') THEN 'on_completion' ELSE 'before_ship' END;
  stages:=CASE WHEN jsonb_typeof(NEW.pay_stages)='array' AND jsonb_array_length(NEW.pay_stages)=n THEN NEW.pay_stages
   ELSE (SELECT jsonb_agg(CASE WHEN g=1 THEN 'null'::jsonb ELSE '"before_ship"'::jsonb END ORDER BY g) FROM generate_series(1,n) g) END;
  NEW:=jsonb_populate_record(NEW,jsonb_build_object('pay_splits',to_jsonb(s||0::numeric),'installments',n+1,'pay_adjust',to_jsonb(adj||delta),
   'pay_stages',stages||jsonb_build_array(stage),'payment_status','partial',
   -- 以前的放行只管以前的款
   'pay_stage_waivers',coalesce(NEW.pay_stage_waivers,'{}'::jsonb)-stage,
   'hitpay_status',CASE WHEN lower(coalesce(NEW.hitpay_status,'')) IN ('completed','paid','succeeded','success') THEN 'partial' ELSE NEW.hitpay_status END));
  note:=' 另立一期补录款（'||CASE stage WHEN 'before_ship' THEN '发货前收' WHEN 'on_arrival' THEN '安装前收' ELSE '签收前收' END||'），前面已收的不变';
 END IF;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,
  '订单金额 '||to_char(OLD.amount,'FM999999990.00')||' → '||to_char(NEW.amount,'FM999999990.00')||'，加的 '||to_char(delta,'FM999999990.00')||note);
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.order_record_payment(p_order uuid, p_seq integer, p_due numeric, p_amount numeric, p_method text, p_paid_on date DEFAULT NULL::date, p_reference text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_allow_dup boolean DEFAULT false, p_slip text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; s numeric[]; n integer; adj numeric[]; base numeric; due integer[]; t integer;
 want numeric; rest numeric; total_due numeric; part numeric; at_time timestamptz; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 ref text:=nullif(btrim(left(p_reference,200)),''); why text:=nullif(btrim(left(p_reason,200)),''); note text:=''; covered integer[]:='{}'; why_dup text;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','cancelled','closed') OR o.draft_pending THEN RAISE EXCEPTION '这张单现在的状态不能收款'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('cash','transfer','card','ewallet') THEN RAISE EXCEPTION '请选付款方式'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) THEN RAISE EXCEPTION '实收金额不正确'; END IF;
 IF p_paid_on>today THEN RAISE EXCEPTION '收款日期不能是将来'; END IF;

 s:=_order_splits(to_jsonb(o)->'pay_splits',o.installments); n:=array_length(s,1);
 SELECT array_agg(g ORDER BY g) INTO due FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=p_order AND p.seq=g AND NOT p.partial);
 IF due IS NULL THEN RAISE EXCEPTION '这张单每一期都已经收过，请刷新页面'; END IF;
 IF p_seq IS DISTINCT FROM due[1] THEN RAISE EXCEPTION '请先收第 % 期',due[1]; END IF;
 -- 先收的现金还没核对，不能再往这一期加：不然这一期会在现金没核对时就算收齐
 IF EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND seq=p_seq AND method='cash' AND verified_at IS NULL) THEN
  RAISE EXCEPTION '第 % 期有一笔现金还没核对，请店长先点「核对确认」',p_seq; END IF;
 IF p_method<>'cash' THEN
  PERFORM pg_advisory_xact_lock(hashtext('payment_slip')); -- 两个人同时记同一张截图，也只能进一次
  IF NOT coalesce(p_allow_dup,false) THEN
   why_dup:=public._payment_slip_dup(p_slip,ref,p_order,p_amount,coalesce(p_paid_on,today));
   IF why_dup IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'duplicate_reference',true,'where',why_dup); END IF;
  END IF;
 END IF;

 IF jsonb_typeof(o.pay_adjust)='array' AND jsonb_array_length(o.pay_adjust)=n THEN
  SELECT array_agg(v::numeric ORDER BY x) INTO adj FROM jsonb_array_elements_text(o.pay_adjust) WITH ORDINALITY z(v,x);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 -- 算法和 _order_payment_quote 一致：最后一期收剩下的
 base:=o.amount-(SELECT sum(v) FROM unnest(adj) v);
 SELECT o.amount-coalesce(sum(amount),0) INTO total_due FROM order_payments WHERE order_id=p_order;
 want:=CASE WHEN p_seq=n THEN total_due ELSE round(base*s[p_seq]/100,2)+adj[p_seq]
  -(SELECT coalesce(sum(amount),0) FROM order_payments WHERE order_id=p_order AND seq=p_seq) END;
 want:=least(want,total_due);
 IF p_due IS DISTINCT FROM want THEN RAISE EXCEPTION '这一期的应收金额已经变成 %，请刷新页面再收',to_char(want,'FM999999990.00'); END IF;
 IF p_amount>total_due THEN RAISE EXCEPTION '实收 % 超过整张单还欠的 %，请核对',to_char(p_amount,'FM999999990.00'),to_char(total_due,'FM999999990.00'); END IF;

 at_time:=CASE WHEN p_paid_on IS NULL OR p_paid_on=today THEN now() ELSE (p_paid_on+time '12:00') AT TIME ZONE 'Asia/Kuala_Lumpur' END;
 -- 和整装一样：期数和每期应收都不变，钱按顺序补满。没补满的那一笔 partial=true、比例记 0；补满的那一笔才记这一期的比例
 rest:=p_amount;
 FOREACH t IN ARRAY due LOOP
  EXIT WHEN rest<=0;
  IF t<>p_seq THEN want:=CASE WHEN t=n THEN total_due-(p_amount-rest) ELSE least(round(base*s[t]/100,2)+adj[t],total_due-(p_amount-rest)) END; END IF;
  part:=least(rest,want);
  INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,recorded_by,verified_by,verified_at,reference,partial)
  VALUES(p_order,t,CASE WHEN part=want THEN s[t] ELSE 0 END,part,p_method,at_time,me.id,CASE WHEN p_method<>'cash' THEN me.id END,CASE WHEN p_method<>'cash' THEN now() END,ref,part<want);
  covered:=covered||t; rest:=rest-part;
  IF part<want THEN note:='，第 '||t||' 期还差 '||to_char(want-part,'FM999999990.00'); ELSIF p_amount<>p_due THEN note:=note||'，第 '||t||' 期收齐'; END IF;
 END LOOP;
 IF rest<>0 THEN RAISE EXCEPTION '金额分配对不上，没有保存，请联系管理员'; END IF;
 -- 已发给客户的付款链接是旧期数、旧金额，作废，免得客户重复付
 UPDATE order_payment_links SET status='superseded' WHERE order_id=p_order AND status='open';
 IF p_slip ~ '^[0-9a-f]{64}$' THEN INSERT INTO payment_slips(hash,order_id,amount,created_by) VALUES(p_slip,p_order,p_amount,me.id) ON CONFLICT DO NOTHING; END IF;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'',me.id,me.role,me.name,'确认收款 '||to_char(p_amount,'FM999999990.00')||'（第 '||array_to_string(covered,'、')||' 期，应收 '||to_char(p_due,'FM999999990.00')||'）· '
  ||CASE p_method WHEN 'cash' THEN '现金（待店长核对后才计入）' WHEN 'transfer' THEN '银行转账' WHEN 'card' THEN '刷卡' ELSE '电子钱包' END
  ||note||CASE WHEN why IS NOT NULL THEN '；备注：'||why ELSE '' END||CASE WHEN ref IS NOT NULL THEN '；参考号 '||ref ELSE '' END);
 RETURN jsonb_build_object('ok',true,'covered',to_jsonb(covered),'extra_stage',false);
END $function$;

NOTIFY pgrst,'reload schema';
COMMIT;
