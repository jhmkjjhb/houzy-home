-- 整装清单每一项的「备注 / 做法」（2026-12-01）
-- 只给员工和施工监理看，客户看不到；合同锁定后也能随时改，不影响合同金额和条款。
-- 可重复执行。
BEGIN;

CREATE TABLE IF NOT EXISTS public.renovation_line_notes (
 project_id uuid NOT NULL REFERENCES public.renovation_projects(id) ON DELETE CASCADE,
 line_id text NOT NULL,
 note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 1000),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (project_id, line_id)
);
ALTER TABLE public.renovation_line_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renovation_line_notes FROM anon, authenticated;
GRANT SELECT ON public.renovation_line_notes TO authenticated;
DROP POLICY IF EXISTS reno_line_notes_read ON public.renovation_line_notes;
CREATE POLICY reno_line_notes_read ON public.renovation_line_notes FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.renovation_projects p WHERE p.id = project_id AND public._reno_access(p.store_id, p.created_by)));

-- 员工写备注：空内容 = 删除备注
CREATE OR REPLACE FUNCTION public.renovation_line_note_set(p_project uuid, p_line text, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.renovation_projects; n text := btrim(coalesce(p_note, ''));
BEGIN
 SELECT * INTO r FROM public.renovation_projects WHERE id = p_project;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这个项目'; END IF;
 IF NOT public._reno_access(r.store_id, r.created_by) THEN RAISE EXCEPTION '没有权限修改这个项目的备注'; END IF;
 IF coalesce(btrim(p_line), '') = '' OR char_length(p_line) > 80 THEN RAISE EXCEPTION '清单项目编号不对'; END IF;
 IF char_length(n) > 1000 THEN RAISE EXCEPTION '备注最多 1000 字'; END IF;
 IF n = '' THEN
  DELETE FROM public.renovation_line_notes WHERE project_id = p_project AND line_id = p_line;
 ELSE
  INSERT INTO public.renovation_line_notes(project_id, line_id, note, updated_by, updated_at)
  VALUES (p_project, p_line, n, auth.uid(), now())
  ON CONFLICT (project_id, line_id) DO UPDATE SET note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now();
 END IF;
 INSERT INTO public.renovation_audit(project_id, actor, action, payload)
 VALUES (p_project, auth.uid(), 'line_note', jsonb_build_object('line_id', p_line, 'note', n));
END $$;
REVOKE ALL ON FUNCTION public.renovation_line_note_set(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_line_note_set(uuid, text, text) TO authenticated;

-- 施工监理看备注：内部监理用登录身份，外部监理用链接 + 验证码（和工地页面同一套验证）
CREATE OR REPLACE FUNCTION public.renovation_site_line_notes(p_project uuid, p_auth jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s public.renovation_site_supervisors;
BEGIN
 s := public._reno_site_who(p_project, p_auth);
 RETURN coalesce((SELECT jsonb_object_agg(line_id, note) FROM public.renovation_line_notes WHERE project_id = s.project_id), '{}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.renovation_site_line_notes(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.renovation_site_line_notes(uuid, jsonb) TO anon, authenticated;

COMMIT;
