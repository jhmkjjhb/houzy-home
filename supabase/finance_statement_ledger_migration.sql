-- UOB 流水自动记进公司总账（2026-12-26）
-- 导入流水时：总账里已有的不重复记，没有的补一笔「待确认」；在流水页归到单 / 对上付款或收款 / 记利息时，总账那一笔同时归好，不用做两次
BEGIN;

-- 总账这笔支出，是不是系统里另有一笔同金额的已付款还没对银行（再归一次成本就算两次）
CREATE OR REPLACE FUNCTION public._ledger_has_paid_twin(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT EXISTS (SELECT 1 FROM company_ledger_entries g JOIN renovation_expenses e ON e.status = 'paid' AND e.source <> 'ledger' AND e.currency = 'MYR' AND e.amount = g.amount AND abs(e.paid_on - g.entry_date) <= 5
   AND e.bank_status IS DISTINCT FROM 'ok' AND coalesce(e.paid_account, 'UOB 马币') = 'UOB 马币'
  WHERE g.id = p_id AND g.direction = 'out' AND g.currency = 'MYR' AND g.account_name ~* 'uob' AND NOT EXISTS (SELECT 1 FROM company_ledger_entries x WHERE x.expense_id = e.id AND x.status <> 'void'))
$$;

CREATE OR REPLACE FUNCTION public._ledger_link_expense(p_ledger uuid, p_expense uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 UPDATE company_ledger_entries g SET expense_id = e.id, entry_kind = 'operating_expense', status = 'confirmed', counterparty = CASE WHEN g.counterparty = '' THEN left(e.payee, 200) ELSE g.counterparty END,
   expense_where = CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE s.name || ' · 门店开销' END
 FROM renovation_expenses e JOIN stores s ON s.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
 WHERE g.id = p_ledger AND e.id = p_expense
$$;

-- 从流水「归到…」记成支出或门店资产时，总账那一笔同时归好；总账里已经归过的，不让再记一次
CREATE OR REPLACE FUNCTION public._ledger_link_bank() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE g company_ledger_entries%ROWTYPE;
BEGIN
 SELECT * INTO g FROM company_ledger_entries WHERE source_key = 'stmt:' || NEW.bank_key AND status <> 'void' FOR UPDATE;
 IF g.id IS NULL THEN RETURN NULL; END IF;
 IF g.asset_id IS NOT NULL OR EXISTS (SELECT 1 FROM renovation_expenses WHERE id = g.expense_id AND status IN ('pending', 'approved', 'paid')) OR g.entry_kind NOT IN ('unclassified', 'operating_expense') THEN
  RAISE EXCEPTION '这笔流水在公司总账已经归过了（%）', coalesce(nullif(g.expense_where, ''), '见公司总账'); END IF;
 IF TG_TABLE_NAME = 'finance_assets' THEN
  UPDATE company_ledger_entries SET asset_id = NEW.id, entry_kind = 'operating_expense', status = 'confirmed', expense_where = (SELECT name FROM stores WHERE id = NEW.store_id) || ' · 门店资产（分 ' || NEW.months || ' 个月）' WHERE id = g.id;
 ELSE PERFORM public._ledger_link_expense(g.id, NEW.id); END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS ledger_link_bank ON public.renovation_expenses;
CREATE TRIGGER ledger_link_bank AFTER INSERT ON public.renovation_expenses FOR EACH ROW WHEN (NEW.bank_key LIKE 'bank:%') EXECUTE FUNCTION public._ledger_link_bank();
DROP TRIGGER IF EXISTS ledger_link_bank ON public.finance_assets;
CREATE TRIGGER ledger_link_bank AFTER INSERT ON public.finance_assets FOR EACH ROW WHEN (NEW.bank_key LIKE 'bank:%') EXECUTE FUNCTION public._ledger_link_bank();

-- 把一份流水记进总账。同一份再导一次不会重复；ref = 这一行对上了哪笔付款 / 收款
CREATE OR REPLACE FUNCTION public.finance_statement_post(p_lines jsonb, p_accounts text[] DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE k date := public._finance_locked_through(); acct text; x jsonb; g company_ledger_entries%ROWTYPE; used uuid[] := '{}'; ids jsonb := '{}'; v_id uuid; v_day date; v_side text; v_amt numeric; out jsonb := '[]';
 n_new int := 0; n_had int := 0; n_locked int := 0; v_ref jsonb; v_rid uuid; v_proj uuid; v_order uuid; v_cnt int; v_done boolean;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) > 3000 THEN RAISE EXCEPTION '流水格式不对，或一次超过 3000 笔'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('finance_statement_post'));
 SELECT account_name INTO acct FROM company_ledger_entries WHERE currency = 'MYR' AND account_name ~* 'uob' AND account_name <> 'UOB 马币' AND status <> 'void' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1;
 acct := coalesce(acct, 'UOB 马币');
 IF acct ~ '\d{8,}' AND cardinality(p_accounts) > 0 AND NOT EXISTS (SELECT 1 FROM unnest(p_accounts) n WHERE ltrim(n, '0') = ltrim(substring(acct FROM '\d{8,}'), '0')) THEN
  RAISE EXCEPTION '这份流水的账号不是公司的 UOB 户口，没有记进总账'; END IF;
 -- 先认编号一样的
 FOR x IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  IF coalesce(x->>'key', '') !~ '^bank:' OR coalesce(x->>'side', '') NOT IN ('in', 'out') OR coalesce((x->>'amount')::numeric, 0) <= 0 OR (x->>'d')::date IS NULL THEN RAISE EXCEPTION '流水有一行不完整'; END IF;
  SELECT id INTO v_id FROM company_ledger_entries WHERE source_key = 'stmt:' || (x->>'key') OR (bank_key = x->>'key' AND status <> 'void') ORDER BY status = 'void', bank_key IS NULL LIMIT 1;
  IF v_id IS NOT NULL AND NOT v_id = ANY(used) THEN used := used || v_id; ids := ids || jsonb_build_object(x->>'key', v_id); END IF;
 END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  v_day := (x->>'d')::date; v_side := x->>'side'; v_amt := round((x->>'amount')::numeric, 2); v_id := (ids->>(x->>'key'))::uuid; v_ref := x->'ref';
  IF v_id IS NULL THEN
   -- 以前整份导过的：同一天、同方向、同金额，一笔认一笔
   SELECT id INTO v_id FROM company_ledger_entries WHERE status <> 'void' AND currency = 'MYR' AND account_name ~* 'uob' AND entry_date = v_day AND direction = v_side AND amount = v_amt AND NOT id = ANY(used) ORDER BY created_at, id LIMIT 1;
   IF v_id IS NULL THEN
    IF v_day <= k THEN n_locked := n_locked + 1; CONTINUE; END IF;
    INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, source_file, source_key, review_note, status)
     VALUES (v_day, 'MYR', acct, v_side, 'unclassified', v_amt, left(coalesce(x->>'desc', ''), 800), left(coalesce(x->>'cp', ''), 200), left(coalesce(x->>'file', ''), 200), 'stmt:' || (x->>'key'), '从 UOB 流水自动记入，待财务复核', 'review')
     RETURNING id INTO v_id;
    n_new := n_new + 1;
   ELSE n_had := n_had + 1; END IF;
   used := used || v_id;
  ELSE n_had := n_had + 1; END IF;
  SELECT * INTO g FROM company_ledger_entries WHERE id = v_id FOR UPDATE;
  -- 归好：先看指定的，再看从这行流水记过的支出，最后看财务早就标过「对上了」、又只有一笔可能的
  IF g.status <> 'void' AND g.entry_kind IN ('unclassified', 'operating_expense', 'income') AND g.expense_id IS NULL AND g.asset_id IS NULL AND g.income_project_id IS NULL AND g.income_order_id IS NULL AND btrim(g.income_note) = '' AND coalesce(g.entry_date > k, true) THEN
   v_rid := NULL; v_proj := NULL; v_order := NULL; v_cnt := 0;
   IF v_side = 'out' AND coalesce(v_ref->>'kind', 'expense') = 'expense' THEN
    IF v_ref->>'id' IS NOT NULL THEN SELECT id INTO v_rid FROM renovation_expenses e WHERE id = (v_ref->>'id')::uuid AND status = 'paid' AND currency = 'MYR' AND amount = g.amount AND NOT EXISTS (SELECT 1 FROM company_ledger_entries y WHERE y.expense_id = e.id AND y.status <> 'void');
     IF v_rid IS NULL THEN RAISE EXCEPTION '这笔付款和流水对不上，或已经对过别的流水，请重新导入流水'; END IF;
    ELSE
     SELECT id INTO v_rid FROM renovation_expenses e WHERE bank_key = x->>'key' AND status = 'paid' AND NOT EXISTS (SELECT 1 FROM company_ledger_entries y WHERE y.expense_id = e.id AND y.status <> 'void') LIMIT 1;
     IF v_rid IS NULL THEN
      SELECT count(*), min(e.id::text)::uuid INTO v_cnt, v_rid FROM renovation_expenses e WHERE status = 'paid' AND source <> 'ledger' AND bank_status = 'ok' AND currency = 'MYR' AND amount = g.amount AND abs(paid_on - g.entry_date) <= 5
       AND coalesce(bank_key, '') = '' AND coalesce(paid_account, 'UOB 马币') = 'UOB 马币' AND NOT EXISTS (SELECT 1 FROM company_ledger_entries y WHERE y.expense_id = e.id AND y.status <> 'void');
      IF v_cnt <> 1 OR EXISTS (SELECT 1 FROM company_ledger_entries y WHERE y.id <> g.id AND y.status <> 'void' AND y.currency = 'MYR' AND y.account_name ~* 'uob' AND y.direction = 'out' AND y.amount = g.amount AND abs(y.entry_date - g.entry_date) <= 10 AND y.expense_id IS NULL AND y.asset_id IS NULL AND y.entry_kind IN ('unclassified', 'operating_expense'))
       OR (SELECT count(*) FROM jsonb_array_elements(p_lines) q WHERE q->>'side' = 'out' AND round((q->>'amount')::numeric, 2) = g.amount AND abs((q->>'d')::date - g.entry_date) <= 10) > 1 THEN v_rid := NULL; END IF;
     END IF;
    END IF;
    IF v_rid IS NOT NULL THEN PERFORM public._ledger_link_expense(g.id, v_rid);
    ELSE UPDATE company_ledger_entries SET asset_id = a.id, entry_kind = 'operating_expense', status = 'confirmed', expense_where = '门店资产 · ' || a.name FROM finance_assets a WHERE company_ledger_entries.id = g.id AND a.bank_key = x->>'key' AND a.status = 'active'; END IF;
   ELSIF v_ref->>'kind' = 'renovation' THEN
    SELECT project_id INTO v_proj FROM renovation_payments WHERE id = (v_ref->>'id')::uuid AND voided_at IS NULL AND amount = g.amount AND (kind = 'refund') = (v_side = 'out');
    IF v_proj IS NULL THEN RAISE EXCEPTION '这笔收款和流水对不上，请重新导入流水'; END IF;
   ELSIF v_ref->>'kind' = 'order' THEN
    SELECT order_id INTO v_order FROM order_finance_items WHERE id = (v_ref->>'id')::uuid AND voided_at IS NULL AND amount = g.amount AND (kind = 'refund') = (v_side = 'out');
    IF v_order IS NULL THEN RAISE EXCEPTION '这笔收款和流水对不上，请重新导入流水'; END IF;
   END IF;
   IF v_proj IS NOT NULL OR v_order IS NOT NULL THEN
    UPDATE company_ledger_entries SET entry_kind = 'income', income_project_id = v_proj, income_order_id = v_order, status = 'confirmed',
     income_note = CASE WHEN v_side = 'out' THEN '退款给客户' ELSE '客户付款' END || '（' || coalesce((SELECT contract_no FROM renovation_projects WHERE id = v_proj), (SELECT order_no FROM orders WHERE id = v_order), '') || '）' WHERE id = g.id;
   END IF;
   SELECT * INTO g FROM company_ledger_entries WHERE id = v_id;
  END IF;
  v_done := g.status = 'void' OR g.expense_id IS NOT NULL OR g.asset_id IS NOT NULL OR g.income_project_id IS NOT NULL OR g.income_order_id IS NOT NULL OR btrim(g.income_note) <> '' OR g.entry_kind NOT IN ('unclassified', 'operating_expense', 'income');
  out := out || jsonb_build_object('key', x->>'key', 'id', g.id, 'mine', coalesce(g.source_key LIKE 'stmt:%', false), 'done', v_done, 'status', g.status,
   'where', CASE WHEN g.status = 'void' THEN '已作废' ELSE coalesce(nullif(g.expense_where, ''), nullif(g.income_note, ''), nullif(g.project_ref, ''), CASE WHEN v_done THEN '已归类' ELSE '' END) END);
 END LOOP;
 RETURN jsonb_build_object('inserted', n_new, 'existed', n_had, 'locked', n_locked, 'lines', out);
