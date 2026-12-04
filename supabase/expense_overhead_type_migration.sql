-- 门店 / 公司日常开销分小类（2026-12-04，用户确认「做」）
-- 员工工资单独分出来（记哪个员工、哪个月），另有：社保（EPF / SOCSO / EIS）、房租、水电网络、其他日常开销。
-- 工地工人的工钱仍然用「工人」归到整装单，不算这里。
-- 1. renovation_expenses 加三列：overhead_type、salary_staff、salary_month（只对门店开销有意义）
-- 2. expense_set_overhead_type()：设置小类。财务随时可改；提交人在还没付款前可改；能批这家门店的店长也可改
-- 3. finance_overhead_breakdown()：按门店 / 月 / 币种 / 小类汇总（已批准 + 已付），总览「支出构成」用
-- 4. 已有的门店开销里，收款人 / 备注写着工资、salary、gaji、社保、EPF、SOCSO、租金、电费等的，按关键词先标上小类（员工和月份留给财务补）
-- 依赖 renovation_expenses_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS overhead_type text;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS salary_staff text NOT NULL DEFAULT '';
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS salary_month text NOT NULL DEFAULT '';
DO $c$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reno_expenses_overhead_type') THEN
  ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_overhead_type
   CHECK (overhead_type IS NULL OR (overhead_type IN ('salary', 'statutory', 'rent', 'utility', 'other') AND category = 'overhead'));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reno_expenses_salary_fields') THEN
  ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_salary_fields
   CHECK (length(salary_staff) <= 80 AND (salary_month = '' OR salary_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'));
 END IF;
END $c$;

CREATE OR REPLACE FUNCTION public.expense_set_overhead_type(p_id uuid, p_type text, p_staff text DEFAULT '', p_month text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses;
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔支出'; END IF;
 IF e.category <> 'overhead' THEN RAISE EXCEPTION '只有门店 / 公司日常开销才分小类'; END IF;
 IF NOT (public._is_finance() OR public._expense_manager(e.store_id) OR (e.created_by = auth.uid() AND e.status = 'pending')) THEN
  RAISE EXCEPTION '没有权限改这笔支出的小类' USING ERRCODE = '42501'; END IF;
 IF p_type IS NOT NULL AND p_type NOT IN ('salary', 'statutory', 'rent', 'utility', 'other') THEN RAISE EXCEPTION '小类不对'; END IF;
 IF p_type = 'salary' AND btrim(coalesce(p_staff, '')) = '' THEN RAISE EXCEPTION '员工工资要写是哪个员工'; END IF;
 UPDATE renovation_expenses SET overhead_type = p_type,
  salary_staff = CASE WHEN p_type IN ('salary', 'statutory') THEN left(btrim(coalesce(p_staff, '')), 80) ELSE '' END,
  salary_month = CASE WHEN p_type IN ('salary', 'statutory') THEN coalesce(nullif(btrim(p_month), ''), '') ELSE '' END
 WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.finance_overhead_breakdown()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('store_id', store_id, 'month', mon, 'currency', currency, 'type', t, 'amount', amt)), '[]'::jsonb)
 FROM (SELECT store_id, to_char(spent_on, 'YYYY-MM') mon, currency, coalesce(overhead_type, 'other') t, sum(amount) amt
   FROM renovation_expenses
   WHERE category = 'overhead' AND status IN ('approved', 'paid') AND (public._is_finance() OR public._expense_manager(store_id))
   GROUP BY 1, 2, 3, 4) q;
$$;
REVOKE ALL ON FUNCTION public.finance_overhead_breakdown() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_overhead_breakdown() TO authenticated;

-- 触发器：改归属离开门店开销时清掉小类（否则违反约束）；新进门店开销、还没分小类的，按收款人 / 备注关键词先猜一个（自动归类、银行流水归过来的都适用）
CREATE OR REPLACE FUNCTION public._expense_overhead_type_guess()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.category <> 'overhead' THEN NEW.overhead_type := NULL; NEW.salary_staff := ''; NEW.salary_month := ''; RETURN NEW; END IF;
 IF NEW.overhead_type IS NULL THEN
  NEW.overhead_type := CASE
   WHEN (NEW.payee || ' ' || NEW.note) ~* '(社保|公积金|epf|kwsp|socso|perkeso)' THEN 'statutory'
   WHEN (NEW.payee || ' ' || NEW.note) ~* '(工资|薪|salary|gaji|payroll|补贴|奖金|bonus)' THEN 'salary'
   WHEN (NEW.payee || ' ' || NEW.note) ~* '(租金|房租|rent|sewa)' THEN 'rent'
   WHEN (NEW.payee || ' ' || NEW.note) ~* '(水费|电费|水电|网络|宽带|话费|tnb|tenaga|indah|ranhill|saj|unifi|maxis|celcom|digi|time fibre)' THEN 'utility'
   ELSE NULL END;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_overhead_type_guess ON public.renovation_expenses;
CREATE TRIGGER expense_overhead_type_guess BEFORE INSERT OR UPDATE OF category, payee, note ON public.renovation_expenses
 FOR EACH ROW EXECUTE FUNCTION public._expense_overhead_type_guess();

-- 已有的门店开销按关键词先标小类（只标还没分过的）
UPDATE public.renovation_expenses SET overhead_type = CASE
   WHEN (payee || ' ' || note) ~* '(社保|公积金|epf|kwsp|socso|perkeso)' THEN 'statutory'
   WHEN (payee || ' ' || note) ~* '(工资|薪|salary|gaji|payroll|补贴|奖金|bonus)' THEN 'salary'
   WHEN (payee || ' ' || note) ~* '(租金|房租|rent|sewa)' THEN 'rent'
   WHEN (payee || ' ' || note) ~* '(水费|电费|水电|网络|宽带|话费|tnb|tenaga|indah|ranhill|saj|unifi|maxis|celcom|digi|time fibre)' THEN 'utility'
   ELSE NULL END
 WHERE category = 'overhead' AND overhead_type IS NULL;
COMMIT;
-- 跑完看一眼：门店开销按小类各有几笔、多少钱（「未分」的请财务在请款列表里补）
SELECT coalesce(overhead_type, '未分') 小类, currency 币种, count(*) 笔数, sum(amount) 金额
FROM public.renovation_expenses WHERE category = 'overhead' AND status IN ('pending', 'approved', 'paid')
GROUP BY 1, 2 ORDER BY 2, 4 DESC;
