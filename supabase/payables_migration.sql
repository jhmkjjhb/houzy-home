-- 供应商应付：欠哪家、谈好还没付多少、下次哪天付多少，一页看完。
-- 来源：付款合同（谈好的总价 − 已付）＋ 没挂合同、已请款还没付的。挂了合同的请款不另外算，不会算两次。
-- 店长看自己店，财务和总经理看全部；下次付款的日子由店长以上或财务填，付了一期自动清掉，等填下一期。
-- 要先跑过 pay_contract_migration.sql。可以重复执行；不改已有的合同和账目。
BEGIN;

ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_on date;
ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_amount numeric(14,2);
ALTER TABLE public.renovation_pay_contracts ADD COLUMN IF NOT EXISTS due_set_on date;

CREATE OR REPLACE FUNCTION public.payables_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() AND NOT EXISTS (SELECT 1 FROM stores s WHERE public._expense_manager(s.id)) THEN RAISE EXCEPTION '只有店长以上和财务能看应付' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object('today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'rows', coalesce((
  WITH vis AS (SELECT id, name FROM stores s WHERE public._is_finance() OR public._expense_manager(s.id)),
  c AS (
   SELECT c.*, v.name store, p.contract_no, p.customer_name,
    coalesce((SELECT sum(amount) FROM renovation_expenses e WHERE e.contract_id = c.id AND e.status = 'paid'), 0) paid,
    coalesce((SELECT sum(amount) FROM renovation_expenses e WHERE e.contract_id = c.id AND e.status IN ('pending', 'approved')), 0) asked
   FROM renovation_pay_contracts c JOIN vis v ON v.id = c.store_id JOIN renovation_projects p ON p.id = c.project_id WHERE c.status <> 'void'),
  r AS (
   SELECT 'contract' kind, id, payee, item, store, project_id, contract_no no, customer_name customer, 'MYR' currency, total, paid, asked, greatest(total - paid, asked) owed, status, due_on, due_amount FROM c WHERE greatest(total - paid, asked) > 0.004
   UNION ALL
   SELECT 'request', e.id, e.payee, coalesce(nullif(e.note, ''), ''), v.name, e.project_id, coalesce(p.contract_no, o.order_no), p.customer_name, coalesce(e.currency, 'MYR'), e.amount, 0, e.amount, e.amount, e.status, NULL, NULL
   FROM renovation_expenses e JOIN vis v ON v.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN orders o ON o.id = e.order_id
   WHERE e.contract_id IS NULL AND e.status IN ('pending', 'approved'))
  SELECT jsonb_agg(to_jsonb(r) ORDER BY due_on NULLS LAST, owed DESC, id) FROM r), '[]'));
END $$;

-- 记下次哪天付、付多少（不填金额 = 剩下的全部）；日子留空 = 清掉
CREATE OR REPLACE FUNCTION public.pay_contract_due(p_id uuid, p_due date, p_amount numeric DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c renovation_pay_contracts%ROWTYPE; v_left numeric;
BEGIN
 SELECT * INTO c FROM renovation_pay_contracts WHERE id = p_id FOR UPDATE;
 IF c.id IS NULL OR c.status = 'void' THEN RAISE EXCEPTION '这条付款合同不存在或已作废'; END IF;
 IF NOT (public._expense_manager(c.store_id) OR public._is_finance()) THEN RAISE EXCEPTION '只有店长以上和财务能填付款日' USING ERRCODE = '42501'; END IF;
 IF p_due IS NULL AND p_amount IS NOT NULL THEN RAISE EXCEPTION '请选哪天付'; END IF;
 IF p_due IS NOT NULL AND NOT (p_due BETWEEN '2020-01-01' AND current_date + 1100) THEN RAISE EXCEPTION '付款日不对，请再看一次'; END IF;
 IF p_amount IS NOT NULL THEN
  v_left := c.total - coalesce((SELECT sum(amount) FROM renovation_expenses e WHERE e.contract_id = c.id AND e.status = 'paid'), 0);
  IF p_amount <= 0 THEN RAISE EXCEPTION '金额要大于 0'; END IF;
  IF p_amount > v_left + 0.004 THEN RAISE EXCEPTION '比还没付的 RM % 多，请再看一次', to_char(greatest(v_left, 0), 'FM999,999,990.00'); END IF;
 END IF;
 UPDATE renovation_pay_contracts SET due_on = p_due, due_amount = round(p_amount, 2), due_set_on = CASE WHEN p_due IS NOT NULL THEN (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date END, updated_at = now() WHERE id = c.id;
 INSERT INTO renovation_audit(project_id, actor, action, payload) VALUES (c.project_id, auth.uid(), 'pay_contract_due', jsonb_build_object('id', c.id, 'item', c.item, 'old', c.due_on, 'due', p_due, 'amount', p_amount));
END $$;

-- 付了一期：清掉这次的付款日。补挂更早付的旧账不清
CREATE OR REPLACE FUNCTION public._pay_contract_due_done() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.contract_id IS NOT NULL AND NEW.status = 'paid' AND (OLD.status <> 'paid' OR OLD.contract_id IS DISTINCT FROM NEW.contract_id) THEN
  UPDATE renovation_pay_contracts SET due_on = NULL, due_amount = NULL, due_set_on = NULL
  WHERE id = NEW.contract_id AND due_on IS NOT NULL AND coalesce(NEW.paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) >= due_set_on;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS zz_pay_contract_due_done ON public.renovation_expenses;
CREATE TRIGGER zz_pay_contract_due_done AFTER UPDATE OF status, contract_id ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._pay_contract_due_done();

REVOKE ALL ON FUNCTION public.payables_list(), public.pay_contract_due(uuid, date, numeric), public._pay_contract_due_done() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payables_list(), public.pay_contract_due(uuid, date, numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
