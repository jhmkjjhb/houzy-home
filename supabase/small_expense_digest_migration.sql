-- RM 500 以下小额请款每日汇总 → 店长（2026-12-04）
-- 小额请款不用店长批、直接到财务待付款；每天早上 9:00（马来西亚时间）把昨天这家门店的小额请款汇总发给店长：
-- 几笔、合计多少、谁报了几笔。只是提醒，不改审批规则。财务直接登记的已付款不算。
-- 依赖 notification_detail_text_migration.sql（_push_send / _push_managers / _push_money / _push_who）。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._push_small_expense_digest() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record; d date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 1;
BEGIN
 FOR r IN
  SELECT x.store_id, x.currency, count(*) n, sum(x.amount) total,
   (SELECT string_agg(w, '、' ORDER BY t DESC) FROM (
     SELECT coalesce(nullif(_push_who(y.created_by), ''), '某人') || ' ' || count(*) || ' 笔 ' || _push_money(sum(y.amount), x.currency) w, sum(y.amount) t
     FROM renovation_expenses y
     WHERE y.store_id = x.store_id AND y.currency = x.currency AND y.approved_by = y.created_by AND y.paid_by IS DISTINCT FROM y.created_by
      AND y.status IN ('approved', 'paid') AND (y.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date = d
     GROUP BY y.created_by ORDER BY sum(y.amount) DESC LIMIT 5) z) who
  FROM renovation_expenses x
  WHERE x.approved_by = x.created_by AND x.paid_by IS DISTINCT FROM x.created_by
   AND x.status IN ('approved', 'paid') AND (x.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date = d
  GROUP BY x.store_id, x.currency
 LOOP
  PERFORM _push_send(_push_managers(r.store_id), '🧾 昨天小额请款 ' || r.n || ' 笔 · ' || _push_money(r.total, r.currency),
   concat_ws(' · ', (SELECT name FROM stores WHERE id = r.store_id), to_char(d, 'MM/DD'), r.who, 'RM 500 以下不用批，已到财务待付款'),
   '/portal/finance.html?tab=board', 'small-' || r.store_id || '-' || d);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._push_small_expense_digest() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname = 'small-expense-digest') THEN PERFORM cron.unschedule('small-expense-digest'); END IF;
 PERFORM cron.schedule('small-expense-digest', '0 1 * * *', 'SELECT public._push_small_expense_digest()');
END $$;
COMMIT;
-- 停用：SELECT cron.unschedule('small-expense-digest');
