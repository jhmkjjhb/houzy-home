-- 同一张付款截图不能入账两次（2026-12-26）
-- 认三样：同一张图（指纹）、同一个参考号（空格、横线、大小写不同也认；订单和整装单互查）、同一张单同一天同金额
BEGIN;
CREATE TABLE IF NOT EXISTS public.payment_slips(hash text NOT NULL, order_id uuid NOT NULL, amount numeric NOT NULL, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(hash, order_id, created_at));
ALTER TABLE public.payment_slips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_slips FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._ref_key(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$ SELECT upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9一-龥]', '', 'g')) $$;

-- 能拿来比对的参考号：要有数字，不能只是日期、电话
CREATE OR REPLACE FUNCTION public._ref_ok(k text, p_min int) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$ SELECT length(k) >= p_min AND k ~ '\d' AND k !~ '^(20\d{6}|\d{4}20\d{2}|6?01\d{8,9})$' $$;

-- 可能是重复的话，回一句「在哪里记过」；没有就是空
CREATE OR REPLACE FUNCTION public._payment_slip_dup(p_hash text, p_ref text, p_order uuid, p_amount numeric, p_day date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 WITH tok AS (SELECT DISTINCT public._ref_key(t) k FROM regexp_split_to_table(coalesce(p_ref, ''), '\s+') t WHERE public._ref_ok(public._ref_key(t), 8)
   -- 单号、公司自己的户口号人人都会写，不算参考号
   AND NOT EXISTS (SELECT 1 FROM orders WHERE public._ref_key(order_no) = public._ref_key(t)) AND NOT EXISTS (SELECT 1 FROM renovation_projects WHERE public._ref_key(contract_no) = public._ref_key(t)) AND NOT EXISTS (SELECT 1 FROM company_ledger_entries WHERE account_name LIKE '%' || public._ref_key(t) || '%')),
 hit AS (
  SELECT 1 n, '同一张付款截图，' || to_char(s.created_at AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') || ' 已记在订单 ' || o.order_no || '（' || to_char(s.amount, 'FM999999990.00') || '）' w FROM payment_slips s JOIN orders o ON o.id = s.order_id WHERE s.hash = p_hash
  UNION ALL
  SELECT 2, '同一个参考号，' || to_char(x.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') || ' 已记在订单 ' || o.order_no || '（' || to_char(x.amount, 'FM999999990.00') || '）' FROM order_payments x JOIN orders o ON o.id = x.order_id
   WHERE (public._ref_ok(public._ref_key(p_ref), 4) AND public._ref_key(x.reference) = public._ref_key(p_ref)) OR EXISTS (SELECT 1 FROM tok, regexp_split_to_table(coalesce(x.reference, ''), '\s+') t WHERE public._ref_key(t) = tok.k)
  UNION ALL
  SELECT 2, '同一个参考号，' || x.paid_on || ' 已记在整装单 ' || p.contract_no || '（' || to_char(x.amount, 'FM999999990.00') || '）' FROM renovation_payments x JOIN renovation_projects p ON p.id = x.project_id
   WHERE x.voided_at IS NULL AND x.kind = 'receipt' AND ((public._ref_ok(public._ref_key(p_ref), 4) AND public._ref_key(x.reference) = public._ref_key(p_ref)) OR EXISTS (SELECT 1 FROM tok, regexp_split_to_table(coalesce(x.reference, ''), '\s+') t WHERE public._ref_key(t) = tok.k))
  UNION ALL
  SELECT 3, '这张单同一天已经记过一笔同金额 ' || to_char(p_amount, 'FM999999990.00') FROM order_payments x WHERE x.order_id = p_order AND (x.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date = p_day
   AND (public._ref_key(p_ref) = '' OR public._ref_key(x.reference) = '') GROUP BY x.created_at HAVING sum(x.amount) = p_amount)
 SELECT w FROM hit ORDER BY n LIMIT 1
$$;

-- AI 读完截图马上查，不用等到点确认
CREATE OR REPLACE FUNCTION public.payment_slip_check(p_order uuid, p_hash text, p_ref text, p_amount numeric, p_day date) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND active AND role NOT IN ('customer', 'supplier', 'logistics', 'warehouse', 'staff')) OR NOT public._order_visible(p_order) THEN RAISE EXCEPTION '没有权限' USING ERRCODE = '42501'; END IF;
 RETURN public._payment_slip_dup(p_hash, p_ref, p_order, p_amount, coalesce(p_day, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date));
END $$;

DROP FUNCTION IF EXISTS public.order_record_payment(uuid,integer,numeric,numeric,text,date,text,text,boolean);
CREATE OR REPLACE FUNCTION public.order_record_payment(p_order uuid, p_seq integer, p_due numeric, p_amount numeric, p_method text, p_paid_on date DEFAULT NULL::date, p_reference text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_allow_dup boolean DEFAULT false, p_slip text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; s numeric[]; n integer; adj numeric[]; base numeric; due integer[]; k integer; i integer; t integer;
 want numeric; rest numeric; total_due numeric; delta numeric; each numeric; got numeric; at_time timestamptz; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 ref text:=nullif(btrim(left(p_reference,200)),''); why text:=nullif(btrim(left(p_reason,200)),''); note text:=''; stage text; stages jsonb; last_stage text; added boolean:=false; covered integer[]; q jsonb; why_dup text;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','cancelled','closed') OR o.draft_pending THEN RAISE EXCEPTION '这张单现在的状态不能收款'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('cash','transfer','card','ewallet') THEN RAISE EXCEPTION '请选付款方式'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) THEN RAISE EXCEPTION '实收金额不正确'; END IF;
 IF p_paid_on>today THEN RAISE EXCEPTION '收款日期不能是将来'; END IF;

 s:=_order_splits(to_jsonb(o)->'pay_splits',o.installments); n:=array_length(s,1);
 SELECT array_agg(g ORDER BY g) INTO due FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=p_order AND p.seq=g);
 IF due IS NULL THEN RAISE EXCEPTION '这张单每一期都已经收过，请刷新页面'; END IF;
 IF p_seq IS DISTINCT FROM due[1] THEN RAISE EXCEPTION '请先收第 % 期',due[1]; END IF;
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
 want:=CASE WHEN p_seq=n THEN total_due ELSE round(base*s[p_seq]/100,2)+adj[p_seq] END;
 IF p_due IS DISTINCT FROM want THEN RAISE EXCEPTION '这一期的应收金额已经变成 %，请刷新页面再收',to_char(want,'FM999999990.00'); END IF;
 IF p_amount>total_due THEN RAISE EXCEPTION '实收 % 超过整张单还欠的 %，请核对',to_char(p_amount,'FM999999990.00'),to_char(total_due,'FM999999990.00'); END IF;
 IF p_amount<>want AND why IS NULL THEN RAISE EXCEPTION '实收和应收不一样，请写原因'; END IF;

 at_time:=CASE WHEN p_paid_on IS NULL OR p_paid_on=today THEN now() ELSE (p_paid_on+time '12:00') AT TIME ZONE 'Asia/Kuala_Lumpur' END;
 k:=array_length(due,1); delta:=p_amount-want;
 IF delta<0 AND k=1 AND n>=20 THEN RAISE EXCEPTION '分期太多，不能再加余款'; END IF;

 IF delta<=0 THEN
  INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,recorded_by,verified_by,verified_at,reference)
  VALUES(p_order,p_seq,s[p_seq],p_amount,p_method,at_time,me.id,CASE WHEN p_method<>'cash' THEN me.id END,CASE WHEN p_method<>'cash' THEN now() END,ref);
  covered:=ARRAY[p_seq];
  IF delta<0 THEN
   adj[p_seq]:=adj[p_seq]+delta;
   IF k>1 THEN
    each:=round(-delta/(k-1),2);
    FOR i IN 2..k LOOP adj[due[i]]:=adj[due[i]]+CASE WHEN i=k THEN -delta-each*(k-2) ELSE each END; END LOOP;
    note:='，少收 '||to_char(-delta,'FM999999990.00')||' 平均加到第 '||array_to_string(due[2:k],'、')||' 期';
   ELSE added:=true; note:='，少收 '||to_char(-delta,'FM999999990.00')||' 另立一期余款'; END IF;
  END IF;
 ELSE
  -- 多付：按顺序抵后面各期，抵不满的那一期少收这么多
  rest:=p_amount;
  FOR i IN 1..k LOOP
   t:=due[i];
   want:=CASE WHEN t=n THEN total_due-(p_amount-rest) ELSE round(base*s[t]/100,2)+adj[t] END;
   EXIT WHEN rest<want;
   each:=CASE WHEN i=k THEN 0 WHEN due[i+1]=n THEN total_due-(p_amount-rest)-want ELSE round(base*s[due[i+1]]/100,2)+adj[due[i+1]] END;
   delta:=CASE WHEN i<k AND rest-want<each THEN rest-want ELSE 0 END;
   INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,recorded_by,verified_by,verified_at,reference)
   VALUES(p_order,t,s[t],want+delta,p_method,at_time,me.id,CASE WHEN p_method<>'cash' THEN me.id END,CASE WHEN p_method<>'cash' THEN now() END,ref);
   covered:=covered||t; rest:=rest-want-delta;
   IF delta>0 THEN adj[t]:=adj[t]+delta; adj[due[i+1]]:=adj[due[i+1]]-delta;
    note:='，多收 '||to_char(delta,'FM999999990.00')||' 抵第 '||due[i+1]||' 期'; END IF;
   EXIT WHEN rest<=0;
  END LOOP;
  SELECT sum(amount) INTO got FROM order_payments WHERE order_id=p_order AND seq=ANY(covered);
  IF got IS DISTINCT FROM p_amount THEN RAISE EXCEPTION '金额分配对不上，没有保存，请联系管理员'; END IF;
 END IF;

 IF added THEN
  stages:=CASE WHEN jsonb_typeof(o.pay_stages)='array' AND jsonb_array_length(o.pay_stages)=n THEN o.pay_stages
   ELSE (SELECT jsonb_agg(CASE WHEN g=1 THEN 'null'::jsonb ELSE '"before_ship"'::jsonb END ORDER BY g) FROM generate_series(1,n) g) END;
  last_stage:=stages->>(n-1);
  stage:=CASE WHEN last_stage='on_completion' OR (o.status IN ('installing','pending_confirm') AND n>=2) THEN 'on_completion'
   WHEN last_stage='on_arrival' OR o.status IN ('shipped','in_transit','arrived','installing','pending_confirm') THEN 'on_arrival' ELSE 'before_ship' END;
  o.pay_stage_waivers:=coalesce(o.pay_stage_waivers,'{}'::jsonb)-stage;
  s:=s||0::numeric; adj:=adj||(want-p_amount); stages:=stages||jsonb_build_array(stage);
 END IF;
 IF p_amount<>p_due THEN
  PERFORM set_config('houzy.pay_plan_rpc','on',true); PERFORM set_config('houzy.pay_adjust_rpc','on',true);
  IF added THEN
   UPDATE orders SET installments=n+1,pay_splits=(jsonb_populate_record(o,jsonb_build_object('pay_splits',to_jsonb(s)))).pay_splits,pay_stages=stages,
    pay_stage_waivers=o.pay_stage_waivers,pay_adjust=to_jsonb(adj),payment_status='partial' WHERE id=p_order;
  ELSE UPDATE orders SET pay_adjust=to_jsonb(adj) WHERE id=p_order; END IF;
  PERFORM set_config('houzy.pay_plan_rpc','off',true); PERFORM set_config('houzy.pay_adjust_rpc','off',true);
 END IF;
 -- 已发给客户的付款链接是旧期数、旧金额，作废，免得客户重复付
 UPDATE order_payment_links SET status='superseded' WHERE order_id=p_order AND status='open';
 IF p_slip ~ '^[0-9a-f]{64}$' THEN INSERT INTO payment_slips(hash,order_id,amount,created_by) VALUES(p_slip,p_order,p_amount,me.id) ON CONFLICT DO NOTHING; END IF;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'',me.id,me.role,me.name,'确认收款 '||to_char(p_amount,'FM999999990.00')||'（第 '||array_to_string(covered,'、')||' 期，应收 '||to_char(p_due,'FM999999990.00')||'）· '
  ||CASE p_method WHEN 'cash' THEN '现金（待店长核对后才计入）' WHEN 'transfer' THEN '银行转账' WHEN 'card' THEN '刷卡' ELSE '电子钱包' END
  ||note||CASE WHEN p_amount<>p_due THEN '；原因：'||why ELSE '' END||CASE WHEN ref IS NOT NULL THEN '；参考号 '||ref ELSE '' END);
 RETURN jsonb_build_object('ok',true,'covered',to_jsonb(covered),'extra_stage',added);
