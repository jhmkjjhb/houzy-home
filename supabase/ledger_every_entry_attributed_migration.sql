-- 每一笔支出都有归处、每一笔进钱都有来由（2026-12-04）
-- 1. 门店资产 / 开办投入：门店装修、展厅样品、空调、车、电脑等用好几年的大额投入，记总额，按月分摊进门店开销（默认 36 个月）
-- 2. 公司总账确认时必须说清楚：
--    · 支出（经营费用）→ 归到整装单 / 订单 / 门店或公司日常开销 / 门店资产
--    · 进钱（营业收入）→ 来自哪张整装单 / 订单，或写明来由（例如银行利息）
--    · 股东投入、个人垫付、归还股东、股东借款 → 写是谁
--    · 换汇、户口转账、公司间往来 → 写对应那一笔的关联编号或对方
--    以前已经确认的不受影响，但会出现在「还没归的」里，方便补。
-- 只有财务能操作。依赖 company_ledger_migration.sql、ledger_to_expense_migration.sql、expense_from_bank_migration.sql。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.finance_assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
 currency text NOT NULL DEFAULT 'MYR' CHECK (currency ~ '^[A-Z]{3}$'),
 amount numeric(14,2) NOT NULL CHECK (amount > 0),
 orig_currency text, orig_amount numeric(14,2), fx_rate numeric(14,6),
 start_month date NOT NULL,
 months integer NOT NULL CHECK (months BETWEEN 1 AND 120),
 source text NOT NULL CHECK (source IN ('ledger', 'bank', 'manual')),
 ledger_id uuid UNIQUE REFERENCES public.company_ledger_entries(id),
 bank_key text UNIQUE,
 note text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'void')),
 created_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.finance_assets TO authenticated;
DROP POLICY IF EXISTS finance_assets_read ON public.finance_assets;
CREATE POLICY finance_assets_read ON public.finance_assets FOR SELECT TO authenticated USING (public._is_finance() OR public._expense_manager(store_id));

ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS asset_id uuid REFERENCES public.finance_assets(id);
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS income_project_id uuid REFERENCES public.renovation_projects(id);
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS income_order_id uuid REFERENCES public.orders(id);
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS income_note text NOT NULL DEFAULT '';

