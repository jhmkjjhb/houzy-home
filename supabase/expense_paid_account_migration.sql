-- 付款户口：每笔已付款记下从哪个户口付的，按户口分开对账（2026-12-04）
-- 户口：UOB 马币、国内银行、支付宝、微信、个人垫付。
-- 从 UOB 流水「归到…」的自动记成 UOB 马币；以前的记录先空着（显示「未填」），财务在付款对账页补选。
-- 依赖 expense_bank_reconcile_migration.sql、expense_from_bank_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS paid_account text;
ALTER TABLE public.renovation_expenses DROP CONSTRAINT IF EXISTS reno_expenses_paid_account;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_paid_account CHECK (paid_account IS NULL OR paid_account IN ('UOB 马币', '国内银行', '支付宝', '微信', '个人垫付'));
UPDATE public.renovation_expenses SET paid_account = 'UOB 马币' WHERE source = 'bank' AND paid_account IS NULL;

-- 银行流水来的一律是 UOB 马币
CREATE OR REPLACE FUNCTION public._expense_bank_account() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.source = 'bank' AND NEW.paid_account IS NULL THEN NEW.paid_account := 'UOB 马币'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_bank_account ON public.renovation_expenses;
CREATE TRIGGER expense_bank_account BEFORE INSERT ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_bank_account();

-- 财务改 / 补一笔的付款户口（待付款、已付款都可以先选好）
CREATE OR REPLACE FUNCTION public.renovation_expense_set_account(p_id uuid, p_account text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能改付款户口'; END IF;
 IF p_account IS NOT NULL AND p_account NOT IN ('UOB 马币', '国内银行', '支付宝', '微信', '个人垫付') THEN RAISE EXCEPTION '付款户口不对'; END IF;
 UPDATE renovation_expenses SET paid_account = p_account WHERE id = p_id AND status IN ('approved', 'paid');
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔请款'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_set_account(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_set_account(uuid, text) TO authenticated;

-- 付款对账列表加「户口」筛选：p_account 不传 = 全部；'未填' = 还没选户口的
DROP FUNCTION IF EXISTS public.renovation_expense_bank_list(text, uuid);
CREATE OR REPLACE FUNCTION public.renovation_expense_bank_list(p_scope text DEFAULT 'todo', p_store uuid DEFAULT NULL, p_account text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能做付款对账'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'store_id', e.store_id, 'store_name', s.name, 'amount', e.amount, 'currency', e.currency,
   'payee', e.payee, 'payee_bank', e.payee_bank, 'category', e.category, 'paid_on', e.paid_on, 'paid_ref', e.paid_ref, 'paid_proof', e.paid_proof, 'paid_account', e.paid_account,
   'orig_currency', e.orig_currency, 'orig_amount', e.orig_amount, 'fx_rate', e.fx_rate,
   'payer', (SELECT name FROM profiles WHERE id = e.paid_by), 'creator', (SELECT name FROM profiles WHERE id = e.created_by),
   'where', CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE '门店开销' END,
   'bank_status', e.bank_status, 'bank_note', e.bank_note, 'bank_checked_at', e.bank_checked_at, 'bank_checker', (SELECT name FROM profiles WHERE id = e.bank_checked_by))
   ORDER BY e.paid_on DESC, e.paid_at DESC)
  FROM renovation_expenses e JOIN stores s ON s.id = e.store_id
   LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
  WHERE e.status = 'paid' AND (p_store IS NULL OR e.store_id = p_store)
   AND (p_account IS NULL OR (p_account = '未填' AND e.paid_account IS NULL) OR e.paid_account = p_account)
   AND CASE WHEN p_scope = 'done' THEN e.bank_status = 'ok' AND e.bank_checked_at > now() - interval '90 days' ELSE e.bank_status IS DISTINCT FROM 'ok' END), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_list(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_list(text, uuid, text) TO authenticated;
COMMIT;
