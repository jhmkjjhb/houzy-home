-- 工作日历（2026-12-04 重做）：每个人自己的工作事项（日期、时间、工地、提醒、完成）。
-- 店长及以上可以派给本店同事（区域经理 / 总经理按权限）。到提醒时间推送给执行人（每 5 分钟查一次）。
-- 另加：监理巡场拖动改期 renovation_site_visit_move。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.work_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
 on_date date NOT NULL,
 start_time time,
 end_time time,
 project_id uuid REFERENCES public.renovation_projects(id) ON DELETE SET NULL,
 note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
 remind_at timestamptz,
 reminded_at timestamptz,
 done_at timestamptz,
 created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (end_time IS NULL OR start_time IS NULL OR end_time >= start_time)
);
CREATE INDEX IF NOT EXISTS work_items_owner ON public.work_items(owner_id, on_date);
CREATE INDEX IF NOT EXISTS work_items_creator ON public.work_items(created_by, on_date);
CREATE INDEX IF NOT EXISTS work_items_remind ON public.work_items(remind_at) WHERE reminded_at IS NULL AND done_at IS NULL;
ALTER TABLE public.work_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.work_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.work_items TO authenticated;
DROP POLICY IF EXISTS work_items_read ON public.work_items;
CREATE POLICY work_items_read ON public.work_items FOR SELECT TO authenticated
 USING (owner_id = auth.uid() OR created_by = auth.uid());

-- 能不能把事项派给某人：自己永远可以；店长 = 本店；区域经理 = 本区域；总经理 / 管理员 = 全部
CREATE OR REPLACE FUNCTION public._work_can_assign(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT p_owner = auth.uid() OR EXISTS (
  SELECT 1 FROM profiles me JOIN profiles o ON o.id = p_owner LEFT JOIN stores os ON os.id = o.store_id
  WHERE me.id = auth.uid() AND me.active AND o.active AND o.role NOT IN ('customer', 'supplier', 'logistics', 'warehouse')
   AND (public.auth_user_level() >= 4
    OR (public.auth_user_level() = 3 AND os.region = me.region)
    OR (public.auth_user_level() = 2 AND o.store_id = me.store_id)));
$$;
REVOKE ALL ON FUNCTION public._work_can_assign(uuid) FROM PUBLIC, anon, authenticated;

-- 我能派事项的人（下拉用）
CREATE OR REPLACE FUNCTION public.work_assignees() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), '(未填名字)'), 'role', p.role) ORDER BY p.id <> auth.uid(), p.name), '[]'::jsonb)
 FROM profiles p WHERE p.active AND p.role NOT IN ('customer', 'supplier', 'logistics', 'warehouse') AND public._work_can_assign(p.id);
$$;
REVOKE ALL ON FUNCTION public.work_assignees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_assignees() TO authenticated;

-- 新建 / 修改。p: {id?, owner_id?, title, on_date, start_time?, end_time?, project_id?, note?, remind_min?(提前几分钟提醒，空=不提醒), done?}
CREATE OR REPLACE FUNCTION public.work_item_save(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r work_items; v_owner uuid; v_day date; v_st time; v_en time; v_rem timestamptz; nid uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND active AND role NOT IN ('customer', 'supplier', 'logistics', 'warehouse')) THEN RAISE EXCEPTION '没有权限'; END IF;
 IF p ? 'id' AND nullif(p->>'id', '') IS NOT NULL THEN
  SELECT * INTO r FROM work_items WHERE id = (p->>'id')::uuid AND (owner_id = auth.uid() OR created_by = auth.uid());
  IF r.id IS NULL THEN RAISE EXCEPTION '找不到这条事项，或不是你的'; END IF;
 END IF;
 v_owner := coalesce(nullif(p->>'owner_id', '')::uuid, r.owner_id, auth.uid());
 IF v_owner IS DISTINCT FROM r.owner_id AND NOT public._work_can_assign(v_owner) THEN RAISE EXCEPTION '你不能把事项派给这位同事'; END IF;
 v_day := coalesce(nullif(p->>'on_date', '')::date, r.on_date);
 IF v_day IS NULL THEN RAISE EXCEPTION '请选日期'; END IF;
 IF length(btrim(coalesce(p->>'title', r.title, ''))) = 0 THEN RAISE EXCEPTION '请写要做什么'; END IF;
 v_st := nullif(p->>'start_time', '')::time; v_en := nullif(p->>'end_time', '')::time;
 IF v_st IS NOT NULL AND v_en IS NOT NULL AND v_en < v_st THEN RAISE EXCEPTION '结束时间不能早于开始时间'; END IF;
 IF nullif(p->>'remind_min', '') IS NOT NULL THEN
  v_rem := ((v_day + coalesce(v_st, time '09:00')) AT TIME ZONE 'Asia/Kuala_Lumpur') - make_interval(mins => (p->>'remind_min')::int);
 END IF;
 IF r.id IS NULL THEN
  INSERT INTO work_items(owner_id, title, on_date, start_time, end_time, project_id, note, remind_at)
  VALUES (v_owner, left(btrim(p->>'title'), 120), v_day, v_st, v_en, nullif(p->>'project_id', '')::uuid, left(btrim(coalesce(p->>'note', '')), 500), v_rem)
  RETURNING id INTO nid;
  IF v_owner <> auth.uid() THEN
   PERFORM _push_send(ARRAY[v_owner], '📌 新工作：' || left(btrim(p->>'title'), 60), to_char(v_day, 'MM/DD') || coalesce(' ' || to_char(v_st, 'HH24:MI'), '') || ' · ' || coalesce((SELECT name FROM profiles WHERE id = auth.uid()), '') || ' 派给你', '/portal/work-calendar.html', 'work-' || nid);
  END IF;
  RETURN nid;
 END IF;
 UPDATE work_items SET owner_id = v_owner, title = left(btrim(coalesce(p->>'title', title)), 120), on_date = v_day,
  start_time = CASE WHEN p ? 'start_time' THEN v_st ELSE start_time END, end_time = CASE WHEN p ? 'end_time' THEN v_en ELSE end_time END,
  project_id = CASE WHEN p ? 'project_id' THEN nullif(p->>'project_id', '')::uuid ELSE project_id END,
  note = CASE WHEN p ? 'note' THEN left(btrim(coalesce(p->>'note', '')), 500) ELSE note END,
  remind_at = CASE WHEN p ? 'remind_min' THEN v_rem ELSE remind_at END,
  reminded_at = CASE WHEN p ? 'remind_min' THEN NULL ELSE reminded_at END,
  done_at = CASE WHEN p ? 'done' THEN CASE WHEN (p->>'done')::boolean THEN coalesce(done_at, now()) END ELSE done_at END,
  updated_at = now()
 WHERE id = r.id;
 RETURN r.id;
