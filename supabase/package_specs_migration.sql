-- 套餐规格存档：官网只写名称、用料和品牌，尺寸和数量放在这里，员工登录后台「套餐规格」才看得到。
-- 表不直接开放，只能走 package_spec_list()；没登录、客户、供应商和停用的账号都拿不到。可重复执行，不改动任何现有表。
-- package_prices 是各套餐的起价，「整装订单 → 按套餐开单」读这里。
-- 规格资料和价钱不写在这里：仓库是公开的。资料另外给负责人在数据库里跑。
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

CREATE TABLE IF NOT EXISTS public.package_prices(
 home text NOT NULL CHECK(home IN ('condo','terrace','villa')),
 package text NOT NULL CHECK(package IN ('s','h','f')),
 price numeric(12,2) NOT NULL CHECK(price>0),            -- 起价 RM，「按套餐开单」用
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(home,package)
);
ALTER TABLE public.package_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.package_prices FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.package_spec_list()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM profiles p WHERE p.id=auth.uid() AND p.active=true AND (p.role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin') OR coalesce(to_jsonb(p)->'extra_roles','[]'::jsonb) ? 'staff'))
  THEN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(s)-'created_at' ORDER BY s.home,s.package,s.sort) FROM package_specs s),'[]'::jsonb),
   'prices',coalesce((SELECT jsonb_object_agg(x.home||'-'||x.package,x.price) FROM package_prices x),'{}'::jsonb))
  ELSE jsonb_build_object('error','login') END;
$$;
REVOKE ALL ON FUNCTION public.package_spec_list() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.package_spec_list() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
