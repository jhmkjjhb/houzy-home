-- order_pay_five_migration.sql  (2026-12-21, user confirmed)
-- 付款计划最多 5 期（原来 3 期）。改两张表的期数限制和 order_set_pay_plan 的上限，其他规则不变。
-- 依赖：order_pay_stages_migration.sql（之后如重跑那个文件，要再跑一次本文件）。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
-- 两张表原来各有一条「最多 3 期」的限制，换成 1 至 5，其他限制不动
DO $$
DECLARE r record; col text;
BEGIN
 FOR r IN SELECT conname,conrelid::regclass AS tbl,pg_get_constraintdef(oid) AS def FROM pg_constraint
  WHERE contype='c' AND conrelid IN ('public.orders'::regclass,'public.order_payments'::regclass)
   AND pg_get_constraintdef(oid) ~ '\m(installments|pay_splits|seq)\M' AND pg_get_constraintdef(oid) ~ '\m[34]\M' LOOP
  col:=substring(r.def FROM '^CHECK \(\(\((installments|seq) >= 1\) AND \((?:installments|seq) <= 3\)\)\)$');
  IF col IS NULL THEN RAISE EXCEPTION '没有改动。另有期数限制，请把这句话发给 Claude：% %',r.tbl,r.def; END IF;
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',r.tbl,r.conname);
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I CHECK (%I >= 1 AND %I <= 5)',r.tbl,r.conname,col,col);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.order_set_pay_plan(p_order uuid,p_splits jsonb,p_stages jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; o orders%ROWTYPE; cur numeric[]; nw numeric[]; n integer; i integer; txt text;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status IN ('draft','cancelled','closed','completed','after_sales') OR o.payment_status='paid' THEN RAISE EXCEPTION '这张单现在的状态不能改分期'; END IF;
 IF jsonb_typeof(p_splits) IS DISTINCT FROM 'array' OR jsonb_array_length(p_splits) NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION '分期只能是 1 至 5 期'; END IF;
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
REVOKE ALL ON FUNCTION public.order_set_pay_plan(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_set_pay_plan(uuid,jsonb,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