END $$;

-- 总账手动归、自动归类：同一笔已付款还没对银行的，先不归，免得成本算两次（两个函数各只加一个条件）
CREATE OR REPLACE FUNCTION public.company_ledger_to_expense(p_entry uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 IF public._ledger_has_paid_twin(g.id) THEN RAISE EXCEPTION '系统里已有一笔同金额、日期相近、还没对银行的已付款，再归一次成本会算两次。请到「银行核对 → 付款对账」导入流水，把它们标为对上了'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.finance_ledger_auto_classify()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE g record; h record; n_interest int := 0; n_hist int := 0; n_store int := 0; done jsonb := '[]'::jsonb; v_one uuid; v_one_name text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 -- 1. 银行利息
 FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND (entry_date IS NULL OR entry_date > coalesce(public._finance_locked_through(), '-infinity')) AND direction = 'in' AND description ILIKE '%interest credit%'
   AND income_project_id IS NULL AND income_order_id IS NULL AND btrim(income_note) = '' LOOP
  UPDATE company_ledger_entries SET entry_kind = 'income', income_note = '银行利息', category = CASE WHEN category = '' THEN '利息' ELSE category END,
   status = 'confirmed' WHERE id = g.id;
  n_interest := n_interest + 1; done := done || jsonb_build_object('id', g.id, 'where', '银行利息');
 END LOOP;
 -- 2. 同一个对方以前都归到同一家门店 / 公司日常开销
 FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND (entry_date IS NULL OR entry_date > coalesce(public._finance_locked_through(), '-infinity')) AND direction = 'out' AND expense_id IS NULL AND asset_id IS NULL AND NOT public._ledger_has_paid_twin(id)
   AND btrim(counterparty) <> '' AND entry_kind IN ('operating_expense', 'unclassified') LOOP
  SELECT count(*) n, count(DISTINCT e.store_id) stores, min(e.store_id::text)::uuid store_id,
   bool_and(e.project_id IS NULL AND e.order_id IS NULL) all_overhead, min(s.name) store_name, bool_and(e.currency = g.currency) same_cur
  INTO h
  FROM company_ledger_entries p JOIN renovation_expenses e ON e.id = p.expense_id AND e.status = 'paid' JOIN stores s ON s.id = e.store_id
  WHERE p.id <> g.id AND p.direction = 'out' AND lower(btrim(p.counterparty)) = lower(btrim(g.counterparty));
  IF h.n >= 2 AND h.stores = 1 AND h.all_overhead AND h.same_cur THEN
   UPDATE company_ledger_entries SET entry_kind = 'operating_expense' WHERE id = g.id AND entry_kind = 'unclassified';
   PERFORM public.company_ledger_to_expense(g.id, jsonb_build_object('store_id', h.store_id, 'payee', g.counterparty, 'note', '按以前的归法自动归'));
   UPDATE company_ledger_entries SET status = 'confirmed' WHERE id = g.id AND status = 'review';
   n_hist := n_hist + 1; done := done || jsonb_build_object('id', g.id, 'where', h.store_name || ' · 门店 / 公司日常开销');
  END IF;
 END LOOP;

 -- 3. 目前只在用 001 Austin：马币的租金、水电、电费、银行手续费、秘书费、执照、垃圾清运、话费、维修，直接归到这家店的日常开销
 -- 目前只有 001 Austin（新山店）在用，其他门店不用：默认归到 001 Austin
 IF (SELECT count(*) FROM stores WHERE NOT is_entity AND name ILIKE '%austin%') = 1 THEN
  SELECT id, name INTO v_one, v_one_name FROM stores WHERE NOT is_entity AND name ILIKE '%austin%';
  FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND (entry_date IS NULL OR entry_date > coalesce(public._finance_locked_through(), '-infinity')) AND direction = 'out' AND currency = 'MYR' AND expense_id IS NULL AND asset_id IS NULL AND NOT public._ledger_has_paid_twin(id)
    AND entry_kind IN ('operating_expense', 'unclassified')
    AND (category ~ '租金|水电|电费|手续费|秘书|执照|垃圾|话费|维修'
     OR description ~* '(shop|warehouse|houseware|havona)[^a-z]*(rent|rental)|rental|water|electric|tenaga|indah|service charge|token fee|secretarial|license|waste|disposal') LOOP
   UPDATE company_ledger_entries SET entry_kind = 'operating_expense' WHERE id = g.id AND entry_kind = 'unclassified';
   PERFORM public.company_ledger_to_expense(g.id, jsonb_build_object('store_id', v_one, 'payee', coalesce(nullif(g.counterparty, ''), left(g.description, 120)), 'note', '只有一家门店，按类别自动归'));
   UPDATE company_ledger_entries SET status = 'confirmed' WHERE id = g.id AND status = 'review';
   n_store := n_store + 1; done := done || jsonb_build_object('id', g.id, 'where', v_one_name || ' · 门店 / 公司日常开销');
  END LOOP;
 END IF;
 RETURN jsonb_build_object('interest', n_interest, 'history', n_hist, 'store', n_store, 'done', done);
END $function$;

-- 户口余额：「UOB 马币」「国内银行」这类简称并进同一个户口
CREATE OR REPLACE FUNCTION public._finance_account_balances(p_to date)
 RETURNS TABLE(account text, currency text, advance boolean, system numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 WITH main AS (SELECT currency c, (array_agg(account_name ORDER BY n DESC))[1] nm FROM (SELECT currency, account_name, count(*) n FROM company_ledger_entries
   WHERE status <> 'void' AND ((currency = 'MYR' AND account_name ~* 'uob' AND account_name <> 'UOB 马币') OR (currency = 'CNY' AND account_name !~ '垫付' AND btrim(account_name) NOT IN ('', '国内银行', '支付宝', '微信'))) GROUP BY 1, 2) z GROUP BY 1),
 g AS (SELECT l.id, l.entry_date, l.currency, l.direction, l.entry_kind, l.counterparty, l.pair_key,
   -- 换汇、转账时选的「UOB 马币」「国内银行 / 支付宝 / 微信」是同一个户口的简称，合在一起算
   CASE WHEN l.account_name IN ('UOB 马币', '国内银行', '支付宝', '微信') AND (l.account_name = 'UOB 马币') = (l.currency = 'MYR') THEN coalesce((SELECT nm FROM main WHERE c = l.currency), l.account_name) ELSE l.account_name END account_name, l.account_name ~ '垫付' adv, CASE direction WHEN 'in' THEN amount ELSE -amount END v FROM company_ledger_entries l WHERE l.status <> 'void' AND l.entry_date <= p_to),
 a AS (
  SELECT regexp_replace(btrim(account_name), '\s*(个人)?垫付.*$', '') who, currency, v FROM g WHERE adv
  UNION ALL
  SELECT btrim(counterparty), currency, v FROM g WHERE NOT adv AND ((entry_kind = 'owner_repayment' AND direction = 'out') OR (entry_kind = 'owner_advance' AND direction = 'in'))
    AND NOT (btrim(pair_key) <> '' AND EXISTS (SELECT 1 FROM g x WHERE x.adv AND x.pair_key = g.pair_key))
  UNION ALL
  SELECT btrim(coalesce(advanced_by, '')), coalesce(orig_currency, currency), coalesce(orig_amount, amount) FROM renovation_expenses WHERE status = 'paid' AND paid_account = '个人垫付' AND source <> 'ledger' AND paid_on <= p_to)
 SELECT account_name, currency, false, sum(v) FROM g WHERE NOT adv AND btrim(account_name) <> '' GROUP BY 1, 2
 UNION ALL
 SELECT coalesce(nullif(who, ''), '未写是谁') || ' · 个人垫付', currency, true, sum(v) FROM a GROUP BY 1, 2
$function$;

REVOKE ALL ON FUNCTION public._ledger_has_paid_twin(uuid), public._ledger_link_expense(uuid,uuid), public._ledger_link_bank() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finance_statement_post(jsonb,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_statement_post(jsonb,text[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
