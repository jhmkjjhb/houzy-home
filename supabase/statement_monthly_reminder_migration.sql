-- 每个月导一次银行流水（2026-12-04）
-- 付款对账上传流水时，记下导了哪个户口、哪段日期（文件内容不存）。
-- 每月 3 号早上 9:00 起，上个月的 UOB 流水还没导，就每天提醒财务，直到导了为止。
-- 5 月到 11 月的 UOB 流水已经导进公司总账，先记成已导。
-- 依赖 notification_inbox_migration.sql。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.finance_statement_uploads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account text NOT NULL DEFAULT 'UOB 马币',
 period_from date NOT NULL,
 period_to date NOT NULL,
 file_name text NOT NULL DEFAULT '',
 lines integer NOT NULL DEFAULT 0,
 uploaded_by uuid REFERENCES public.profiles(id),
 uploaded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_statement_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_statement_uploads FROM PUBLIC, anon, authenticated;
INSERT INTO public.finance_statement_uploads(account, period_from, period_to, file_name, lines)
SELECT 'UOB 马币', m::date, (m + interval '1 month - 1 day')::date, '已导入公司总账（12-04）', 0
FROM generate_series('2026-05-01'::date, '2026-11-01'::date, interval '1 month') m
WHERE NOT EXISTS (SELECT 1 FROM public.finance_statement_uploads u WHERE u.account = 'UOB 马币' AND u.period_from <= m::date AND u.period_to >= (m + interval '1 month - 1 day')::date);

CREATE OR REPLACE FUNCTION public.finance_statement_log(p_account text, p_from date, p_to date, p_file text, p_lines integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN RETURN; END IF;
 INSERT INTO finance_statement_uploads(account, period_from, period_to, file_name, lines, uploaded_by)
 VALUES (left(coalesce(nullif(p_account, ''), 'UOB 马币'), 40), p_from, p_to, left(coalesce(p_file, ''), 200), coalesce(p_lines, 0), auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.finance_statement_log(text, date, date, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_statement_log(text, date, date, text, integer) TO authenticated;

-- 上个月的流水导了没有：返回还没导的月份（最近 6 个月内，从有记录的第一个月算起）
CREATE OR REPLACE FUNCTION public._statement_missing(p_account text DEFAULT 'UOB 马币') RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(array_agg(to_char(m, 'YYYY-MM') ORDER BY m), '{}') FROM generate_series(
   greatest(date_trunc('month', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - interval '6 months'),
            coalesce((SELECT date_trunc('month', min(period_from)) FROM finance_statement_uploads WHERE account = p_account), date_trunc('month', now()))),
   date_trunc('month', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) - interval '1 month', interval '1 month') m
 WHERE NOT EXISTS (SELECT 1 FROM finance_statement_uploads u WHERE u.account = p_account AND u.period_from <= m::date AND u.period_to >= (m + interval '1 month - 1 day')::date);
$$;
REVOKE ALL ON FUNCTION public._statement_missing(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.finance_statement_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RETURN '{}'::jsonb; END IF;
 RETURN jsonb_build_object('missing', to_jsonb(public._statement_missing('UOB 马币')),
  'last', (SELECT jsonb_build_object('from', period_from, 'to', period_to, 'at', uploaded_at) FROM finance_statement_uploads WHERE account = 'UOB 马币' ORDER BY period_to DESC, uploaded_at DESC LIMIT 1));
END $$;
REVOKE ALL ON FUNCTION public.finance_statement_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_statement_status() TO authenticated;

CREATE OR REPLACE FUNCTION public._push_statement_reminder() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE miss text[] := public._statement_missing('UOB 马币');
BEGIN
 IF extract(day FROM (now() AT TIME ZONE 'Asia/Kuala_Lumpur')) < 3 OR coalesce(array_length(miss, 1), 0) = 0 THEN RETURN; END IF;
 PERFORM _push_send(_push_finance(), '🏦 该导 UOB 银行流水了：' || array_to_string(miss, '、') || ' 还没导',
  '网银导出这几个月的对账单 → 财务「付款」→「付款对账」→ 选银行流水文件。配对、归属完，这个月的账才算对完',
  '/portal/finance.html?tab=bankout', 'statement-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
END $$;
REVOKE ALL ON FUNCTION public._push_statement_reminder() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'statement-reminder') THEN PERFORM cron.unschedule('statement-reminder'); END IF;
 PERFORM cron.schedule('statement-reminder', '5 1 * * *', 'SELECT public._push_statement_reminder()');
END $$;
COMMIT;
-- 停用：SELECT cron.unschedule('statement-reminder');
