-- 没归处 / 没来由的钱，全部提醒（2026-12-04）
-- 1. finance_unattributed_counts()：财务页总览显示「还有几笔没归」
-- 2. 每天早上 9:00（马来西亚时间）发给财务：总账里支出没归处、进账没来由、没写是谁 / 没配对的笔数，
--    已付款没选户口的、已付款超过 7 天还没对银行流水的。全部清零就不发。
-- 依赖 ledger_every_entry_attributed_migration.sql、expense_paid_account_migration.sql、notification_inbox_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._finance_unattributed() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object(
  'expense_no_dest', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND direction = 'out' AND entry_kind = 'operating_expense' AND expense_id IS NULL AND asset_id IS NULL),
  'income_no_source', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND direction = 'in' AND entry_kind = 'income' AND income_project_id IS NULL AND income_order_id IS NULL AND btrim(income_note) = ''),
  'unclassified', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind = 'unclassified'),
  'no_person', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind IN ('capital', 'owner_advance', 'owner_repayment', 'shareholder_loan') AND btrim(counterparty) = ''),
  'no_pair', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind IN ('fx_exchange', 'transfer', 'intercompany') AND btrim(pair_key) = '' AND btrim(counterparty) = ''),
  'paid_no_account', (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND paid_account IS NULL),
  'paid_not_banked', (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND bank_status IS DISTINCT FROM 'ok' AND paid_on < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 7));
$$;
REVOKE ALL ON FUNCTION public._finance_unattributed() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.finance_unattributed_counts() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RETURN '{}'::jsonb; END IF;
 RETURN public._finance_unattributed();
END $$;
REVOKE ALL ON FUNCTION public.finance_unattributed_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_unattributed_counts() TO authenticated;

CREATE OR REPLACE FUNCTION public._push_unattributed_digest() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c jsonb := public._finance_unattributed(); ledger int; parts text;
BEGIN
 ledger := (c->>'expense_no_dest')::int + (c->>'income_no_source')::int + (c->>'unclassified')::int + (c->>'no_person')::int + (c->>'no_pair')::int;
 parts := concat_ws(' · ',
  nullif((c->>'expense_no_dest') || ' 笔支出没归处', '0 笔支出没归处'),
  nullif((c->>'income_no_source') || ' 笔进账没来由', '0 笔进账没来由'),
  nullif((c->>'unclassified') || ' 笔没分类', '0 笔没分类'),
  nullif((c->>'no_person') || ' 笔没写是谁', '0 笔没写是谁'),
  nullif((c->>'no_pair') || ' 笔换汇 / 转账没配对', '0 笔换汇 / 转账没配对'));
 IF ledger > 0 THEN
  PERFORM _push_send(_push_finance(), '📒 公司总账还有 ' || ledger || ' 笔没归', parts || ' · 打开总账，筛「还没归的」逐笔补上',
   '/portal/company-ledger.html', 'unattr-ledger-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
 END IF;
 IF (c->>'paid_no_account')::int + (c->>'paid_not_banked')::int > 0 THEN
  PERFORM _push_send(_push_finance(), '💳 已付款还有 ' || ((c->>'paid_no_account')::int + (c->>'paid_not_banked')::int) || ' 笔没对清',
   concat_ws(' · ', nullif((c->>'paid_no_account') || ' 笔没选付款户口', '0 笔没选付款户口'), nullif((c->>'paid_not_banked') || ' 笔付款超过 7 天还没对银行流水', '0 笔付款超过 7 天还没对银行流水')),
   '/portal/finance.html?tab=bankout', 'unattr-bank-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
 END IF;
END $$;
REVOKE ALL ON FUNCTION public._push_unattributed_digest() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'unattributed-digest') THEN PERFORM cron.unschedule('unattributed-digest'); END IF;
 PERFORM cron.schedule('unattributed-digest', '0 1 * * *', 'SELECT public._push_unattributed_digest()');
END $$;
COMMIT;
-- 停用：SELECT cron.unschedule('unattributed-digest');
