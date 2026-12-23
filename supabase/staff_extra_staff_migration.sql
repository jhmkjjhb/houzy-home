-- staff_extra_staff_migration.sql
-- 2026-12-17 兼任「店员」：施工监理、公司财务等主职位之外，可再勾「店员」，
--  拿到店员（L1）同样的权限：报价器（存云端报价、上传图片、发客户看链接）、开单、看自己的订单和客户。
--  只加不减：主职位原有权限不变；没勾的人完全不受影响。
-- 依赖：staff_extra_roles_migration.sql。可重复运行。运行：Supabase SQL Editor → 粘贴全部 → Run

-- 1) 兼任可选「店员」
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_extra_roles_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_extra_roles_check
  CHECK (extra_roles <@ ARRAY['staff','finance','supervisor','installments']::text[]);

-- 2) 权限级别：兼任店员至少算 L1
CREATE OR REPLACE FUNCTION public.auth_user_level()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT GREATEST(
    CASE role
      WHEN 'staff'            THEN 1
      WHEN 'store_manager'    THEN 2
      WHEN 'regional_manager' THEN 3
      WHEN 'general_manager'  THEN 4
      WHEN 'superadmin'       THEN 5
      WHEN 'admin'            THEN 4
      ELSE 0
    END,
    CASE WHEN 'staff' = ANY(extra_roles) THEN 1 ELSE 0 END)
  FROM profiles WHERE id = auth.uid()
$$;

-- 3) 直接写「role = 'staff'」的权限函数：在原条件上加「或兼任店员」
--    读线上当前版本逐个改写，改不到会报错（不会悄悄漏掉）；已改过的跳过。
DO $mig$
DECLARE
  f regprocedure; src text; def text; n int := 0;
  fns text[] := ARRAY[
    'public._order_row_visible(uuid,uuid,uuid,uuid,text)',
    'public._reno_access(uuid,uuid,boolean)'
  ];
  x text;
BEGIN
  FOREACH x IN ARRAY fns LOOP
    f := x::regprocedure;
    SELECT prosrc INTO src FROM pg_proc WHERE oid = f;
    IF src LIKE '%''staff''=ANY(%' THEN RAISE NOTICE '已改过，跳过 %', x; CONTINUE; END IF;
    def := pg_get_functiondef(f);
    def := regexp_replace(def, '(\w+)\.role\s*=\s*''staff''', '(\1.role=''staff'' OR ''staff''=ANY(\1.extra_roles))', 'g');
    IF def NOT LIKE '%''staff''=ANY(%' THEN RAISE EXCEPTION '没找到店员条件：%', x; END IF;
    EXECUTE def; n := n + 1; RAISE NOTICE '已改 %', x;
  END LOOP;
  RAISE NOTICE '共改 % 个函数', n;
END $mig$;

-- 检查（应看到 2 行 true）：
SELECT p.proname, p.prosrc LIKE '%''staff''=ANY(%' AS has_extra_staff
FROM pg_proc p WHERE p.oid IN ('public._order_row_visible(uuid,uuid,uuid,uuid,text)'::regprocedure, 'public._reno_access(uuid,uuid,boolean)'::regprocedure);
