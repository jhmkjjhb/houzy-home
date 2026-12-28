-- 整装项目「转给跟单员」。可以重复执行。
-- 跟单员看得到：客户姓名电话、工项、图纸、进度、施工计划、待办、工地记录；
-- 看不到：成交价、收款、合同。因为跟单员没有项目本身的读取权限（_reno_access），只能经工地页拿到不含价钱的资料。
-- 负责人和业绩都不变。依赖：renovation_site_supervision 及之后的工地功能都已运行。
BEGIN;
ALTER TABLE public.renovation_site_supervisors ADD COLUMN IF NOT EXISTS duty text NOT NULL DEFAULT 'supervise';
ALTER TABLE public.renovation_site_supervisors ADD COLUMN IF NOT EXISTS duty_note text;
ALTER TABLE public.renovation_site_supervisors DROP CONSTRAINT IF EXISTS renovation_site_supervisors_duty_check;
ALTER TABLE public.renovation_site_supervisors ADD CONSTRAINT renovation_site_supervisors_duty_check CHECK (duty IN ('supervise','follow'));
CREATE UNIQUE INDEX IF NOT EXISTS renovation_one_follower ON public.renovation_site_supervisors(project_id) WHERE active AND duty='follow';

-- 以下四个函数照线上现版，只加跟单的部分
CREATE OR REPLACE FUNCTION public._reno_site_payload(p_project uuid, p_sup uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT jsonb_build_object(
  'project',jsonb_build_object('id',p.id,'contract_no',p.contract_no,'address',p.address,'handover_on',p.handover_on,'state',p.state,
   'phase_plan',coalesce(p.phase_plan,'{}'::jsonb),'phase_setup',coalesce(p.phase_setup,'{}'::jsonb),'phase_locked',p.phase_baseline_locked_at IS NOT NULL),
  'supervisor',(SELECT jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind,'duty',s.duty) FROM renovation_site_supervisors s WHERE s.id=p_sup),
  'today',(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  'work_orders',coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'group_name',regexp_replace(w.group_name,'^增项-[0-9a-fA-F-]{36} · ?','增项 · '),'assignee',w.assignee,
    'planned_start',w.planned_start,'planned_end',w.planned_end,
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object('line_id',i.line_id,'name',i.name,'spec',i.spec,'qty',i.qty,'unit',i.unit,'kind',i.kind,'stage',i.stage,'issue',i.issue_note,
       'expected_on',(SELECT b.expected_on FROM renovation_purchase_batches b WHERE b.id=i.batch_id),'arrived_on',i.arrived_on,'done_on',i.done_on) ORDER BY i.line_id)
      FROM renovation_work_items i WHERE i.work_order_id=w.id AND i.stage<>'cancelled'),'[]'::jsonb)) ORDER BY w.planned_start NULLS LAST,w.group_name)
   FROM renovation_work_orders w WHERE w.project_id=p.id AND w.cancelled_at IS NULL),'[]'::jsonb),
  'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'on_date',e.on_date,'note',e.note,'work_order_id',e.work_order_id,'photo_count',jsonb_array_length(e.photos),
    'data',e.data,'status',e.status,'mine',e.supervisor_id=p_sup,'created_at',e.created_at) ORDER BY e.created_at DESC)
   FROM (SELECT * FROM renovation_site_entries WHERE project_id=p.id AND (on_date>=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-45 OR status='open') ORDER BY created_at DESC LIMIT 200) e),'[]'::jsonb),
  'design',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'kind',f.kind,'title',f.title,'path',f.path,'mime',f.mime,'version',f.version,'created_at',f.created_at)
    ORDER BY f.kind DESC,f.title,f.created_at)
   FROM renovation_design_files f WHERE f.project_id=p.id AND f.removed_at IS NULL AND f.superseded_at IS NULL),'[]'::jsonb))
 || CASE WHEN EXISTS(SELECT 1 FROM renovation_site_supervisors s WHERE s.id=p_sup AND s.duty='follow') THEN jsonb_build_object('follow',jsonb_build_object(
  'customer_name',p.customer_name,'customer_phone',p.customer_phone,'owner_name',(SELECT name FROM profiles WHERE id=p.created_by),
  'note',(SELECT s.duty_note FROM renovation_site_supervisors s WHERE s.id=p_sup),'todos',_reno_project_todos(p.id))) ELSE '{}'::jsonb END
 FROM renovation_projects p WHERE p.id=p_project;
