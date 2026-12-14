-- 提醒记录：左滑删除（2026-12-14）
-- 只能删自己的提醒；删了就没了（不影响请款、问题等原记录，只是这条提醒）。
-- 依赖 notification_inbox_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.notifications_delete(p_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 DELETE FROM notifications WHERE user_id = auth.uid() AND id = p_id;
$$;
REVOKE ALL ON FUNCTION public.notifications_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_delete(uuid) TO authenticated;
COMMIT;
