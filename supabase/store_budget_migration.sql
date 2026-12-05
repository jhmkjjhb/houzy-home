-- 门店成本预算 + 盈利预测（2026-12-05，用户确认「做」）
-- 1. store_budgets：每家门店每月每项开销的预算（房租、水电网络、员工工资、社保、广告、其他）—— 只有财务 / 总经理 / 管理员能看能改
-- 2. 门店开销小类加「广告」，这样广告的实际花费能和预算对比（按收款人 / 备注里的 Google、Facebook、广告等关键词先猜，财务可改）
-- 实际数：用已有的 finance_overhead_breakdown()（门店开销按小类）和 renovation_finance_overview()（收款、项目 / 订单成本），这里不另算。
-- 依赖 expense_overhead_type_migration.sql、_is_finance()。可重复执行。
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_budgets (
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 month text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 item text NOT NULL CHECK (item IN ('rent', 'utility', 'salary', 'statutory', 'ads', 'other')),
 amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0 AND amount <= 100000000),
 currency text NOT NULL DEFAULT 'MYR' CHECK (currency ~ '^[A-Z]{3}$'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
 PRIMARY KEY (store_id, month, item)
);
ALTER TABLE public.store_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_budgets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_budgets TO authenticated;
DROP POLICY IF EXISTS store_budgets_finance ON public.store_budgets;
CREATE POLICY store_budgets_finance ON public.store_budgets FOR ALL TO authenticated USING (public._is_finance()) WITH CHECK (public._is_finance());
CREATE OR REPLACE FUNCTION public._store_budgets_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN NEW.updated_at := now(); NEW.updated_by := auth.uid(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS store_budgets_touch ON public.store_budgets;
CREATE TRIGGER store_budgets_touch BEFORE INSERT OR UPDATE ON public.store_budgets FOR EACH ROW EXECUTE FUNCTION public._store_budgets_touch();

-- 门店开销小类加「广告」
ALTER TABLE public.renovation_expenses DROP CONSTRAINT IF EXISTS reno_expenses_overhead_type;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_overhead_type
 CHECK (overhead_type IS NULL OR (overhead_type IN ('salary', 'statutory', 'rent', 'utility', 'ads', 'other') AND category = 'overhead'));

CREATE OR REPLACE FUNCTION public.expense_set_overhead_type(p_id uuid, p_type text, p_staff text DEFAULT '', p_month text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses;
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔支出'; END IF;
 IF e.category <> 'overhead' THEN RAISE EXCEPTION '只有门店 / 公司日常开销才分小类'; END IF;
 IF NOT (public._is_finance() OR public._expense_manager(e.store_id) OR (e.created_by = auth.uid() AND e.status = 'pending')) THEN
  RAISE EXCEPTION '没有权限改这笔支出的小类' USING ERRCODE = '42501'; END IF;
 IF p_type IS NOT NULL AND p_type NOT IN ('salary', 'statutory', 'rent', 'utility', 'ads', 'other') THEN RAISE EXCEPTION '小类不对'; END IF;
 IF p_type = 'salary' AND btrim(coalesce(p_staff, '')) = '' THEN RAISE EXCEPTION '员工工资要写是哪个员工'; END IF;
 UPDATE renovation_expenses SET overhead_type = p_type,
  salary_staff = CASE WHEN p_type IN ('salary', 'statutory') THEN left(btrim(coalesce(p_staff, '')), 80) ELSE '' END,
  salary_month = CASE WHEN p_type IN ('salary', 'statutory') THEN coalesce(nullif(btrim(p_month), ''), '') ELSE '' END
 WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_set_overhead_type(uuid, text, text, text) TO authenticated;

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
   WHEN (NEW.payee || ' ' || NEW.note) ~* '(广告|推广|投放|google ?ads|google|facebook|meta|instagram|tiktok|小红书|xiaohongshu)' THEN 'ads'
   ELSE NULL END;
 END IF;
 RETURN NEW;
END $$;

-- 已有的、还没分小类的门店开销里，看得出是广告的先标上
UPDATE public.renovation_expenses SET overhead_type = 'ads'
 WHERE category = 'overhead' AND overhead_type IS NULL
   AND (payee || ' ' || note) ~* '(广告|推广|投放|google ?ads|google|facebook|meta|instagram|tiktok|小红书|xiaohongshu)';
COMMIT;
