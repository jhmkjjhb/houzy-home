-- 公司总账自动归类（2026-12-04）
-- 能确定的系统自动归，对不上的全部留给人工审核：
--  1. 银行利息（描述含 Interest Credit）→ 营业收入，来由「银行利息」，自动确认
--  2. 同一个对方以前至少归过 2 次、而且每次都归到同一家门店 / 公司日常开销（同币种）→ 照样归，自动确认
--  3. 目前只在用 001 Austin，马币的租金 / 水电 / 电费 / 银行手续费 / 秘书费 / 执照 / 垃圾清运 / 话费 / 维修 → 归到这家店的日常开销，自动确认
--  其他的不自动，页面上让 AI 给建议，财务勾选后才确认。
-- finance_classify_context()：给 AI 的参考资料（在做的整装单、子订单、门店、以前怎么归的）。
-- 只有财务能用。依赖 ledger_every_entry_attributed_migration.sql、ledger_to_expense_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.finance_ledger_auto_classify()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g record; h record; n_interest int := 0; n_hist int := 0; n_store int := 0; done jsonb := '[]'::jsonb; v_one uuid; v_one_name text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 -- 1. 银行利息
 FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND direction = 'in' AND description ILIKE '%interest credit%'
   AND income_project_id IS NULL AND income_order_id IS NULL AND btrim(income_note) = '' LOOP
  UPDATE company_ledger_entries SET entry_kind = 'income', income_note = '银行利息', category = CASE WHEN category = '' THEN '利息' ELSE category END,
   status = 'confirmed' WHERE id = g.id;
  n_interest := n_interest + 1; done := done || jsonb_build_object('id', g.id, 'where', '银行利息');
 END LOOP;
 -- 2. 同一个对方以前都归到同一家门店 / 公司日常开销
 FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND direction = 'out' AND expense_id IS NULL AND asset_id IS NULL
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
  FOR g IN SELECT * FROM company_ledger_entries WHERE status <> 'void' AND direction = 'out' AND currency = 'MYR' AND expense_id IS NULL AND asset_id IS NULL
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
END $$;
REVOKE ALL ON FUNCTION public.finance_ledger_auto_classify() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_ledger_auto_classify() TO authenticated;

-- 给 AI 的参考资料
CREATE OR REPLACE FUNCTION public.finance_classify_context()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object(
  'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'contract_no', p.contract_no, 'customer', p.customer_name, 'address', p.address,
     'work_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'name', w.group_name)) FROM renovation_work_orders w WHERE w.project_id = p.id AND w.cancelled_at IS NULL), '[]'::jsonb)))
    FROM renovation_projects p WHERE p.state IN ('confirmed', 'executing', 'accepted') AND p.created_at > now() - interval '18 months'), '[]'::jsonb),
  'stores', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'entity', is_entity)) FROM stores), '[]'::jsonb),
  'history', coalesce((SELECT jsonb_agg(x) FROM (SELECT jsonb_build_object('description', left(description, 120), 'counterparty', counterparty, 'direction', direction, 'kind', entry_kind,
     'where', coalesce(nullif(expense_where, ''), nullif(income_note, ''), nullif(project_ref, ''), '')) x
    FROM company_ledger_entries WHERE status = 'confirmed' AND (expense_id IS NOT NULL OR asset_id IS NOT NULL OR income_note <> '' OR income_project_id IS NOT NULL OR entry_kind NOT IN ('operating_expense', 'income', 'unclassified'))
    ORDER BY updated_at DESC LIMIT 150) q), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.finance_classify_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_classify_context() TO authenticated;
COMMIT;
