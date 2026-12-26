-- 供应商应付：欠哪家、谈好还没付多少、下次哪天付多少，一页看完。
-- 来源：付款合同（谈好的总价 − 已付）＋ 没挂合同、已请款还没付的。挂了合同的请款不另外算，不会算两次。
-- 店长看自己店，财务和总经理看全部；下次付款的日子由店长以上或财务填，之后请的款从这次要付的里扣，付够了就等填下一期；填日子以前已经请的款不算进这一期。
-- 要先跑过 pay_contract_migration.sql。可以重复执行；不改已有的合同和账目。
BEGIN;

ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_on date;
ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_amount numeric(14,2);
ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_set_at timestamptz;

-- 收款人比对：大小写、空格、标点不同也算同一家
CREATE OR REPLACE FUNCTION public._payee_key(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT lower(regexp_replace(coalesce(p, ''), '[[:space:][:punct:]]', '', 'g'))
$$;

-- 一条合同现在的数：已付、已请款等付、这次还没请款的（next）、这一期付够了没有（done）、同一单付给同一家却没挂合同的（loose）、这一期已请的（used）、填日子以前请了还没付的（prior）
CREATE OR REPLACE FUNCTION public._pay_contract_now(p_id uuid) RETURNS TABLE(paid numeric, asked numeric, next numeric, done boolean, loose numeric, used numeric, prior numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 WITH c AS (SELECT * FROM renovation_pay_contracts WHERE id = p_id),
 s AS (SELECT coalesce(sum(e.amount) FILTER (WHERE e.status = 'paid'), 0) paid, coalesce(sum(e.amount) FILTER (WHERE e.status <> 'paid'), 0) asked,
   coalesce(sum(e.amount) FILTER (WHERE e.created_at > c.due_set_at), 0) new_all, coalesce(sum(e.amount) FILTER (WHERE e.created_at > c.due_set_at AND e.status = 'paid'), 0) new_paid,
   coalesce(sum(e.amount) FILTER (WHERE e.created_at <= c.due_set_at AND e.status <> 'paid'), 0) prior
  FROM c LEFT JOIN renovation_expenses e ON e.contract_id = c.id AND e.status IN ('pending', 'approved', 'paid'))
 SELECT s.paid, s.asked, CASE WHEN c.due_on IS NULL THEN 0 ELSE greatest(least(c.due_amount - s.new_all, c.total - s.paid - s.asked), 0) END, coalesce(s.new_paid >= c.due_amount - 0.004, false),
  coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.project_id = c.project_id AND e.contract_id IS NULL AND e.status IN ('pending', 'approved', 'paid') AND public._payee_key(e.payee) = public._payee_key(c.payee)), 0), s.new_all, s.prior
 FROM c, s
$$;

CREATE OR REPLACE FUNCTION public.payables_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() AND NOT EXISTS (SELECT 1 FROM stores s WHERE public._expense_manager(s.id)) THEN RAISE EXCEPTION '只有店长以上和财务能看应付' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object('today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'rows', coalesce((
  WITH vis AS (SELECT id, name FROM stores s WHERE public._is_finance() OR public._expense_manager(s.id)),
  c AS (
   SELECT c.*, v.name store, p.contract_no, p.customer_name, n.paid, n.asked, n.next, n.done, n.loose, CASE WHEN c.due_on IS NOT NULL AND NOT n.done THEN n.prior ELSE 0 END prior
   FROM renovation_pay_contracts c JOIN vis v ON v.id = c.store_id JOIN renovation_projects p ON p.id = c.project_id, public._pay_contract_now(c.id) n WHERE c.status <> 'void'),
  r AS (
   SELECT 'contract' kind, id, payee, item, store, project_id, contract_no no, customer_name customer, 'MYR' currency, total, paid, asked, greatest(total - paid, asked) owed, status, CASE WHEN NOT done THEN due_on END due_on, CASE WHEN NOT done THEN due_amount END due_amount, next, loose, prior FROM c WHERE greatest(total - paid, asked) > 0.004
   UNION ALL
   SELECT 'request', e.id, e.payee, coalesce(nullif(e.note, ''), ''), v.name, e.project_id, coalesce(p.contract_no, o.order_no), p.customer_name, coalesce(e.currency, 'MYR'), e.amount, 0, e.amount, e.amount, e.status, NULL, NULL, 0, 0, 0
   FROM renovation_expenses e JOIN vis v ON v.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN orders o ON o.id = e.order_id
   WHERE e.contract_id IS NULL AND e.status IN ('pending', 'approved'))
  SELECT jsonb_agg(to_jsonb(r) ORDER BY due_on NULLS LAST, owed DESC, id) FROM r), '[]'));