$function$;

CREATE OR REPLACE FUNCTION public.renovation_site_my()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('project_id',p.id,'contract_no',p.contract_no,'address',p.address,'handover_on',p.handover_on,'state',p.state,'duty',s.duty,
   'open_issues',(SELECT count(*) FROM renovation_site_entries e WHERE e.project_id=p.id AND e.kind='issue' AND e.status='open'),
   'logged_today',EXISTS(SELECT 1 FROM renovation_site_entries e WHERE e.project_id=p.id AND e.kind='log' AND e.on_date=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date),
   'arriving',(SELECT count(*) FROM renovation_work_items i JOIN renovation_purchase_batches b ON b.id=i.batch_id WHERE i.project_id=p.id AND i.stage='ordered' AND b.expected_on<=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date))
  ORDER BY p.handover_on NULLS LAST),'[]'::jsonb)
 FROM renovation_site_supervisors s JOIN renovation_projects p ON p.id=s.project_id
 WHERE s.profile_id=auth.uid() AND s.active AND s.kind='internal' AND p.state IN ('confirmed','executing');
$function$;

CREATE OR REPLACE FUNCTION public._reno_site_who(p_project uuid, p_auth jsonb)
 RETURNS renovation_site_supervisors
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s renovation_site_supervisors%ROWTYPE;
BEGIN
 IF p_auth IS NOT NULL AND jsonb_typeof(p_auth)='object' AND coalesce(p_auth->>'sid','')<>'' THEN
  SELECT * INTO s FROM renovation_site_supervisors WHERE id=(p_auth->>'sid')::uuid AND access_token=(p_auth->>'token')::uuid AND kind='external';
  IF s.id IS NULL OR NOT s.active THEN RAISE EXCEPTION '链接无效或已停用，请联系门店'; END IF;
  IF s.failed_checks>=8 OR p_auth->>'code' IS DISTINCT FROM s.access_code OR s.verified_until IS NULL OR s.verified_until<now() THEN RAISE EXCEPTION '验证已过期，请重新输入验证码'; END IF;
 ELSE
  SELECT * INTO s FROM renovation_site_supervisors WHERE project_id=p_project AND profile_id=auth.uid() AND active AND kind='internal'
   AND EXISTS(SELECT 1 FROM profiles u WHERE u.id=auth.uid() AND u.active IS NOT FALSE) ORDER BY duty DESC LIMIT 1;
  IF s.id IS NULL THEN RAISE EXCEPTION '你不是这个工地的监理'; END IF;
 END IF;
 IF p_project IS NOT NULL AND s.project_id<>p_project THEN RAISE EXCEPTION '你不是这个工地的监理'; END IF;
 RETURN s;
END $function$;

CREATE OR REPLACE FUNCTION public._reno_plan_editor(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT EXISTS(SELECT 1 FROM renovation_projects p WHERE p.id=p_project AND _reno_access(p.store_id,p.created_by))
  OR EXISTS(SELECT 1 FROM renovation_site_supervisors s JOIN profiles f ON f.id=s.profile_id
   WHERE s.project_id=p_project AND s.active AND s.kind='internal' AND s.profile_id=auth.uid() AND f.active=true AND (s.duty='follow' OR f.role='supervisor' OR 'supervisor'=ANY(f.extra_roles))) $function$;

-- 可以选谁：在职店员；店长以下只能选同店。负责人自己和已经是本工地监理的不列
CREATE OR REPLACE FUNCTION public._reno_follow_people(p_project uuid)
RETURNS TABLE(id uuid,name text,store text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT u.id,u.name,s.name FROM renovation_projects p JOIN profiles me ON me.id=auth.uid() AND me.active
  JOIN profiles u ON u.active AND (u.role='staff' OR 'staff'=ANY(u.extra_roles)) AND u.id IS DISTINCT FROM p.created_by
  LEFT JOIN stores s ON s.id=u.store_id
 WHERE p.id=p_project AND _reno_access(p.store_id,p.created_by) AND (me.role IN ('general_manager','admin','superadmin') OR u.store_id=p.store_id)
  AND NOT EXISTS(SELECT 1 FROM renovation_site_supervisors x WHERE x.project_id=p.id AND x.profile_id=u.id AND x.active AND x.duty='supervise');
$$;
CREATE OR REPLACE FUNCTION public.renovation_follow_info(p_project uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('follower_id',f.profile_id,'follower_name',f.name,'can_set',p.state IN ('confirmed','executing'),
  'people',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'store',x.store) ORDER BY x.store,x.name),'[]'::jsonb) FROM _reno_follow_people(p.id) x))
 FROM renovation_projects p LEFT JOIN renovation_site_supervisors f ON f.project_id=p.id AND f.active AND f.duty='follow'
 WHERE p.id=p_project AND _reno_access(p.store_id,p.created_by);
