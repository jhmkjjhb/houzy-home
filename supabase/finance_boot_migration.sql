-- 财务页打开更快（2026-12-04）
-- finance_counts()：待批准 / 待付款 / 付款对账 / 收款对账 只数笔数（不再把整张清单拉下来），加上流水导了没、总账还没归几笔，一次拿齐。
-- finance_boot()：打开财务页时一次拿「我是谁 + 能选的单和门店」和上面的数字，原来要问数据库七八次，现在一次。
-- 依赖 expense_cn_entity_migration.sql（renovation_expense_targets）、unattributed_reminder_migration.sql、statement_monthly_reminder_migration.sql、
-- expense_bank_reconcile_migration.sql、renovation_payment_reconcile_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.finance_counts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE fin boolean := public._is_finance(); admin boolean := EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'superadmin'));
BEGIN
 RETURN jsonb_build_object(
  -- 待批准：能批这家门店的；自己提交的不算（管理员除外）
  'approve', (SELECT count(*) FROM renovation_expenses e WHERE e.status = 'pending' AND public._expense_manager(e.store_id) AND (admin OR e.created_by <> auth.uid())),
  'pay', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'approved') ELSE 0 END,
  'bankout', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND bank_status IS DISTINCT FROM 'ok') ELSE 0 END,
  'recon', CASE WHEN fin THEN (SELECT count(*) FROM renovation_payments WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok') ELSE 0 END,
  'stmt', CASE WHEN fin THEN public.finance_statement_status() ELSE '{}'::jsonb END,
  'unattr', CASE WHEN fin THEN public.finance_unattributed_counts() ELSE '{}'::jsonb END);
END $$;
REVOKE ALL ON FUNCTION public.finance_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_counts() TO authenticated;

CREATE OR REPLACE FUNCTION public.finance_boot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object('targets', public.renovation_expense_targets(), 'counts', public.finance_counts());
$$;
REVOKE ALL ON FUNCTION public.finance_boot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_boot() TO authenticated;
COMMIT;