END $$;
REVOKE ALL ON FUNCTION public.work_item_save(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_item_save(jsonb) TO authenticated;

-- 拖动改期：只改日期，提醒时间跟着平移
CREATE OR REPLACE FUNCTION public.work_item_move(p_id uuid, p_on date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF p_on IS NULL THEN RAISE EXCEPTION '请选日期'; END IF;
 UPDATE work_items SET remind_at = remind_at + (p_on - on_date) * interval '1 day',
  reminded_at = CASE WHEN p_on <> on_date THEN NULL ELSE reminded_at END, on_date = p_on, updated_at = now()
 WHERE id = p_id AND (owner_id = auth.uid() OR created_by = auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这条事项，或不是你的'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.work_item_move(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_item_move(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.work_item_delete(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 DELETE FROM work_items WHERE id = p_id AND (owner_id = auth.uid() OR created_by = auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这条事项，或不是你的'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.work_item_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_item_delete(uuid) TO authenticated;

-- 监理巡场拖动改期（规则同新建：只能改自己的、今天或以后、最多提前 120 天、同一时段不重复）
CREATE OR REPLACE FUNCTION public.renovation_site_visit_move(p_id uuid, p_on date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v renovation_site_visits; t date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 SELECT * INTO v FROM renovation_site_visits WHERE id = p_id AND profile_id = auth.uid();
 IF v.id IS NULL THEN RAISE EXCEPTION '这条安排不是你的'; END IF;
 IF v.on_date < t THEN RAISE EXCEPTION '已经过去的安排不能改'; END IF;
 IF p_on IS NULL OR p_on < t THEN RAISE EXCEPTION '只能改到今天或以后'; END IF;
 IF p_on > t + 120 THEN RAISE EXCEPTION '最多提前 4 个月安排'; END IF;
 IF EXISTS (SELECT 1 FROM renovation_site_visits WHERE profile_id = auth.uid() AND project_id = v.project_id AND on_date = p_on AND slot = v.slot AND id <> v.id) THEN RAISE EXCEPTION '那一天这个时段已经安排了这个工地'; END IF;
 UPDATE renovation_site_visits SET on_date = p_on WHERE id = v.id;
END $$;
REVOKE ALL ON FUNCTION public.renovation_site_visit_move(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_visit_move(uuid, date) TO authenticated;

-- 到点提醒（每 5 分钟）
CREATE OR REPLACE FUNCTION public._work_item_remind() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT w.* FROM work_items w WHERE w.remind_at <= now() AND w.remind_at > now() - interval '1 day' AND w.reminded_at IS NULL AND w.done_at IS NULL FOR UPDATE SKIP LOCKED LOOP
  UPDATE work_items SET reminded_at = now() WHERE id = r.id;
  PERFORM _push_send(ARRAY[r.owner_id], '⏰ ' || left(r.title, 60), to_char(r.on_date, 'MM/DD') || coalesce(' ' || to_char(r.start_time, 'HH24:MI'), '') || coalesce(' · ' || (SELECT coalesce(nullif(address, ''), contract_no) FROM renovation_projects WHERE id = r.project_id), ''), '/portal/work-calendar.html', 'work-' || r.id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._work_item_remind() FROM PUBLIC, anon, authenticated;
COMMIT;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'work-item-remind';
SELECT cron.schedule('work-item-remind', '*/5 * * * *', $job$ SELECT public._work_item_remind(); $job$);
