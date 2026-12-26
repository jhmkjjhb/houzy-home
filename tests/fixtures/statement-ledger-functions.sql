-- 线上现行版，给 finance-statement-ledger-db.mjs 用
CREATE OR REPLACE FUNCTION public.renovation_expense_from_bank(p_data jsonb)
 RETURNS renovation_expenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p renovation_projects%ROWTYPE; w renovation_work_orders%ROWTYPE; o orders%ROWTYPE; e renovation_expenses%ROWTYPE;
 v_store uuid; v_cat text := nullif(p_data->>'category', ''); v_amt numeric := round(nullif(p_data->>'amount', '')::numeric, 2);
 v_day date := nullif(p_data->>'paid_on', '')::date; v_key text := nullif(btrim(coalesce(p_data->>'bank_key', '')), '');
 v_desc text := left(btrim(coalesce(p_data->>'description', '')), 300); v_payee text := left(btrim(coalesce(p_data->>'payee', '')), 120);
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能从银行流水记支出'; END IF;
 IF v_key IS NULL THEN RAISE EXCEPTION '缺少流水编号'; END IF;
 IF EXISTS (SELECT 1 FROM renovation_expenses WHERE bank_key = v_key AND status IN ('pending', 'approved', 'paid')) THEN RAISE EXCEPTION '这笔流水已经归属过了'; END IF;
 IF v_amt IS NULL OR v_amt <= 0 THEN RAISE EXCEPTION '金额不对'; END IF;
 IF v_day IS NULL THEN RAISE EXCEPTION '缺少付款日期'; END IF;
 IF v_payee = '' THEN v_payee := coalesce(nullif(left(v_desc, 120), ''), '银行流水'); END IF;
 IF coalesce(p_data->>'project_id', '') <> '' THEN
  SELECT * INTO p FROM renovation_projects WHERE id = (p_data->>'project_id')::uuid;
  IF p.id IS NULL OR NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '这张整装单还没确认合同，不能记支出'; END IF;
  IF coalesce(p_data->>'work_order_id', '') <> '' THEN
   SELECT * INTO w FROM renovation_work_orders WHERE id = (p_data->>'work_order_id')::uuid AND project_id = p.id AND cancelled_at IS NULL;
   IF w.id IS NULL THEN RAISE EXCEPTION '子订单不存在或已作废'; END IF;
  END IF;
  v_store := p.store_id;
  IF v_cat IS NULL OR v_cat = 'overhead' THEN RAISE EXCEPTION '请选费用类别'; END IF;
 ELSIF coalesce(p_data->>'order_id', '') <> '' THEN
  SELECT * INTO o FROM orders WHERE id = (p_data->>'order_id')::uuid;
  IF o.id IS NULL OR o.status = 'cancelled' THEN RAISE EXCEPTION '订单不存在或已取消'; END IF;
  IF upper(coalesce(nullif(to_jsonb(o)->>'currency', ''), 'MYR')) <> 'MYR' THEN RAISE EXCEPTION '这张订单不是马币，马币户口的流水不能挂过去'; END IF;
  v_store := o.store_id;
  IF v_cat IS NULL OR v_cat = 'overhead' THEN RAISE EXCEPTION '请选费用类别'; END IF;
 ELSIF coalesce(p_data->>'store_id', '') <> '' THEN
  v_store := (p_data->>'store_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM stores WHERE id = v_store AND NOT is_entity) THEN RAISE EXCEPTION '请选马来西亚 / 新加坡门店（国内公司记人民币，不能用这里）'; END IF;
  v_cat := 'overhead';
 ELSE RAISE EXCEPTION '请选这笔钱用在哪里';
 END IF;
 IF v_cat NOT IN ('material', 'labour', 'subcontract', 'transport', 'misc', 'commission', 'overhead') THEN RAISE EXCEPTION '费用类别不对'; END IF;
 INSERT INTO renovation_expenses(source, bank_key, order_id, currency, store_id, project_id, work_order_id, category, payee, payee_bank, amount, sst, doc_type, doc_no, docs,
  spent_on, note, status, created_by, approved_by, approved_at, paid_by, paid_at, paid_on, paid_ref, bank_status, bank_note, bank_checked_at, bank_checked_by)
 VALUES('bank', v_key, o.id, 'MYR', v_store, p.id, w.id, v_cat, v_payee, '', v_amt, 0, 'voucher', '', '[]'::jsonb,
  v_day, left(concat_ws(' · ', nullif(btrim(coalesce(p_data->>'note', '')), ''), '银行流水：' || v_desc), 500), 'paid', auth.uid(), auth.uid(), now(), auth.uid(), now(), v_day, left(v_desc, 120),
  'ok', '从银行流水记入', now(), auth.uid())
 RETURNING * INTO e;
 RETURN e;
END $function$;

CREATE OR REPLACE FUNCTION public.finance_bank_interest(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_key text := nullif(btrim(coalesce(p_data->>'bank_key', '')), ''); v_amt numeric := round(nullif(p_data->>'amount', '')::numeric, 2);
 v_day date := nullif(p_data->>'paid_on', '')::date; v_desc text := left(btrim(coalesce(p_data->>'description', '')), 800); v_id uuid; v_linked boolean := false;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 IF v_key IS NULL OR v_key !~ '^bank:[0-9-]+:in:' THEN RAISE EXCEPTION '只有存入的流水能记成银行利息'; END IF;
 IF v_amt IS NULL OR v_amt <= 0 THEN RAISE EXCEPTION '金额不对'; END IF;
 IF v_day IS NULL THEN RAISE EXCEPTION '缺少日期'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('finance_bank_interest'));
 IF EXISTS (SELECT 1 FROM company_ledger_entries WHERE bank_key = v_key AND status <> 'void') THEN RAISE EXCEPTION '这笔流水已经归过了'; END IF;
 SELECT id INTO v_id FROM company_ledger_entries
  WHERE status <> 'void' AND bank_key IS NULL AND currency = 'MYR' AND direction = 'in' AND amount = v_amt AND entry_date = v_day
   AND account_name ~* 'uob' AND entry_kind IN ('income', 'unclassified') AND income_project_id IS NULL AND income_order_id IS NULL
   AND (btrim(income_note) = '' OR income_note ~* '利息|interest')
  ORDER BY (description ~* 'interest|利息') DESC, created_at LIMIT 1 FOR UPDATE;
 IF v_id IS NOT NULL THEN
  v_linked := true;
  UPDATE company_ledger_entries SET bank_key = v_key, entry_kind = 'income', income_note = '银行利息', category = CASE WHEN category = '' THEN '利息' ELSE category END, status = 'confirmed' WHERE id = v_id;
 ELSE
  INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, category, description, income_note, bank_key, review_note, status)
  VALUES (v_day, 'MYR', coalesce((SELECT account_name FROM company_ledger_entries WHERE currency = 'MYR' AND account_name ~* 'uob' AND status <> 'void' GROUP BY account_name ORDER BY count(*) DESC LIMIT 1), 'UOB 马币'),
   'in', 'income', v_amt, '利息', v_desc, '银行利息', v_key, '从银行流水配对记入', 'confirmed') RETURNING id INTO v_id;
 END IF;
 RETURN jsonb_build_object('id', v_id, 'linked', v_linked, 'where', '公司总账 · 银行利息');
END $function$;

CREATE OR REPLACE FUNCTION public._company_ledger_require_reason()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
END $function$;
