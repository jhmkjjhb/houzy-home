-- 付款对账：公司付出去的每一笔钱，财务对照银行流水打勾（2026-12-04）
-- 已付款的请款（含财务直接登记的已付款）都要对：金额、日期、参考号和银行流水对上 → 「对上了」；对不上 → 「有问题」写原因。
-- 每笔记下谁、什么时候对的。改了「有问题」之后还能再改回「对上了」。只有财务能对。
-- 依赖 renovation_expenses_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS bank_status text CHECK (bank_status IN ('ok', 'problem'));
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS bank_note text NOT NULL DEFAULT '';
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS bank_checked_at timestamptz;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS bank_checked_by uuid REFERENCES public.profiles(id);
CREATE INDEX IF NOT EXISTS reno_expenses_bank ON public.renovation_expenses(status, bank_status, paid_on);

-- p_scope: todo = 已付款还没对上的（含有问题的）；done = 近 90 天已对上的。p_store 不传 = 全部门店
CREATE OR REPLACE FUNCTION public.renovation_expense_bank_list(p_scope text DEFAULT 'todo', p_store uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能做付款对账'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'store_id', e.store_id, 'store_name', s.name, 'amount', e.amount, 'currency', e.currency,
   'payee', e.payee, 'payee_bank', e.payee_bank, 'category', e.category, 'paid_on', e.paid_on, 'paid_ref', e.paid_ref, 'paid_proof', e.paid_proof,
   'payer', (SELECT name FROM profiles WHERE id = e.paid_by), 'creator', (SELECT name FROM profiles WHERE id = e.created_by),
   'where', CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE '门店开销' END,
   'bank_status', e.bank_status, 'bank_note', e.bank_note, 'bank_checked_at', e.bank_checked_at, 'bank_checker', (SELECT name FROM profiles WHERE id = e.bank_checked_by))
   ORDER BY e.paid_on DESC, e.paid_at DESC)
  FROM renovation_expenses e JOIN stores s ON s.id = e.store_id
   LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
  WHERE e.status = 'paid' AND (p_store IS NULL OR e.store_id = p_store)
   AND CASE WHEN p_scope = 'done' THEN e.bank_status = 'ok' AND e.bank_checked_at > now() - interval '90 days' ELSE e.bank_status IS DISTINCT FROM 'ok' END), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_list(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_list(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.renovation_expense_bank_mark(p_id uuid, p_status text, p_note text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能做付款对账'; END IF;
 IF p_status NOT IN ('ok', 'problem') THEN RAISE EXCEPTION '状态不对'; END IF;
 IF p_status = 'problem' AND btrim(coalesce(p_note, '')) = '' THEN RAISE EXCEPTION '请写哪里对不上'; END IF;
 UPDATE renovation_expenses SET bank_status = p_status, bank_note = left(btrim(coalesce(p_note, '')), 500), bank_checked_at = now(), bank_checked_by = auth.uid()
  WHERE id = p_id AND status = 'paid';
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔已付款'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_mark(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_mark(uuid, text, text) TO authenticated;
COMMIT;
