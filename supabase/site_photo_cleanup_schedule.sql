-- 工地照片清理：每天马来西亚凌晨 3 点（19:00 UTC）自动跑一次（2026-12-03）
-- 第一次开之前先用 renovation_photo_cleanup_plan() 列清单给用户确认。依赖 site_photo_cleanup_migration.sql、
-- 云端函数 site-photo-cleanup 已部署、vault 里已有 push_hook_secret。可重复执行。
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE OR REPLACE FUNCTION public._site_photo_cleanup_call() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text;
BEGIN
 SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name = 'push_hook_secret';
 IF s IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(url := 'https://csabbxiijzghooppayae.supabase.co/functions/v1/site-photo-cleanup',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), body := '{}'::jsonb, timeout_milliseconds := 120000);
END $$;
REVOKE ALL ON FUNCTION public._site_photo_cleanup_call() FROM PUBLIC, anon, authenticated;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'site-photo-cleanup';
SELECT cron.schedule('site-photo-cleanup', '0 19 * * *', $job$ SELECT public._site_photo_cleanup_call(); $job$);
