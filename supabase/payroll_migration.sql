-- 工资模块（2026-12-05，用户确认「做」）
-- 1. payroll_staff：每个员工的工资资料（底薪、固定津贴、类别、身份证 / EPF / SOCSO / 税号、银行户口）—— 只有财务 / 管理层能看能改
-- 2. payroll_runs：每月一张工资表（草稿 → 已发；已发后锁住，要改先「重新打开」）
-- 3. payroll_lines：工资表里每人一行（提成、加班、奖金、扣款、EPF / SOCSO / EIS、PCB）；应发、实发由数据库自动算
-- 4. my_payslips()：员工自己看已发月份的工资单
-- 5. payroll_sales_reference(month)：每人当月签单金额，算提成时参考
-- 用户决定（2026-12-05）：工资「已发」不自动记进门店开销，门店开销照旧靠银行流水归类，避免记两次。
-- 依赖 _is_finance()（renovation_expenses 相关脚本里已建）。可重复执行。
BEGIN;

CREATE TABLE IF NOT EXISTS public.payroll_staff (
 profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 base_salary numeric(12,2) NOT NULL DEFAULT 0 CHECK (base_salary >= 0 AND base_salary <= 1000000),
 allowance numeric(12,2) NOT NULL DEFAULT 0 CHECK (allowance >= 0 AND allowance <= 1000000),
 category text NOT NULL DEFAULT 'local' CHECK (category IN ('local', 'local60', 'foreign')),
 epf_ee_rate numeric(5,2) CHECK (epf_ee_rate IS NULL OR (epf_ee_rate >= 0 AND epf_ee_rate <= 30)),
 epf_er_rate numeric(5,2) CHECK (epf_er_rate IS NULL OR (epf_er_rate >= 0 AND epf_er_rate <= 30)),
 ic_no text NOT NULL DEFAULT '' CHECK (length(ic_no) <= 40),
 epf_no text NOT NULL DEFAULT '' CHECK (length(epf_no) <= 40),
 socso_no text NOT NULL DEFAULT '' CHECK (length(socso_no) <= 40),
 tax_no text NOT NULL DEFAULT '' CHECK (length(tax_no) <= 40),
 bank_name text NOT NULL DEFAULT '' CHECK (length(bank_name) <= 80),
 bank_account text NOT NULL DEFAULT '' CHECK (length(bank_account) <= 40),
 on_payroll boolean NOT NULL DEFAULT true,
 note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 month text NOT NULL UNIQUE CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'paid')),
 paid_on date, paid_by uuid REFERENCES public.profiles(id),
 created_by uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 run_id uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
 profile_id uuid NOT NULL REFERENCES public.profiles(id),
 staff_name text NOT NULL DEFAULT '' CHECK (length(staff_name) <= 80),
 store_id uuid REFERENCES public.stores(id),
 category text NOT NULL DEFAULT 'local' CHECK (category IN ('local', 'local60', 'foreign')),
 base numeric(12,2) NOT NULL DEFAULT 0 CHECK (base >= 0),
 allowance numeric(12,2) NOT NULL DEFAULT 0 CHECK (allowance >= 0),
 commission numeric(12,2) NOT NULL DEFAULT 0 CHECK (commission >= 0),
 ot numeric(12,2) NOT NULL DEFAULT 0 CHECK (ot >= 0),
 bonus numeric(12,2) NOT NULL DEFAULT 0 CHECK (bonus >= 0),
 other_add numeric(12,2) NOT NULL DEFAULT 0 CHECK (other_add >= 0),
 deduction numeric(12,2) NOT NULL DEFAULT 0 CHECK (deduction >= 0),
 deduction_note text NOT NULL DEFAULT '' CHECK (length(deduction_note) <= 200),
 epf_ee numeric(12,2) NOT NULL DEFAULT 0 CHECK (epf_ee >= 0),
 epf_er numeric(12,2) NOT NULL DEFAULT 0 CHECK (epf_er >= 0),
 socso_ee numeric(12,2) NOT NULL DEFAULT 0 CHECK (socso_ee >= 0),
 socso_er numeric(12,2) NOT NULL DEFAULT 0 CHECK (socso_er >= 0),
 eis_ee numeric(12,2) NOT NULL DEFAULT 0 CHECK (eis_ee >= 0),
 eis_er numeric(12,2) NOT NULL DEFAULT 0 CHECK (eis_er >= 0),
 pcb numeric(12,2) NOT NULL DEFAULT 0 CHECK (pcb >= 0),
 note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
 gross numeric(12,2) GENERATED ALWAYS AS (base + allowance + commission + ot + bonus + other_add) STORED,
 net numeric(12,2) GENERATED ALWAYS AS (base + allowance + commission + ot + bonus + other_add - deduction - epf_ee - socso_ee - eis_ee - pcb) STORED,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (run_id, profile_id)
);

-- 只有财务 / 总经理 / 管理员能碰；已发的工资表锁住
ALTER TABLE public.payroll_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_staff, public.payroll_runs, public.payroll_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payroll_staff TO authenticated;
GRANT SELECT, INSERT ON public.payroll_runs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payroll_lines TO authenticated;

