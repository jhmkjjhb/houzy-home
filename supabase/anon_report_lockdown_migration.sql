-- 堵漏洞：没登录的人不能再读营业报表、不能上传或确认图纸、不能改生产进度。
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
COMMIT;
NOTIFY pgrst, 'reload schema';
