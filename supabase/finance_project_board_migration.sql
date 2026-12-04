-- 财务：每张整装单的看板（2026-12-04）
-- 点开一张整装单，看：合同价、每一期收款进度（应收 / 已收 / 待核对 / 还差）、所有收款记录（含对账状态）、所有支出（按类别、按状态）。
-- 只读。财务、能批这家门店请款的人（店长、区域经理、总经理及以上）能看。依赖 renovation_prorate_installments_migration.sql（_reno_installment_view）、
-- renovation_expenses_migration.sql、renovation_payment_reconcile_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.renovation_finance_project(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = p_id;
 IF p.id IS NULL THEN RAISE EXCEPTION '找不到这张整装单'; END IF;
 IF NOT (public._is_finance() OR public._expense_manager(p.store_id)) THEN RAISE EXCEPTION '只有财务和店长能看'; END IF;
 RETURN jsonb_build_object(
  'id', p.id, 'contract_no', p.contract_no, 'customer_name', p.customer_name, 'address', p.address, 'state', p.state,
  'store', (SELECT name FROM stores WHERE id = p.store_id), 'contract', coalesce(p.current_total, 0), 'created_at', p.created_at,
  'installments', coalesce(public._reno_installment_view(p.id), '[]'::jsonb),
  'payments', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'amount', r.amount, 'method', r.method, 'paid_on', r.paid_on,
     'reference', r.reference, 'installment', r.installment, 'verified', r.verified_at IS NOT NULL, 'reconcile_status', r.reconcile_status,
     'reconcile_note', r.reconcile_note, 'by', (SELECT name FROM profiles WHERE id = r.created_by)) ORDER BY r.paid_on DESC, r.created_at DESC)
    FROM renovation_payments r WHERE r.project_id = p.id AND r.voided_at IS NULL), '[]'::jsonb),
  'expenses', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'status', e.status, 'category', e.category, 'payee', e.payee, 'amount', e.amount,
     'currency', e.currency, 'spent_on', e.spent_on, 'paid_on', e.paid_on, 'note', e.note, 'work_order', w.group_name,
     'by', (SELECT name FROM profiles WHERE id = e.created_by)) ORDER BY e.spent_on DESC, e.created_at DESC)
    FROM renovation_expenses e LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id
    WHERE e.project_id = p.id AND e.status IN ('pending', 'approved', 'paid')), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.renovation_finance_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_finance_project(uuid) TO authenticated;
COMMIT;
