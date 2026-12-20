-- 门店开销小类可以自己加（2026-12-20，用户要求；财务和店长都能加）
-- 1. expense_custom_types：自己加的小类名称，全公司共用；表不直接开放，只能走下面三个函数
-- 2. expense_custom_type_list / _add / _remove：列出（公司员工）、新增（财务、店长及以上）、删除（财务或加的人，用过的不能删）
-- 3. 开销上存的就是小类名称；预算和利润里，自己加的小类算进「其他日常开销」
-- 依赖 store_budget_migration.sql（以后如果重跑它，必须再跑一次本文件）。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.expense_custom_types (
 name text PRIMARY KEY CHECK (char_length(name) BETWEEN 1 AND 20 AND name !~ '[<>"''&`\\]'),
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS expense_custom_types_lower ON public.expense_custom_types (lower(name));
ALTER TABLE public.expense_custom_types ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expense_custom_types FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.expense_custom_type_list()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(t.name ORDER BY t.created_at, t.name), '[]'::jsonb) FROM expense_custom_types t
 WHERE EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.active AND p.role NOT IN ('customer', 'supplier', 'logistics', 'warehouse'));
$$;
REVOKE ALL ON FUNCTION public.expense_custom_type_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_custom_type_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.expense_custom_type_add(p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); old text;
BEGIN
 IF NOT (public._is_finance() OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.active
  AND p.role IN ('store_manager', 'regional_manager', 'general_manager', 'admin', 'superadmin'))) THEN
  RAISE EXCEPTION '只有财务和店长可以加小类' USING ERRCODE = '42501'; END IF;
 IF char_length(n) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION '小类名称要 1 到 20 个字'; END IF;
 IF n ~ '[<>"''&`\\]' THEN RAISE EXCEPTION '小类名称不能有 < > & 引号这类符号'; END IF;
 IF lower(n) IN ('salary', 'statutory', 'rent', 'utility', 'ads', 'other', 'fx_cny', '员工工资', '工资', '社保', '房租', '水电网络', '广告推广', '其他', '其他日常开销', '兑换人民币') THEN
  RAISE EXCEPTION '「%」已经有了，直接选就行', n; END IF;
 SELECT name INTO old FROM expense_custom_types WHERE lower(name) = lower(n);
 IF old IS NOT NULL THEN RETURN old; END IF;
 INSERT INTO expense_custom_types(name, created_by) VALUES (n, auth.uid());
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expense_custom_type_add(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_custom_type_add(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.expense_custom_type_remove(p_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t expense_custom_types; used integer;
BEGIN
 SELECT * INTO t FROM expense_custom_types WHERE name = p_name FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT (public._is_finance() OR t.created_by = auth.uid()) THEN RAISE EXCEPTION '只有财务或加这个小类的人可以删' USING ERRCODE = '42501'; END IF;
 SELECT count(*) INTO used FROM renovation_expenses WHERE overhead_type = p_name;
 IF used > 0 THEN RAISE EXCEPTION '「%」已经用在 % 笔开销上，不能删；先把那些改成别的小类', p_name, used; END IF;
 DELETE FROM expense_custom_types WHERE name = p_name;
END $$;
REVOKE ALL ON FUNCTION public.expense_custom_type_remove(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_custom_type_remove(text) TO authenticated;

-- 开销上的小类：固定的几种，或自己加的名称（是否存在由下面的函数检查）
ALTER TABLE public.renovation_expenses DROP CONSTRAINT IF EXISTS reno_expenses_overhead_type;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_overhead_type
 CHECK (overhead_type IS NULL OR (category = 'overhead' AND char_length(overhead_type) BETWEEN 1 AND 20 AND overhead_type !~ '[<>"''&`\\]'));

CREATE OR REPLACE FUNCTION public.expense_set_overhead_type(p_id uuid, p_type text, p_staff text DEFAULT '', p_month text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses;
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔支出'; END IF;
 IF e.category <> 'overhead' THEN RAISE EXCEPTION '只有门店 / 公司日常开销才分小类'; END IF;
 IF NOT (public._is_finance() OR public._expense_manager(e.store_id) OR (e.created_by = auth.uid() AND e.status = 'pending')) THEN
  RAISE EXCEPTION '没有权限改这笔支出的小类' USING ERRCODE = '42501'; END IF;
 IF p_type IS NOT NULL AND p_type NOT IN ('salary', 'statutory', 'rent', 'utility', 'ads', 'other') THEN
  PERFORM 1 FROM expense_custom_types WHERE name = p_type FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION '小类不对'; END IF;
 END IF;
 IF p_type = 'salary' AND btrim(coalesce(p_staff, '')) = '' THEN RAISE EXCEPTION '员工工资要写是哪个员工'; END IF;
 UPDATE renovation_expenses SET overhead_type = p_type,
  salary_staff = CASE WHEN p_type IN ('salary', 'statutory') THEN left(btrim(coalesce(p_staff, '')), 80) ELSE '' END,
  salary_month = CASE WHEN p_type IN ('salary', 'statutory') THEN coalesce(nullif(btrim(p_month), ''), '') ELSE '' END
 WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
SELECT '开通成功：开销小类可以自己加了' AS "结果";