DROP POLICY IF EXISTS payroll_staff_finance ON public.payroll_staff;
CREATE POLICY payroll_staff_finance ON public.payroll_staff FOR ALL TO authenticated USING (public._is_finance()) WITH CHECK (public._is_finance());
DROP POLICY IF EXISTS payroll_runs_read ON public.payroll_runs;
CREATE POLICY payroll_runs_read ON public.payroll_runs FOR SELECT TO authenticated USING (public._is_finance());
DROP POLICY IF EXISTS payroll_runs_create ON public.payroll_runs;
CREATE POLICY payroll_runs_create ON public.payroll_runs FOR INSERT TO authenticated WITH CHECK (public._is_finance() AND status = 'draft');
DROP POLICY IF EXISTS payroll_lines_read ON public.payroll_lines;
CREATE POLICY payroll_lines_read ON public.payroll_lines FOR SELECT TO authenticated USING (public._is_finance());
DROP POLICY IF EXISTS payroll_lines_write ON public.payroll_lines;
CREATE POLICY payroll_lines_write ON public.payroll_lines FOR INSERT TO authenticated
 WITH CHECK (public._is_finance() AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'));
DROP POLICY IF EXISTS payroll_lines_update ON public.payroll_lines;
CREATE POLICY payroll_lines_update ON public.payroll_lines FOR UPDATE TO authenticated
 USING (public._is_finance() AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'))
 WITH CHECK (public._is_finance() AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'));
DROP POLICY IF EXISTS payroll_lines_delete ON public.payroll_lines;
CREATE POLICY payroll_lines_delete ON public.payroll_lines FOR DELETE TO authenticated
 USING (public._is_finance() AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'));

CREATE OR REPLACE FUNCTION public._payroll_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS payroll_staff_touch ON public.payroll_staff;
CREATE TRIGGER payroll_staff_touch BEFORE UPDATE ON public.payroll_staff FOR EACH ROW EXECUTE FUNCTION public._payroll_touch();
DROP TRIGGER IF EXISTS payroll_lines_touch ON public.payroll_lines;
CREATE TRIGGER payroll_lines_touch BEFORE UPDATE ON public.payroll_lines FOR EACH ROW EXECUTE FUNCTION public._payroll_touch();

-- 员工名单（带工资资料）：在职的公司内部员工，财务用
CREATE OR REPLACE FUNCTION public.payroll_staff_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务和管理层能看工资' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('profile_id', p.id, 'name', p.name, 'role', p.role, 'store_id', p.store_id, 'store_name', coalesce(s.name, ''),
   'pay', CASE WHEN ps.profile_id IS NULL THEN NULL ELSE to_jsonb(ps) END) ORDER BY s.name NULLS LAST, p.name)
  FROM profiles p LEFT JOIN stores s ON s.id = p.store_id LEFT JOIN payroll_staff ps ON ps.profile_id = p.id
  WHERE coalesce(p.active, true) AND p.role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin','supervisor','finance','warehouse')), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.payroll_staff_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_staff_list() TO authenticated;

-- 标记已发 / 重新打开
CREATE OR REPLACE FUNCTION public.payroll_set_paid(p_run uuid, p_paid boolean, p_paid_on date DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务和管理层能发工资' USING ERRCODE = '42501'; END IF;
 IF p_paid AND NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表是空的'; END IF;
 IF p_paid AND EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run AND net < 0) THEN RAISE EXCEPTION '有人实发是负数，请先核对扣款'; END IF;
 UPDATE payroll_runs SET status = CASE WHEN p_paid THEN 'paid' ELSE 'draft' END,
  paid_on = CASE WHEN p_paid THEN coalesce(p_paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) END,
  paid_by = CASE WHEN p_paid THEN auth.uid() END
 WHERE id = p_run;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这个月的工资表'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.payroll_set_paid(uuid, boolean, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_set_paid(uuid, boolean, date) TO authenticated;

-- 员工看自己的工资单（只有已发的月份）
CREATE OR REPLACE FUNCTION public.my_payslips()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(l) - 'run_id' || jsonb_build_object('month', r.month, 'paid_on', r.paid_on, 'store_name', coalesce(s.name, ''),
   'ic_no', coalesce(ps.ic_no, ''), 'epf_no', coalesce(ps.epf_no, ''), 'socso_no', coalesce(ps.socso_no, ''), 'tax_no', coalesce(ps.tax_no, ''),
   'bank_name', coalesce(ps.bank_name, ''), 'bank_account', coalesce(ps.bank_account, '')) ORDER BY r.month DESC), '[]'::jsonb)
 FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id AND r.status = 'paid'
 LEFT JOIN stores s ON s.id = l.store_id LEFT JOIN payroll_staff ps ON ps.profile_id = l.profile_id
 WHERE l.profile_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_payslips() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_payslips() TO authenticated;

-- 算提成参考：每人当月签的订单（草稿、已取消不算），按币种合计
CREATE OR REPLACE FUNCTION public.payroll_sales_reference(p_month text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d0 date;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务和管理层能看' USING ERRCODE = '42501'; END IF;
 IF p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION '月份格式不对'; END IF;
 d0 := (p_month || '-01')::date;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('profile_id', staff_id, 'currency', cur, 'orders', n, 'amount', amt))
  FROM (SELECT o.staff_id, coalesce(o.currency, 'MYR') cur, count(*) n, sum(o.amount) amt FROM orders o
   WHERE o.staff_id IS NOT NULL AND o.status NOT IN ('draft', 'cancelled')
     AND (o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date >= d0 AND (o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date < (d0 + interval '1 month')::date
   GROUP BY 1, 2) q), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.payroll_sales_reference(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_sales_reference(text) TO authenticated;
COMMIT;
