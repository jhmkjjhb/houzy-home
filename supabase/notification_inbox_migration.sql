-- 提醒记录（2026-12-03）
-- 每次系统发手机提醒，同时在系统里给每个收件人留一条记录（标题、内容、时间、点开去哪里、看过没有）。
-- 手机通知划掉了、没开提醒、换了手机，都能在「提醒记录」里翻到。记录保留 60 天。
-- 依赖 push_notifications_migration.sql。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 url text NOT NULL DEFAULT '/portal/staff.html',
 tag text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX IF NOT EXISTS notifications_user_time ON public.notifications(user_id, created_at DESC);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
DROP POLICY IF EXISTS notifications_own ON public.notifications;
CREATE POLICY notifications_own ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 发提醒：先给所有收件人留记录（没开手机提醒的人也有），再推送给开了提醒的设备
CREATE OR REPLACE FUNCTION public._push_send(p_users uuid[], p_title text, p_body text, p_url text, p_tag text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE everyone uuid[]; u uuid[]; s text;
BEGIN
 SELECT array_agg(DISTINCT x) INTO everyone FROM unnest(p_users) x WHERE x IS NOT NULL AND x IS DISTINCT FROM auth.uid();
 IF everyone IS NULL THEN RETURN; END IF;
 BEGIN
  INSERT INTO notifications(user_id, title, body, url, tag)
   SELECT x, left(coalesce(p_title, 'HOUZY HOME'), 200), left(coalesce(p_body, ''), 500), CASE WHEN coalesce(p_url, '') LIKE '/%' THEN left(p_url, 300) ELSE '/portal/staff.html' END, left(coalesce(p_tag, ''), 80)
   FROM unnest(everyone) x WHERE EXISTS (SELECT 1 FROM profiles WHERE id = x);
  DELETE FROM notifications WHERE user_id = ANY(everyone) AND created_at < now() - interval '60 days';
 EXCEPTION WHEN others THEN NULL;
 END;
 SELECT array_agg(x) INTO u FROM unnest(everyone) x WHERE EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = x);
 IF u IS NULL THEN RETURN; END IF;
 SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name = 'push_hook_secret';
 IF s IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(
  url := 'https://csabbxiijzghooppayae.supabase.co/functions/v1/push-notify',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
  body := jsonb_build_object('user_ids', to_jsonb(u), 'title', p_title, 'body', p_body, 'url', p_url, 'tag', p_tag),
  timeout_milliseconds := 10000);
EXCEPTION WHEN others THEN RETURN;
END $$;
REVOKE ALL ON FUNCTION public._push_send(uuid[], text, text, text, text) FROM PUBLIC, anon, authenticated;

-- 我的提醒记录（最近 N 条）+ 未读数
CREATE OR REPLACE FUNCTION public.notifications_mine(p_limit int DEFAULT 50)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object(
  'unread', (SELECT count(*) FROM notifications WHERE user_id = auth.uid() AND read_at IS NULL),
  'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'url', url, 'created_at', created_at, 'read', read_at IS NOT NULL) ORDER BY created_at DESC)
    FROM (SELECT * FROM notifications WHERE user_id = auth.uid() ORDER BY created_at DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)) n), '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.notifications_mine(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_mine(int) TO authenticated;

-- 标为已读：传一条的 id；不传（null）= 全部已读
CREATE OR REPLACE FUNCTION public.notifications_read(p_id uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 UPDATE notifications SET read_at = now() WHERE user_id = auth.uid() AND read_at IS NULL AND (p_id IS NULL OR id = p_id);
$$;
REVOKE ALL ON FUNCTION public.notifications_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_read(uuid) TO authenticated;
COMMIT;
