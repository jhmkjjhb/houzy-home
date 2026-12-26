-- order_record_payment_actual_migration.sql  (2026-12-26)
-- 线下收款可以填「实收金额」，不必等于这一期应收：
--   少付：差额平均加到后面还没收的各期；后面没有了，就多一期「余款」（比例记 0，和补录款同一种做法）。
--   多付：先抵下一期，抵满就连下一期一起记收；超过全单还欠的不收。
-- 付款截图的参考号会存下来，同一参考号再登记时先提醒。
-- 先跑 order_addon_extra_payment_migration.sql。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.order_payments ADD COLUMN IF NOT EXISTS reference text;

CREATE OR REPLACE FUNCTION public.order_record_payment(p_order uuid, p_seq integer, p_due numeric, p_amount numeric, p_method text,
 p_paid_on date DEFAULT NULL, p_reference text DEFAULT NULL, p_reason text DEFAULT NULL, p_allow_dup boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; s numeric[]; n integer; adj numeric[]; base numeric; due integer[]; k integer; i integer; t integer;
 want numeric; rest numeric; total_due numeric; delta numeric; each numeric; got numeric; at_time timestamptz; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 ref text:=nullif(btrim(left(p_reference,200)),''); why text:=nullif(btrim(left(p_reason,200)),''); note text:=''; stage text; stages jsonb; last_stage text; added boolean:=false; covered integer[]; q jsonb;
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
 IF ref IS NOT NULL AND NOT coalesce(p_allow_dup,false) AND EXISTS(SELECT 1 FROM order_payments WHERE lower(reference)=lower(ref)) THEN
  RETURN jsonb_build_object('ok',false,'duplicate_reference',true); END IF;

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
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'',me.id,me.role,me.name,'确认收款 '||to_char(p_amount,'FM999999990.00')||'（第 '||array_to_string(covered,'、')||' 期，应收 '||to_char(p_due,'FM999999990.00')||'）· '
  ||CASE p_method WHEN 'cash' THEN '现金（待店长核对后才计入）' WHEN 'transfer' THEN '银行转账' WHEN 'card' THEN '刷卡' ELSE '电子钱包' END
  ||note||CASE WHEN p_amount<>p_due THEN '；原因：'||why ELSE '' END||CASE WHEN ref IS NOT NULL THEN '；参考号 '||ref ELSE '' END);
 RETURN jsonb_build_object('ok',true,'covered',to_jsonb(covered),'extra_stage',added);
END $$;
REVOKE ALL ON FUNCTION public.order_record_payment(uuid,integer,numeric,numeric,text,date,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.order_record_payment(uuid,integer,numeric,numeric,text,date,text,text,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
