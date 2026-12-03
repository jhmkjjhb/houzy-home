-- 工地照片到期自动清理（2026-12-03）
-- 规则（用户 2026-12-02 定）：
--   · 每天的工地日志照片：竣工验收日 + 90 天后删。
--   · 证据照片（验收、问题和问题处理后、到货、开工、完工、延误、停工）：留到质保期结束再删。
--     质保期 = 竣工验收日 + 合同清单里最长的部件质保年数；清单里没写年数的按 1 年。
--   · 只删照片文件，文字记录永远保留；删后记录上写「照片已于某日清理（N 张）」。
--   · 没有竣工验收的项目一张都不删。
-- 这个文件只建「算清单」和「删完做记号」两个函数；真正删文件的是云端函数 site-photo-cleanup，
-- 每天定时任务另在 site_photo_cleanup_schedule.sql 里开（第一次真删之前先给用户看清单）。可重复执行。
BEGIN;

-- 每个项目两类照片的到期日
CREATE OR REPLACE FUNCTION public._reno_photo_due(p renovation_projects)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN p.accepted_on IS NULL THEN jsonb_build_object('log',NULL,'evidence',NULL,'years',NULL) ELSE
  jsonb_build_object('log',p.accepted_on+90,
   'years',y.years,
   'evidence',(p.accepted_on+make_interval(years=>y.years))::date) END
 FROM (SELECT greatest(1,coalesce(max(CASE WHEN (w->>'years') ~ '^\d+(\.\d+)?$' THEN ceil((w->>'years')::numeric)::int END),1)) years
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p.snapshot->'lines')='array' THEN p.snapshot->'lines' ELSE '[]'::jsonb END) l
  LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l->'warranties')='array' THEN l->'warranties' ELSE '[]'::jsonb END) w ON true) y;
$$;
REVOKE ALL ON FUNCTION public._reno_photo_due(renovation_projects) FROM PUBLIC,anon,authenticated;

-- 某一天（默认今天）到期要删的照片：每张一行
CREATE OR REPLACE FUNCTION public.renovation_photo_cleanup_plan(p_on date DEFAULT NULL)
RETURNS TABLE(entry_id uuid,project_id uuid,contract_no text,kind text,path text,due_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH t AS (SELECT coalesce(p_on,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) d),
 e AS (
  SELECT e.id,e.project_id,p.contract_no,e.kind,
   (CASE WHEN e.kind='log' THEN (public._reno_photo_due(p)->>'log') ELSE (public._reno_photo_due(p)->>'evidence') END)::date due,
   e.photos||coalesce(CASE WHEN jsonb_typeof(e.resolution->'photos')='array' THEN e.resolution->'photos' END,'[]'::jsonb) ps
  FROM renovation_site_entries e JOIN renovation_projects p ON p.id=e.project_id
  WHERE p.accepted_on IS NOT NULL AND (jsonb_array_length(e.photos)>0 OR jsonb_array_length(coalesce(e.resolution->'photos','[]'::jsonb))>0))
 SELECT e.id,e.project_id,e.contract_no,e.kind,x->>'path',e.due FROM e,t,jsonb_array_elements(e.ps) x
 WHERE e.due IS NOT NULL AND e.due<=t.d AND coalesce(x->>'path','')<>''
 ORDER BY e.id;
$$;
REVOKE ALL ON FUNCTION public.renovation_photo_cleanup_plan(date) FROM PUBLIC,anon,authenticated;

-- 云端函数删完文件后调用：清掉记录上的照片路径，在每条记录上写清理日期和张数（项目操作记录要求有操作人，自动清理不写进去）
CREATE OR REPLACE FUNCTION public.renovation_photo_cleanup_mark(p_entries uuid[])
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n int:=0; r record;
BEGIN
 FOR r IN SELECT id,project_id,jsonb_array_length(photos)+jsonb_array_length(coalesce(resolution->'photos','[]'::jsonb)) c
  FROM renovation_site_entries WHERE id=ANY(p_entries) LOOP
  UPDATE renovation_site_entries SET photos='[]'::jsonb,
   resolution=CASE WHEN resolution ? 'photos' THEN resolution||jsonb_build_object('photos','[]'::jsonb) ELSE resolution END,
   data=coalesce(data,'{}'::jsonb)||jsonb_build_object('photos_cleared',jsonb_build_object('on',(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,'count',r.c))
  WHERE id=r.id;
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.renovation_photo_cleanup_mark(uuid[]) FROM PUBLIC,anon,authenticated;

-- 整装订单里给员工看：这个项目照片什么时候清理、还剩多少张（清理前 7 天在页面上提示，可以先打包下载）
CREATE OR REPLACE FUNCTION public.renovation_photo_cleanup_info(p_project uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects; d jsonb;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id=p_project;
 IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN RAISE EXCEPTION '没有权限'; END IF;
 d:=public._reno_photo_due(p);
 RETURN d||jsonb_build_object(
  'log_photos',(SELECT coalesce(sum(jsonb_array_length(photos)),0) FROM renovation_site_entries WHERE project_id=p.id AND kind='log'),
  'evidence_photos',(SELECT coalesce(sum(jsonb_array_length(photos)+jsonb_array_length(coalesce(resolution->'photos','[]'::jsonb))),0) FROM renovation_site_entries WHERE project_id=p.id AND kind<>'log'));
END $$;
REVOKE ALL ON FUNCTION public.renovation_photo_cleanup_info(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_photo_cleanup_info(uuid) TO authenticated;
COMMIT;
