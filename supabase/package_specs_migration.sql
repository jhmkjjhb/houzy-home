-- 套餐规格存档：官网只写名称、用料和品牌，尺寸和数量放在这里，员工登录后台「套餐规格」才看得到。
-- 表不直接开放，只能走 package_spec_list()；没登录、客户、供应商和停用的账号都拿不到。可重复执行，不改动任何现有表。
-- 规格资料不写在这里：仓库是公开的。资料另外给负责人在数据库里跑。
BEGIN;
CREATE TABLE IF NOT EXISTS public.package_specs(
 id text PRIMARY KEY CHECK(id ~ '^[a-z0-9-]{3,40}$'),
 home text NOT NULL CHECK(home IN ('condo','terrace','villa')),
 package text NOT NULL CHECK(package IN ('s','h','f')),   -- s = Ready Home，h = Comfort Home，f = Dream Home
 sort integer NOT NULL,
 grp text NOT NULL, item text NOT NULL,
 material text NOT NULL DEFAULT '', size text NOT NULL DEFAULT '', qty text NOT NULL DEFAULT '', brand text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.package_specs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.package_specs FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.package_spec_list()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND active=true AND role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin'))
  THEN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(s)-'created_at' ORDER BY s.home,s.package,s.sort) FROM package_specs s),'[]'::jsonb))
  ELSE jsonb_build_object('error','login') END;
$$;
REVOKE ALL ON FUNCTION public.package_spec_list() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.package_spec_list() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
