-- 施工监理现场记录 → 手机提醒（2026-12-02）
-- 监理记问题、报延误、报停工、验收不合格时，给这家门店能管这个工地的人（本店店长、区域经理、总经理 / 管理员）发手机提醒。
-- 点提醒直接打开这个工地的整装订单。只发给开启过手机提醒的人；发不出去不影响监理保存记录。
-- 依赖 push_notifications_migration.sql（_push_send / _push_managers）。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._push_on_site_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects; who text; t text;
BEGIN
 IF NEW.kind = 'inspection' AND coalesce((NEW.data->>'pass')::boolean, true) THEN RETURN NEW; END IF;
 IF NEW.kind NOT IN ('issue', 'delay', 'pause', 'inspection') THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 SELECT name INTO who FROM renovation_site_supervisors WHERE id = NEW.supervisor_id;
 t := CASE NEW.kind
  WHEN 'issue' THEN '⚠ 工地问题 '
  WHEN 'delay' THEN '⏳ 报延误 ' || coalesce(NEW.data->>'days', '') || ' 天 · 待确认 '
  WHEN 'pause' THEN '⏸ 报停工 · 待确认 '
  ELSE '❌ 验收不合格 ' END || coalesce(p.contract_no, '');
 PERFORM _push_send(_push_managers(p.store_id), t,
  coalesce(p.address, '') || ' · ' || coalesce(who, '监理') || CASE WHEN NEW.note <> '' THEN '：' || left(NEW.note, 80) ELSE '' END,
  '/portal/renovation.html#' || p.id, 'site-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._push_on_site_entry() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_site_entry ON public.renovation_site_entries;
CREATE TRIGGER push_on_site_entry AFTER INSERT ON public.renovation_site_entries FOR EACH ROW EXECUTE FUNCTION public._push_on_site_entry();
COMMIT;