-- 记一笔门店资产。p_data: {ledger_id | (bank_key, amount, paid_on, description), store_id, name, months, start_month, fx_rate（总账人民币时）, note}
CREATE OR REPLACE FUNCTION public.finance_asset_create(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g company_ledger_entries%ROWTYPE; a finance_assets%ROWTYPE; v_store uuid := nullif(p_data->>'store_id', '')::uuid; v_cur text; v_amt numeric; v_rate numeric := nullif(p_data->>'fx_rate', '')::numeric;
 v_months int := coalesce(nullif(p_data->>'months', '')::int, 36); v_start date; v_name text := left(btrim(coalesce(p_data->>'name', '')), 200); v_src text; v_key text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能记门店资产' USING ERRCODE = '42501'; END IF;
 SELECT CASE WHEN is_entity THEN 'CNY' ELSE 'MYR' END INTO v_cur FROM stores WHERE id = v_store;
 IF v_cur IS NULL THEN RAISE EXCEPTION '请选门店 / 公司'; END IF;
 IF v_months < 1 OR v_months > 120 THEN RAISE EXCEPTION '分摊月数要在 1 到 120 之间'; END IF;
 IF coalesce(p_data->>'ledger_id', '') <> '' THEN
  SELECT * INTO g FROM company_ledger_entries WHERE id = (p_data->>'ledger_id')::uuid FOR UPDATE;
  IF g.id IS NULL OR g.direction <> 'out' OR g.status = 'void' THEN RAISE EXCEPTION '只有支出能记成门店资产'; END IF;
  IF g.expense_id IS NOT NULL OR g.asset_id IS NOT NULL THEN RAISE EXCEPTION '这笔已经归过了'; END IF;
  IF g.currency = v_cur THEN v_amt := g.amount; v_rate := NULL;
  ELSE IF v_rate IS NULL OR v_rate <= 0 THEN RAISE EXCEPTION '请填汇率'; END IF; v_amt := round(g.amount * v_rate, 2); END IF;
  v_src := 'ledger'; v_start := date_trunc('month', coalesce(nullif(p_data->>'start_month', '')::date, g.entry_date))::date;
  IF v_name = '' THEN v_name := left(coalesce(nullif(g.description, ''), '门店资产'), 200); END IF;
 ELSE
  v_key := nullif(btrim(coalesce(p_data->>'bank_key', '')), '');
  IF v_key IS NULL THEN RAISE EXCEPTION '缺少来源'; END IF;
  IF EXISTS (SELECT 1 FROM renovation_expenses WHERE bank_key = v_key AND status IN ('pending', 'approved', 'paid')) OR EXISTS (SELECT 1 FROM finance_assets WHERE bank_key = v_key AND status = 'active') THEN RAISE EXCEPTION '这笔流水已经归过了'; END IF;
  IF v_cur <> 'MYR' THEN RAISE EXCEPTION '马币户口的流水只能记到马来西亚 / 新加坡门店'; END IF;
  v_amt := round(nullif(p_data->>'amount', '')::numeric, 2); IF v_amt IS NULL OR v_amt <= 0 THEN RAISE EXCEPTION '金额不对'; END IF;
  v_src := 'bank'; v_start := date_trunc('month', coalesce(nullif(p_data->>'start_month', '')::date, nullif(p_data->>'paid_on', '')::date, current_date))::date;
  IF v_name = '' THEN v_name := left(coalesce(nullif(p_data->>'description', ''), '门店资产'), 200); END IF;
 END IF;
 INSERT INTO finance_assets(store_id, name, currency, amount, orig_currency, orig_amount, fx_rate, start_month, months, source, ledger_id, bank_key, note, created_by)
 VALUES (v_store, v_name, v_cur, v_amt, CASE WHEN v_rate IS NOT NULL THEN g.currency END, CASE WHEN v_rate IS NOT NULL THEN g.amount END, v_rate, v_start, v_months, v_src, g.id, v_key,
  left(concat_ws(' · ', nullif(btrim(coalesce(p_data->>'note', '')), ''), CASE WHEN v_src = 'bank' THEN '银行流水：' || coalesce(p_data->>'description', '') END), 500), auth.uid())
 RETURNING * INTO a;
 IF g.id IS NOT NULL THEN UPDATE company_ledger_entries SET asset_id = a.id, expense_where = (SELECT name FROM stores WHERE id = v_store) || ' · 门店资产（分 ' || v_months || ' 个月）' WHERE id = g.id; END IF;
 RETURN jsonb_build_object('id', a.id, 'where', (SELECT name FROM stores WHERE id = v_store) || ' · 门店资产（分 ' || v_months || ' 个月）', 'amount', a.amount, 'currency', a.currency, 'monthly', round(a.amount / a.months, 2));
END $$;
REVOKE ALL ON FUNCTION public.finance_asset_create(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_asset_create(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.finance_assets_list()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'store_id', a.store_id, 'store_name', s.name, 'name', a.name, 'currency', a.currency, 'amount', a.amount,
   'orig_currency', a.orig_currency, 'orig_amount', a.orig_amount, 'start_month', a.start_month, 'months', a.months, 'source', a.source) ORDER BY a.start_month DESC), '[]'::jsonb)
 FROM finance_assets a JOIN stores s ON s.id = a.store_id
 WHERE a.status = 'active' AND (public._is_finance() OR public._expense_manager(a.store_id));
$$;
REVOKE ALL ON FUNCTION public.finance_assets_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_assets_list() TO authenticated;

