-- 公司总账一笔支出直接归到整装单 / 普通订单 / 门店（2026-12-04）
-- 例如国内用人民币买的 35 号项目瓷砖：在总账点「归到整装单」，选单、子订单、类别，填付款当天汇率，
-- 系统记一笔「已付款」的支出（原币人民币 + 汇率 + 折合马币），算进那张单的成本。总账这一笔会记下归到了哪里，只能归一次。
-- 只有财务能做。依赖 company_ledger_migration.sql、expense_fx_migration.sql、expense_from_bank_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS expense_id uuid REFERENCES public.renovation_expenses(id);
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS expense_where text NOT NULL DEFAULT '';

-- 支出来源加「总账」；总账来的和银行流水来的一样，可以没有单据照片
DO $c$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.renovation_expenses'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) ~ 'source' LOOP
  EXECUTE format('ALTER TABLE public.renovation_expenses DROP CONSTRAINT %I', c.conname);
 END LOOP;
END $c$;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_source CHECK (source IN ('request', 'bank', 'ledger'));
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_docs CHECK (jsonb_typeof(docs) = 'array' AND jsonb_array_length(docs) <= 8 AND (jsonb_array_length(docs) >= 1 OR source IN ('bank', 'ledger')));

-- p_data: {project_id [+ work_order_id] | order_id | store_id, category, payee, fx_rate（总账币种和单子币种不同时必填，付款当天实际汇率）, note}
CREATE OR REPLACE FUNCTION public.company_ledger_to_expense(p_entry uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g company_ledger_entries%ROWTYPE; p renovation_projects%ROWTYPE; w renovation_work_orders%ROWTYPE; o orders%ROWTYPE; e renovation_expenses%ROWTYPE;
 v_store uuid; v_cur text; v_cat text := nullif(p_data->>'category', ''); v_rate numeric := nullif(p_data->>'fx_rate', '')::numeric; v_amt numeric; v_where text;
 v_payee text := left(btrim(coalesce(p_data->>'payee', '')), 120);
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 SELECT * INTO g FROM company_ledger_entries WHERE id = p_entry FOR UPDATE;
 IF g.id IS NULL THEN RAISE EXCEPTION '找不到这笔总账记录'; END IF;
 IF g.direction <> 'out' THEN RAISE EXCEPTION '只有支出能归到订单'; END IF;
 IF g.status = 'void' THEN RAISE EXCEPTION '已作废的不能归'; END IF;
 IF g.expense_id IS NOT NULL AND EXISTS (SELECT 1 FROM renovation_expenses WHERE id = g.expense_id AND status IN ('pending', 'approved', 'paid')) THEN RAISE EXCEPTION '这笔已经归到 %', g.expense_where; END IF;
 IF g.amount <= 0 OR g.entry_date IS NULL THEN RAISE EXCEPTION '请先补齐日期和金额'; END IF;
 IF coalesce(p_data->>'project_id', '') <> '' THEN
  SELECT * INTO p FROM renovation_projects WHERE id = (p_data->>'project_id')::uuid;
  IF p.id IS NULL OR NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '这张整装单还没确认合同，不能记支出'; END IF;
  IF coalesce(p_data->>'work_order_id', '') <> '' THEN
   SELECT * INTO w FROM renovation_work_orders WHERE id = (p_data->>'work_order_id')::uuid AND project_id = p.id AND cancelled_at IS NULL;
   IF w.id IS NULL THEN RAISE EXCEPTION '子订单不存在或已作废'; END IF;
  END IF;
  v_store := p.store_id; v_cur := 'MYR';
  v_where := '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共');
 ELSIF coalesce(p_data->>'order_id', '') <> '' THEN
  SELECT * INTO o FROM orders WHERE id = (p_data->>'order_id')::uuid;
  IF o.id IS NULL OR o.status = 'cancelled' THEN RAISE EXCEPTION '订单不存在或已取消'; END IF;
  v_store := o.store_id; v_cur := upper(coalesce(nullif(to_jsonb(o)->>'currency', ''), 'MYR'));
  v_where := '订单 ' || o.order_no;
 ELSIF coalesce(p_data->>'store_id', '') <> '' THEN
  v_store := (p_data->>'store_id')::uuid;
  SELECT CASE WHEN is_entity THEN 'CNY' ELSE 'MYR' END, name || ' · 门店开销' INTO v_cur, v_where FROM stores WHERE id = v_store;
  IF v_cur IS NULL THEN RAISE EXCEPTION '门店不存在'; END IF;
  v_cat := 'overhead';
 ELSE RAISE EXCEPTION '请选这笔钱用在哪里';
 END IF;
 IF v_store IS NOT NULL AND coalesce(p_data->>'store_id', '') = '' THEN
  IF v_cat IS NULL OR v_cat = 'overhead' THEN RAISE EXCEPTION '请选费用类别'; END IF;
 END IF;
 IF v_cat NOT IN ('material', 'labour', 'subcontract', 'transport', 'misc', 'commission', 'overhead') THEN RAISE EXCEPTION '费用类别不对'; END IF;
 IF g.currency = v_cur THEN v_amt := g.amount; v_rate := NULL;
 ELSE
  IF v_rate IS NULL OR v_rate <= 0 OR v_rate > 1000 THEN RAISE EXCEPTION '请填汇率：1 % 等于多少 %', g.currency, v_cur; END IF;
  v_amt := round(g.amount * v_rate, 2);
 END IF;
 IF v_payee = '' THEN v_payee := coalesce(nullif(g.counterparty, ''), nullif(left(g.description, 120), ''), '公司总账'); END IF;
 INSERT INTO renovation_expenses(source, bank_key, order_id, currency, store_id, project_id, work_order_id, category, payee, payee_bank, amount, sst, doc_type, doc_no, docs,
  spent_on, note, status, created_by, approved_by, approved_at, paid_by, paid_at, paid_on, paid_ref,
  orig_currency, orig_amount, fx_rate, fx_est_rate, fx_final, bank_status, bank_note, bank_checked_at, bank_checked_by)
 VALUES('ledger', 'ledger:' || g.id, o.id, v_cur, v_store, p.id, w.id, v_cat, v_payee, '', v_amt, 0, 'voucher', left(coalesce(g.voucher_ref, ''), 80), '[]'::jsonb,
  g.entry_date, left(concat_ws(' · ', nullif(btrim(coalesce(p_data->>'note', '')), ''), '公司总账：' || coalesce(g.description, '')), 500), 'paid',
  auth.uid(), auth.uid(), now(), auth.uid(), now(), g.entry_date, left('总账 ' || coalesce(g.account_name, '') || ' ' || coalesce(g.voucher_ref, ''), 120),
  CASE WHEN v_rate IS NOT NULL THEN g.currency END, CASE WHEN v_rate IS NOT NULL THEN g.amount END, v_rate, v_rate, v_rate IS NOT NULL,
  'ok', '公司总账记录（' || coalesce(g.account_name, g.currency) || '）', now(), auth.uid())
 RETURNING * INTO e;
 UPDATE company_ledger_entries SET expense_id = e.id, expense_where = v_where,
  project_ref = CASE WHEN p.id IS NOT NULL THEN p.contract_no ELSE project_ref END WHERE id = g.id;
 RETURN jsonb_build_object('expense_id', e.id, 'where', v_where, 'amount', e.amount, 'currency', e.currency);
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_to_expense(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_to_expense(uuid, jsonb) TO authenticated;
COMMIT;
