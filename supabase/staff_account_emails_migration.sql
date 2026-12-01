-- 用户管理页显示每个员工的登录账号（邮箱）（2026-12-01）
-- 邮箱存在 Supabase 登录系统（auth.users），员工档案里没有。这里只读、只给区域经理及以上：
-- 总经理 / 管理员看全部；区域经理只看本区域门店的人。可重复执行。
BEGIN;

CREATE OR REPLACE FUNCTION public.staff_account_emails()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp AS $$
DECLARE me public.profiles;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id = auth.uid() AND active = true;
 IF me.id IS NULL OR me.role NOT IN ('regional_manager','general_manager','admin','superadmin') THEN RETURN '{}'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(p.id, u.email)
  FROM public.profiles p JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.stores s ON s.id = p.store_id
  WHERE me.role IN ('general_manager','admin','superadmin') OR (me.role = 'regional_manager' AND s.region = me.region)), '{}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.staff_account_emails() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_account_emails() TO authenticated;

COMMIT;