-- 进钱的来由：哪张整装单 / 订单，或写明（例如银行利息）
CREATE OR REPLACE FUNCTION public.company_ledger_set_source(p_entry uuid, p_data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_p uuid := nullif(p_data->>'project_id', '')::uuid; v_o uuid := nullif(p_data->>'order_id', '')::uuid; v_note text := left(btrim(coalesce(p_data->>'note', '')), 300);
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 IF v_p IS NULL AND v_o IS NULL AND v_note = '' THEN RAISE EXCEPTION '请选这笔钱来自哪张单，或写明来由'; END IF;
 IF v_p IS NOT NULL AND NOT EXISTS (SELECT 1 FROM renovation_projects WHERE id = v_p) THEN RAISE EXCEPTION '找不到这张整装单'; END IF;
 IF v_o IS NOT NULL AND NOT EXISTS (SELECT 1 FROM orders WHERE id = v_o) THEN RAISE EXCEPTION '找不到这张订单'; END IF;
 UPDATE company_ledger_entries SET income_project_id = v_p, income_order_id = v_o, income_note = v_note,
  project_ref = coalesce((SELECT contract_no FROM renovation_projects WHERE id = v_p), (SELECT order_no FROM orders WHERE id = v_o), project_ref)
  WHERE id = p_entry AND direction = 'in';
 IF NOT FOUND THEN RAISE EXCEPTION '只有进账能写来由'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_set_source(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_set_source(uuid, jsonb) TO authenticated;

-- 确认时检查：每一笔都要说清楚
CREATE OR REPLACE FUNCTION public._company_ledger_require_reason() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.status <> 'confirmed' OR OLD.status = 'confirmed' THEN RETURN NEW; END IF;
 IF NEW.direction = 'out' AND NEW.entry_kind = 'operating_expense' AND NEW.expense_id IS NULL AND NEW.asset_id IS NULL THEN
  RAISE EXCEPTION '这笔支出还没归处：请归到整装单 / 订单 / 门店或公司日常开销 / 门店资产';
 END IF;
 IF NEW.direction = 'in' AND NEW.entry_kind = 'income' AND NEW.income_project_id IS NULL AND NEW.income_order_id IS NULL AND btrim(NEW.income_note) = '' THEN
  RAISE EXCEPTION '这笔进账还没来由：请选来自哪张单，或写明（例如银行利息）';
 END IF;
 IF NEW.entry_kind IN ('capital', 'owner_advance', 'owner_repayment', 'shareholder_loan') AND btrim(NEW.counterparty) = '' THEN
  RAISE EXCEPTION '请在「对方」写是谁（谁投的 / 谁垫的 / 还给谁）';
 END IF;
 IF NEW.entry_kind IN ('fx_exchange', 'transfer', 'intercompany') AND btrim(NEW.pair_key) = '' AND btrim(NEW.counterparty) = '' THEN
  RAISE EXCEPTION '换汇 / 转账 / 公司间往来：请填「关联编号」（两边填同一个）或写「对方」';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS company_ledger_require_reason ON public.company_ledger_entries;
CREATE TRIGGER company_ledger_require_reason BEFORE UPDATE ON public.company_ledger_entries FOR EACH ROW EXECUTE FUNCTION public._company_ledger_require_reason();

-- 上传流水时，记成门店资产的那几笔也算「已归属」
CREATE OR REPLACE FUNCTION public.renovation_expense_bank_keys(p_keys text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
  SELECT jsonb_build_object('key', e.bank_key, 'where',
   CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE s.name || ' · 门店开销' END) x
  FROM renovation_expenses e JOIN stores s ON s.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id
   LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
  WHERE public._is_finance() AND e.bank_key = ANY(p_keys) AND e.status IN ('paid', 'approved', 'pending')
  UNION ALL
  SELECT jsonb_build_object('key', a.bank_key, 'where', s.name || ' · 门店资产（分 ' || a.months || ' 个月）')
  FROM finance_assets a JOIN stores s ON s.id = a.store_id
  WHERE public._is_finance() AND a.bank_key = ANY(p_keys) AND a.status = 'active') q;
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_keys(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_keys(text[]) TO authenticated;
COMMIT;