END $$;

-- 记下次哪天付、付多少（不填金额 = 剩下的全部）；日子留空 = 清掉
CREATE OR REPLACE FUNCTION public.pay_contract_due(p_id uuid, p_due date, p_amount numeric DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c renovation_pay_contracts%ROWTYPE; v numeric := round(p_amount, 2); n record; v_keep boolean;
BEGIN
 SELECT * INTO c FROM renovation_pay_contracts WHERE id = p_id FOR UPDATE;
 IF c.id IS NULL OR c.status = 'void' THEN RAISE EXCEPTION '这条付款合同不存在或已作废'; END IF;
 IF NOT (public._expense_manager(c.store_id) OR public._is_finance()) THEN RAISE EXCEPTION '只有店长以上和财务能填付款日' USING ERRCODE = '42501'; END IF;
 IF p_due IS NULL AND p_amount IS NOT NULL THEN RAISE EXCEPTION '请选哪天付'; END IF;
 IF p_due IS NOT NULL AND NOT (p_due BETWEEN '2020-01-01' AND current_date + 1100) THEN RAISE EXCEPTION '付款日不对，请再看一次'; END IF;
 SELECT * INTO n FROM public._pay_contract_now(c.id);
 -- 这一期还没请满就改：还是同一期，已经请的照样算进去；请满了（或原来写的是「全部」）再填金额，就是新一期
 v_keep := c.due_on IS NOT NULL AND n.next > 0.004 AND (c.due_amount IS NOT NULL OR v IS NULL);
 IF v IS NOT NULL AND NOT (v_keep AND v = c.due_amount) THEN
  IF v <= 0 THEN RAISE EXCEPTION '金额要大于 0'; END IF;
  IF v_keep AND v < n.used - 0.004 THEN RAISE EXCEPTION '这一期已经请了 RM %，请填这一期总共付多少；要记新一期，先把日子清掉再填', to_char(n.used, 'FM999,999,990.00'); END IF;
  IF v > (c.total - n.paid - n.asked + CASE WHEN v_keep THEN n.used ELSE 0 END) + 0.004 THEN RAISE EXCEPTION '最多只能填 RM %，请再看一次', to_char(greatest(c.total - n.paid - n.asked + CASE WHEN v_keep THEN n.used ELSE 0 END, 0), 'FM999,999,990.00'); END IF;
 END IF;
 UPDATE renovation_pay_contracts SET due_on = p_due, due_amount = v, due_set_at = CASE WHEN p_due IS NULL THEN NULL WHEN v_keep THEN c.due_set_at ELSE clock_timestamp() END, updated_at = now() WHERE id = c.id;
 INSERT INTO renovation_audit(project_id, actor, action, payload) VALUES (c.project_id, auth.uid(), 'pay_contract_due', jsonb_build_object('id', c.id, 'item', c.item, 'old', c.due_on, 'due', p_due, 'amount', p_amount));
END $$;

REVOKE ALL ON FUNCTION public.payables_list(), public.pay_contract_due(uuid, date, numeric), public._pay_contract_now(uuid), public._payee_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payables_list(), public.pay_contract_due(uuid, date, numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