$$;
-- 转给 / 换人 / 收回（p_to 为空）；跟单员自己可以交回
CREATE OR REPLACE FUNCTION public.renovation_set_follower(p_project uuid,p_to uuid,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects;me profiles;old renovation_site_supervisors;v_to text;v_note text:=nullif(left(btrim(coalesce(p_note,'')),300),'');
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active;
 SELECT * INTO p FROM renovation_projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO old FROM renovation_site_supervisors WHERE project_id=p_project AND active AND duty='follow';
 IF me.id IS NULL OR p.id IS NULL OR NOT (_reno_access(p.store_id,p.created_by) OR (p_to IS NULL AND old.profile_id=me.id)) THEN
  RAISE EXCEPTION '你不能转这个项目，请找负责人或店长' USING ERRCODE='42501'; END IF;
 IF p_to IS NOT DISTINCT FROM old.profile_id THEN RETURN jsonb_build_object('ok',true); END IF;
 IF p_to IS NOT NULL THEN
  IF p.state NOT IN ('confirmed','executing') THEN RAISE EXCEPTION '合同确认后、竣工验收前才能转给跟单员'; END IF;
  SELECT name INTO v_to FROM _reno_follow_people(p_project) x WHERE x.id=p_to;
  IF NOT FOUND THEN RAISE EXCEPTION '不能转给这位同事：可能已离职、不同店，或已经在负责这个项目'; END IF;
 END IF;
 IF old.id IS NOT NULL THEN
  UPDATE renovation_site_supervisors SET active=false,ended_on=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,verified_until=NULL WHERE id=old.id; END IF;
 IF p_to IS NOT NULL THEN
  INSERT INTO renovation_site_supervisors(project_id,profile_id,name,phone,kind,access_code,created_by,duty,duty_note)
   SELECT p.id,u.id,coalesce(nullif(btrim(u.name),''),'跟单员'),coalesce(u.phone,''),'internal',_reno_site_code(),me.id,'follow',v_note FROM profiles u WHERE u.id=p_to; END IF;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p.id,me.id,CASE WHEN p_to IS NULL THEN 'follower_end' ELSE 'follower_set' END,
  jsonb_build_object('from',old.profile_id,'to',p_to,'name',v_to,'note',v_note));
 PERFORM _push_send(ARRAY[p_to],'📋 有一个整装项目转给你跟：'||p.contract_no,concat_ws(' · ',p.customer_name,me.name||' 转来',v_note),'/portal/renovation-site.html','rfollow-'||p.id);
 PERFORM _push_send(ARRAY[old.profile_id],'整装项目 '||p.contract_no||' 不用你跟了',CASE WHEN p_to IS NULL THEN '已收回' ELSE '已改由 '||v_to||' 跟' END,'/portal/staff.html','rfollow-'||p.id);
 IF old.profile_id=me.id THEN PERFORM _push_send(ARRAY[p.created_by],'整装项目 '||p.contract_no||' 交回给你跟',concat_ws(' · ',me.name||' 交回',v_note),'/portal/renovation.html#'||p.id,'rfollow-'||p.id); END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
-- 验收会提示门店可以收款，只能由监理做
CREATE OR REPLACE FUNCTION public._reno_follow_no_inspection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.kind='inspection' AND EXISTS(SELECT 1 FROM renovation_site_supervisors WHERE id=NEW.supervisor_id AND duty='follow') THEN RAISE EXCEPTION '验收由施工监理做，跟单员不能代验收'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reno_follow_no_inspection ON public.renovation_site_entries;
CREATE TRIGGER reno_follow_no_inspection BEFORE INSERT ON public.renovation_site_entries FOR EACH ROW EXECUTE FUNCTION public._reno_follow_no_inspection();

REVOKE ALL ON FUNCTION public._reno_follow_people(uuid),public._reno_follow_no_inspection() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.renovation_follow_info(uuid),public.renovation_set_follower(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_follow_info(uuid),public.renovation_set_follower(uuid,uuid,text) TO authenticated;
COMMIT;
