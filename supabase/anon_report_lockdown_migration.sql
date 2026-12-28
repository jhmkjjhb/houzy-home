-- 一、堵漏洞：没登录的人不能再读营业报表、不能上传或确认图纸、不能改生产进度。
-- 只收回「没登录」的使用权；员工、客户、工厂登录后照旧。不改任何资料，可以重复执行。
BEGIN;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'get_dashboard_kpis','get_sst_summary','get_staff_performance',
      'staff_override_mark_ready','staff_override_ship_items','drawing_upload','drawing_confirm')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;
-- 二、整装跟单员不能看付款合同、不能记支出（之前只在页面藏了按钮，资料库没有拦）
CREATE OR REPLACE FUNCTION public._expense_project_ok(p_project uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT EXISTS(SELECT 1 FROM renovation_projects p WHERE p.id=p_project AND p.state IN ('confirmed','executing','accepted')
  AND (public._reno_access(p.store_id,p.created_by) OR public._is_finance()
   OR EXISTS(SELECT 1 FROM renovation_site_supervisors s WHERE s.project_id=p.id AND s.profile_id=auth.uid() AND s.active AND s.kind='internal' AND s.duty<>'follow')));
$function$;
COMMIT;
NOTIFY pgrst, 'reload schema';
