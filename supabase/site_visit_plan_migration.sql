-- 监理工作计划（巡场安排）（2026-12-03）
-- 监理自己在日历上排「哪天、上午 / 下午、去哪个工地、做什么」；当天在那个工地交了日志就算去过。
-- 店长和上级按项目权限只读（工地动态的日历用）。每天早上 8 点推送当天安排给监理本人。
-- 只有内部监理（有账号）能排；外部监理不用。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.renovation_site_visits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.renovation_projects(id) ON DELETE CASCADE,
 supervisor_id uuid NOT NULL REFERENCES public.renovation_site_supervisors(id),
 profile_id uuid NOT NULL REFERENCES public.profiles(id),
 on_date date NOT NULL,
 slot text NOT NULL DEFAULT 'day' CHECK (slot IN ('am','pm','day')),
 note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reno_site_visits_profile ON public.renovation_site_visits(profile_id, on_date);
CREATE INDEX IF NOT EXISTS reno_site_visits_project ON public.renovation_site_visits(project_id, on_date);
ALTER TABLE public.renovation_site_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renovation_site_visits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.renovation_site_visits TO authenticated;
DROP POLICY IF EXISTS reno_site_visits_read ON public.renovation_site_visits;
CREATE POLICY reno_site_visits_read ON public.renovation_site_visits FOR SELECT TO authenticated
 USING (profile_id = auth.uid() OR EXISTS (SELECT 1 FROM public.renovation_projects p WHERE p.id = project_id AND public._reno_access(p.store_id, p.created_by)));

-- 监理：我在某段时间的安排 + 我交过日志的日子（日历用）
CREATE OR REPLACE FUNCTION public.renovation_site_my_plan(p_from date, p_to date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object(
  'visits', coalesce((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'project_id', v.project_id, 'on_date', v.on_date, 'slot', v.slot, 'note', v.note) ORDER BY v.on_date, v.slot)
    FROM renovation_site_visits v WHERE v.profile_id = auth.uid() AND v.on_date BETWEEN p_from AND p_to), '[]'::jsonb),
  'logs', coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('project_id', e.project_id, 'on_date', e.on_date))
    FROM renovation_site_entries e JOIN renovation_site_supervisors s ON s.id = e.supervisor_id
    WHERE s.profile_id = auth.uid() AND e.on_date BETWEEN p_from AND p_to), '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.renovation_site_my_plan(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_my_plan(date, date) TO authenticated;

-- 监理：加一条安排（只能排自己正在负责的工地，日期不能早于今天）
CREATE OR REPLACE FUNCTION public.renovation_site_visit_save(p_project uuid, p_on date, p_slot text, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s renovation_site_supervisors; nid uuid;
BEGIN
 SELECT * INTO s FROM renovation_site_supervisors WHERE project_id = p_project AND profile_id = auth.uid() AND kind = 'internal' AND active LIMIT 1;
 IF s.id IS NULL THEN RAISE EXCEPTION '你不是这个工地的监理'; END IF;
 IF p_on IS NULL OR p_on < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '只能安排今天或以后的日子'; END IF;
 IF p_on > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + 120 THEN RAISE EXCEPTION '最多提前 4 个月安排'; END IF;
 IF coalesce(p_slot, '') NOT IN ('am', 'pm', 'day') THEN RAISE EXCEPTION '请选上午、下午或全天'; END IF;
 IF EXISTS (SELECT 1 FROM renovation_site_visits WHERE profile_id = auth.uid() AND project_id = p_project AND on_date = p_on AND slot = p_slot) THEN RAISE EXCEPTION '这一天这个时段已经安排了这个工地'; END IF;
 INSERT INTO renovation_site_visits(project_id, supervisor_id, profile_id, on_date, slot, note)
  VALUES (p_project, s.id, auth.uid(), p_on, p_slot, left(trim(coalesce(p_note, '')), 200)) RETURNING id INTO nid;
 RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.renovation_site_visit_save(uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_visit_save(uuid, date, text, text) TO authenticated;

-- 监理：删掉自己的一条安排（过去的不能删，留作记录）
CREATE OR REPLACE FUNCTION public.renovation_site_visit_delete(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 DELETE FROM renovation_site_visits WHERE id = p_id AND profile_id = auth.uid() AND on_date >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 IF NOT FOUND THEN RAISE EXCEPTION '这条安排不能删（已经过去或不是你的）'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.renovation_site_visit_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_visit_delete(uuid) TO authenticated;

-- 每天 8 点：把当天安排推给监理本人（一人一条）
CREATE OR REPLACE FUNCTION public._site_visit_morning_push() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record; t date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 FOR r IN SELECT v.profile_id, string_agg(CASE v.slot WHEN 'am' THEN '上午 ' WHEN 'pm' THEN '下午 ' ELSE '' END || coalesce(nullif(p.address, ''), p.contract_no) || CASE WHEN v.note <> '' THEN '（' || v.note || '）' ELSE '' END, '；' ORDER BY v.slot) txt, count(*) n
  FROM renovation_site_visits v JOIN renovation_projects p ON p.id = v.project_id WHERE v.on_date = t GROUP BY v.profile_id LOOP
  PERFORM _push_send(ARRAY[r.profile_id], '📅 今天要去 ' || r.n || ' 个工地', left(r.txt, 280), '/portal/renovation-site.html', 'visit-' || t);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._site_visit_morning_push() FROM PUBLIC, anon, authenticated;
COMMIT;

-- 00:00 UTC = 马来西亚 08:00
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'site-visit-morning';
SELECT cron.schedule('site-visit-morning', '0 0 * * *', $job$ SELECT public._site_visit_morning_push(); $job$);