END $function$;
REVOKE ALL ON FUNCTION public.order_record_payment(uuid,integer,numeric,numeric,text,date,text,text,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_record_payment(uuid,integer,numeric,numeric,text,date,text,text,boolean,text) TO authenticated;

-- 整装收款：参考号写法不同也认得出，也查普通订单（只改这一个条件）
CREATE OR REPLACE FUNCTION public.renovation_payment_command(p_id uuid, p_revision integer, p_action text, p_entry uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p renovation_projects%ROWTYPE;e renovation_payments%ROWTYPE;amt numeric;manager boolean;total numeric;paid numeric;pending numeric;delta numeric;verified boolean;stage integer;previous_stage integer;allocs jsonb;allocation jsonb;allocation_stage integer;allocation_amount numeric;allocation_total numeric;seen_stages integer[];
BEGIN
 IF auth.uid() IS NULL OR p_entry IS NULL OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION '请登录后重试'; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id=p_id FOR UPDATE;
 IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN RAISE EXCEPTION '无此门店项目权限'; END IF;
 IF p.state='draft' THEN RAISE EXCEPTION '请先确认合同，再登记实际收款'; END IF;
 IF p_action='add' AND p_data->>'kind'='refund' THEN RAISE EXCEPTION '退款要先提交申请，店长批准后由财务付款，不能直接登记'; END IF;
 manager:=_reno_access(p.store_id,p.created_by,true);
 SELECT * INTO e FROM renovation_payments WHERE id=p_entry;
 previous_stage:=e.installment;
 allocs:=CASE WHEN p_action='add' THEN p_data->'allocations' END;
 IF p_action='add' AND allocs IS NOT NULL AND p_data->>'installment' IS NOT NULL THEN RAISE EXCEPTION '拆分归款时不要同时指定单一期数'; END IF;
 IF p_action IN ('add','assign') THEN
  IF p_action='add' AND allocs IS NOT NULL THEN stage:=NULL;
  ELSIF p_data->>'installment' IS NOT NULL THEN
   IF p_data->>'installment' !~ '^[1-9][0-9]{0,2}$' THEN RAISE EXCEPTION '请选择有效合同期数'; END IF;
   stage:=(p_data->>'installment')::integer;
   IF stage>jsonb_array_length(_reno_billing_plan(p_id)) THEN RAISE EXCEPTION '所选期数不在合同付款计划内'; END IF;
  END IF;
 ELSE stage:=e.installment;
 END IF;
 IF stage IS NOT NULL AND coalesce((_reno_billing_plan(p_id)->(stage-1)->>'pending_signature')::boolean,false) THEN RAISE EXCEPTION '该增项尚未由客户电子签名，不得收款或归期'; END IF;
 -- A retry can safely return the existing record, but cannot reuse another payload.
 IF p_action='add' AND e.id IS NOT NULL THEN
  IF e.project_id=p_id AND e.created_by=auth.uid() AND e.kind=p_data->>'kind' AND e.amount=(p_data->>'amount')::numeric
   AND e.method=p_data->>'method' AND e.paid_on=(p_data->>'paid_on')::date AND e.reference=trim(p_data->>'reference') AND e.note=coalesce(p_data->>'note','') AND e.installment IS NOT DISTINCT FROM stage AND e.allocations IS NOT DISTINCT FROM allocs THEN RETURN to_jsonb(e); END IF;
  RAISE EXCEPTION '收款记录编号已使用，请刷新后核对';
 END IF;
 IF p.revision<>p_revision OR p_revision IS NULL THEN RAISE EXCEPTION '项目已被其他人修改，请刷新后重试'; END IF;
 total:=p.current_total;
 SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END) FILTER(WHERE verified_at IS NOT NULL),0),coalesce(sum(amount) FILTER(WHERE verified_at IS NULL),0)
 INTO paid,pending FROM renovation_payments WHERE project_id=p_id AND voided_at IS NULL;
 IF p_action='add' THEN
  amt:=(p_data->>'amount')::numeric;
  IF amt IS NULL OR amt<=0 OR amt<>round(amt,2) OR amt>999999999999.99 OR (p_data->>'kind') IS NULL OR p_data->>'kind' NOT IN ('receipt','refund')
   OR (p_data->>'method') IS NULL OR p_data->>'method' NOT IN ('bank_transfer','ewallet','card','cash') THEN RAISE EXCEPTION '请填写有效收款类别、方式及两位小数金额'; END IF;
  IF (p_data->>'paid_on')::date IS NULL OR (p_data->>'paid_on')::date>(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date OR NOT isfinite((p_data->>'paid_on')::date) THEN RAISE EXCEPTION '请填写有效收退款日期，不得晚于今天'; END IF;
  -- Deposits may precede signing slightly; anything earlier is a typo. Back-dating into a
  -- closed month changes settled performance, so it needs a manager and a written reason.
  IF nullif(p.snapshot->>'signed_on','') IS NOT NULL AND (p_data->>'paid_on')::date<(p.snapshot->>'signed_on')::date-180 THEN RAISE EXCEPTION '收退款日期不得早于签约日前180天，请核对日期'; END IF;
  IF (p_data->>'paid_on')::date<date_trunc('month',now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AND (NOT manager OR coalesce(length(trim(p_data->>'note')),0)=0) THEN RAISE EXCEPTION '补登上月或更早的收退款会改动已结算业绩，须由店长或上级登记，并在备注写明原因'; END IF;
  IF allocs IS NOT NULL THEN
   IF jsonb_typeof(allocs)<>'array' THEN RAISE EXCEPTION '归款明细必须是列表'; END IF;
   IF jsonb_array_length(allocs) NOT BETWEEN 2 AND 50 THEN RAISE EXCEPTION '合并进款须分配到2至50个付款节点'; END IF;
   allocation_total:=0;seen_stages:=ARRAY[]::integer[];
   FOR allocation IN SELECT value FROM jsonb_array_elements(allocs) LOOP
    IF jsonb_typeof(allocation)<>'object' OR coalesce(allocation->>'installment','') !~ '^[1-9][0-9]{0,2}$'
     OR coalesce(allocation->>'amount','') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION '归款期数或金额格式无效'; END IF;
    allocation_stage:=(allocation->>'installment')::integer;
    allocation_amount:=(allocation->>'amount')::numeric;
    IF allocation_amount<=0 OR allocation_stage=ANY(seen_stages)
     OR allocation_stage>jsonb_array_length(_reno_billing_plan(p_id)) THEN RAISE EXCEPTION '归款节点无效或重复'; END IF;
    IF coalesce((_reno_billing_plan(p_id)->(allocation_stage-1)->>'pending_signature')::boolean,false)
     OR coalesce((_reno_billing_plan(p_id)->(allocation_stage-1)->>'cancelled')::boolean,false)
     THEN RAISE EXCEPTION '待签或已作废增项不能收款'; END IF;
    seen_stages:=array_append(seen_stages,allocation_stage);
    allocation_total:=allocation_total+allocation_amount;
   END LOOP;
   IF allocation_total<>amt THEN RAISE EXCEPTION '各节点归款合计必须等于这笔实际收退款'; END IF;
  END IF;
  IF coalesce(length(trim(p_data->>'reference')),0) NOT BETWEEN 1 AND 200 OR length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION '请填写银行参考号或收据编号（最多200字），备注最多1000字'; END IF;
  IF p_data->>'kind'='refund' AND NOT manager THEN RAISE EXCEPTION '退款须由店长或上级登记'; END IF;
  IF p_data->>'kind'='receipt' AND paid+pending+amt>total THEN RAISE EXCEPTION '收款金额超过合同剩余应收（含待核对现金）'; END IF;
  IF p_data->>'kind'='refund' AND amt>paid THEN RAISE EXCEPTION '退款金额超过已确认净收款'; END IF;
  IF EXISTS(SELECT 1 FROM renovation_payments WHERE kind=p_data->>'kind' AND (lower(reference)=lower(trim(p_data->>'reference')) OR (public._ref_ok(public._ref_key(reference),5) AND public._ref_key(reference)=public._ref_key(p_data->>'reference'))) AND voided_at IS NULL)
   OR (p_data->>'kind'='receipt' AND public._ref_ok(public._ref_key(p_data->>'reference'),5) AND EXISTS(SELECT 1 FROM order_payments WHERE public._ref_key(reference)=public._ref_key(p_data->>'reference') OR (length(public._ref_key(p_data->>'reference'))>=8 AND EXISTS(SELECT 1 FROM regexp_split_to_table(coalesce(reference,''),'\s+') q WHERE public._ref_key(q)=public._ref_key(p_data->>'reference'))))) THEN RAISE EXCEPTION '同一参考号或收据编号已在本项目或其他项目登记，请勿重复收款；一笔转账付多个项目请在参考号后加项目编号区分'; END IF;
  verified:=(p_data->>'method'<>'cash' OR manager);
  INSERT INTO renovation_payments(id,project_id,kind,amount,method,paid_on,reference,note,created_by,verified_by,verified_at,installment,allocations)
   VALUES(p_entry,p_id,p_data->>'kind',amt,p_data->>'method',(p_data->>'paid_on')::date,trim(p_data->>'reference'),coalesce(p_data->>'note',''),auth.uid(),CASE WHEN verified THEN auth.uid() END,CASE WHEN verified THEN now() END,stage,allocs) RETURNING * INTO e;
 ELSIF p_action='assign' THEN
  IF e.allocations IS NOT NULL THEN RAISE EXCEPTION '合并进款不可用单一期数调整；请由店长核对后作废重登'; END IF;
  IF e.id IS NULL OR e.project_id<>p_id OR e.voided_at IS NOT NULL THEN RAISE EXCEPTION '无此有效收退款记录'; END IF;
  IF NOT manager AND e.created_by<>auth.uid() THEN RAISE EXCEPTION '请由原登记员工或店长调整期数'; END IF;
  IF coalesce(length(trim(p_data->>'reason')),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION '请填写调整期数的原因'; END IF;
  UPDATE renovation_payments SET installment=stage WHERE id=p_entry RETURNING * INTO e;
 ELSIF p_action IN ('verify','void') THEN
  IF NOT manager THEN RAISE EXCEPTION '核对收款或作废记录须由店长或上级操作'; END IF;
  IF e.id IS NULL OR e.project_id<>p_id OR e.voided_at IS NOT NULL THEN RAISE EXCEPTION '无此有效收款记录'; END IF;
  IF p_action='verify' THEN
   IF e.verified_at IS NOT NULL THEN RAISE EXCEPTION '此笔收款已核对'; END IF;
   IF paid+e.amount>total THEN RAISE EXCEPTION '收款金额超过合同总额'; END IF;
   UPDATE renovation_payments SET verified_by=auth.uid(),verified_at=now() WHERE id=p_entry RETURNING * INTO e;
  ELSE
   IF coalesce(length(trim(p_data->>'reason')),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION '请填写作废原因（最多500字）'; END IF;
   delta:=CASE WHEN e.verified_at IS NULL THEN 0 WHEN e.kind='receipt' THEN -e.amount ELSE e.amount END;
   IF paid+delta<0 OR paid+delta+pending-(CASE WHEN e.verified_at IS NULL THEN e.amount ELSE 0 END)>total THEN RAISE EXCEPTION '作废将导致收款余额异常，请先核对后续收退款'; END IF;
   UPDATE renovation_payments SET voided_by=auth.uid(),voided_at=now(),void_reason=trim(p_data->>'reason') WHERE id=p_entry RETURNING * INTO e;
  END IF;
 ELSE RAISE EXCEPTION '不支持的收款操作';
 END IF;
 PERFORM _reno_check_installment_totals(p_id);
 UPDATE renovation_projects SET revision=revision+1,updated_at=now() WHERE id=p_id;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p_id,auth.uid(),'payment_'||p_action,to_jsonb(e)||jsonb_build_object('previous_installment',previous_stage,'assignment_reason',CASE WHEN p_action='assign' THEN p_data->>'reason' END));
 RETURN to_jsonb(e);
END;$function$;
REVOKE ALL ON FUNCTION public._ref_key(text), public._ref_ok(text,int), public._payment_slip_dup(text,text,uuid,numeric,date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_slip_check(uuid,text,text,numeric,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_slip_check(uuid,text,text,numeric,date) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
