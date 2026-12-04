-- 隐藏 002 Singapore（2026-12-04，用户要求）：停用这家店；财务页 / 公司总账的门店选择框只列在营业的门店和国内公司。
-- 已有记录不删，「全部门店」的合计照样算进去。门店列表多带 active、is_entity。可重复执行。
BEGIN;
UPDATE public.stores SET active = false WHERE code = '002' AND NOT is_entity;
CREATE OR REPLACE FUNCTION public.renovation_expense_targets()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object(
  'role',(SELECT role FROM profiles WHERE id=auth.uid()),
  'finance',public._is_finance(),
  -- 我负责的工地 + 最近 10 张我请过款的单
  'projects',coalesce((SELECT jsonb_agg(t ORDER BY ord) FROM (
    SELECT public._expense_target_json('project',s.project_id) t,0 ord FROM renovation_site_supervisors s
     WHERE s.profile_id=auth.uid() AND s.active AND s.kind='internal' AND public._expense_project_ok(s.project_id)
    UNION ALL
    SELECT public._expense_target_json(k,id),1 FROM (
     SELECT CASE WHEN project_id IS NOT NULL THEN 'project' ELSE 'order' END k,coalesce(project_id,order_id) id,max(created_at) last
     FROM renovation_expenses WHERE created_by=auth.uid() AND coalesce(project_id,order_id) IS NOT NULL GROUP BY 1,2 ORDER BY 3 DESC LIMIT 10) r
     WHERE (k='project' AND public._expense_project_ok(id) AND NOT EXISTS(SELECT 1 FROM renovation_site_supervisors s WHERE s.project_id=r.id AND s.profile_id=auth.uid() AND s.active AND s.kind='internal'))
      OR (k='order' AND public._expense_order_ok(id))) q),'[]'::jsonb),
  'stores',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name) FROM stores s WHERE (s.active OR s.is_entity) AND (public._is_finance() OR public._expense_manager(s.id))),'[]'::jsonb),
  'all_stores',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'active',s.active,'is_entity',s.is_entity) ORDER BY s.name) FROM stores s),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_targets() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_targets() TO authenticated;
COMMIT;
SELECT name, code, active, is_entity FROM public.stores ORDER BY active DESC, name;
