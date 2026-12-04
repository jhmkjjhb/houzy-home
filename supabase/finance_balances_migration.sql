-- 公司余额（2026-12-04）
-- finance_balances()：按总账里的每个账户算余额 = 收入 − 支出（作废的不算；待复核的也算，因为钱已经真实进出，只是还没归类）。
-- 银行户口另外带出「流水上最后一笔的银行余额」，两边对不上就是漏导或重复导。
-- 「个人垫付」类账户单独列，表示公司欠垫付人的钱，不算进公司可用资金。
-- 只有财务能看。依赖 company_ledger_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.finance_balances()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能看公司余额' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((
  SELECT jsonb_agg(jsonb_build_object(
    'account', a.account_name, 'currency', a.currency,
    'kind', CASE WHEN a.account_name ~* '(uob|maybank|cimb|public bank|rhb|hong leong|bank|银行)' THEN 'bank'
                 WHEN a.account_name ~ '垫付' THEN 'advance' ELSE 'cash' END,
    'income', a.inc, 'expense', a.outg, 'balance', a.inc - a.outg,
    'count', a.n, 'review', a.rv, 'first_date', a.d0, 'last_date', a.d1,
    'bank_balance', (SELECT nullif(replace(substring(e.review_note FROM '银行余额 ([-0-9,.]+)'), ',', ''), '')::numeric
       FROM company_ledger_entries e WHERE e.account_name = a.account_name AND e.currency = a.currency AND e.status <> 'void' AND e.review_note ~ '银行余额 [-0-9]'
       ORDER BY e.entry_date DESC, e.source_row DESC NULLS LAST, e.created_at DESC LIMIT 1))
   ORDER BY a.currency DESC, a.inc - a.outg DESC)
  FROM (SELECT account_name, currency,
          coalesce(sum(amount) FILTER (WHERE direction = 'in'), 0) inc,
          coalesce(sum(amount) FILTER (WHERE direction = 'out'), 0) outg,
          count(*) n, count(*) FILTER (WHERE status = 'review') rv, min(entry_date) d0, max(entry_date) d1
        FROM company_ledger_entries WHERE status <> 'void' AND btrim(account_name) <> ''
        GROUP BY account_name, currency) a), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.finance_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_balances() TO authenticated;
COMMIT;
-- 跑完看一眼：每个账户的余额（作废的不算）
SELECT account_name 账户, currency 币种, coalesce(sum(amount) FILTER (WHERE direction = 'in'), 0) - coalesce(sum(amount) FILTER (WHERE direction = 'out'), 0) 余额,
       count(*) 笔数, max(entry_date) 截至
FROM public.company_ledger_entries WHERE status <> 'void' GROUP BY account_name, currency ORDER BY currency DESC, 3 DESC;
