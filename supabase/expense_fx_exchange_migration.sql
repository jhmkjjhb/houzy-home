-- 门店开销小类「兑换人民币」（2026-12-05，用户要求）
-- 马币换人民币不是经营成本。已经被记成门店开销的那笔（多半是银行流水归过来的），财务分小类时选「兑换人民币」：
--  1. 这笔开销撤掉（status = void，原因写「改记为兑换人民币」），不再算进门店开销和利润
--  2. 公司总账里记成一对「换汇」：马币转出 + 人民币转入，同一个配对号，写上汇率；
--     总账里已经有对得上的那笔（归过来的、或导入的同金额同日期流水）就直接用，不重复记
--  3. 银行流水对账时，这笔流水算「已处理（换汇）」，不会又冒出来让人再归一次
-- 只有财务能做。依赖 renovation_expenses / company_ledger / ledger_to_expense / expense_from_bank / ledger_every_entry_attributed（门店资产）相关脚本。可重复执行。
BEGIN;

-- p_data: {cny_amount, cny_account（默认 国内银行）, myr_account（默认 开销的付款户口或 UOB 马币）, note}
CREATE OR REPLACE FUNCTION public.expense_to_fx_exchange(p_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE; v_cny numeric := nullif(p_data->>'cny_amount', '')::numeric;
 v_cny_acct text := coalesce(nullif(btrim(p_data->>'cny_account'), ''), '国内银行');
 v_myr_acct text; v_date date; v_pair text; v_rate text; v_note text := left(btrim(coalesce(p_data->>'note', '')), 200);
 v_out uuid; v_in uuid;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能改记换汇' USING ERRCODE = '42501'; END IF;
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这笔支出'; END IF;
 IF e.category <> 'overhead' THEN RAISE EXCEPTION '只有门店 / 公司日常开销才能改记为兑换人民币'; END IF;
 IF e.status NOT IN ('pending', 'approved', 'paid') THEN RAISE EXCEPTION '这笔已经撤销，不能再改'; END IF;
 IF upper(coalesce(e.currency, 'MYR')) <> 'MYR' THEN RAISE EXCEPTION '只有马币的开销才能改记为兑换人民币'; END IF;
 IF v_cny IS NULL OR v_cny <= 0 OR v_cny > 100000000 THEN RAISE EXCEPTION '请填收到多少人民币'; END IF;
 v_myr_acct := coalesce(nullif(btrim(p_data->>'myr_account'), ''), nullif(e.paid_account, ''), 'UOB 马币');
 v_date := coalesce(e.paid_on, e.spent_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 v_pair := 'FX-' || to_char(v_date, 'YYYYMMDD') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
 v_rate := '汇率 1 马币 = ' || round(v_cny / e.amount, 4) || ' 人民币';

 UPDATE renovation_expenses SET status = 'void', overhead_type = NULL,
  closed_reason = left('改记为兑换人民币（换汇，不算开销）' || CASE WHEN v_note <> '' THEN '：' || v_note ELSE '' END, 300)
 WHERE id = p_id;

 -- 马币转出：先找总账里归到这笔开销的；再找同日期同金额、还没归类的马币支出；都没有就新记一笔
 SELECT id INTO v_out FROM company_ledger_entries WHERE expense_id = p_id AND status <> 'void' LIMIT 1;
 IF v_out IS NULL THEN
  SELECT id INTO v_out FROM company_ledger_entries
   WHERE currency = 'MYR' AND direction = 'out' AND amount = e.amount AND entry_date = v_date AND status <> 'void'
     AND expense_id IS NULL AND pair_key = '' AND entry_kind IN ('unclassified', 'operating_expense')
   ORDER BY created_at LIMIT 1;
 END IF;
 IF v_out IS NOT NULL THEN
  UPDATE company_ledger_entries SET entry_kind = 'fx_exchange', expense_id = NULL, expense_where = '', pair_key = v_pair, status = 'confirmed',
   counterparty = CASE WHEN counterparty = '' THEN v_cny_acct ELSE counterparty END,
   review_note = left(concat_ws(' · ', nullif(review_note, ''), '改记为兑换人民币', v_rate), 1000)
  WHERE id = v_out;
 ELSE
  INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, status)
  VALUES (v_date, 'MYR', v_myr_acct, 'out', 'fx_exchange', e.amount, '换汇：' || v_myr_acct || ' → ' || v_cny_acct, v_cny_acct, v_pair, 'fx-expense:' || p_id, concat_ws(' · ', '由门店开销改记', v_rate), 'confirmed')
  RETURNING id INTO v_out;
 END IF;

 -- 人民币转入：找前后 7 天内同金额、还没配对的人民币收入（国内流水导进来的）；没有就新记一笔
 SELECT id INTO v_in FROM company_ledger_entries
  WHERE currency = 'CNY' AND direction = 'in' AND amount = v_cny AND status <> 'void' AND pair_key = ''
    AND entry_kind IN ('unclassified', 'income', 'fx_exchange', 'intercompany')
    AND entry_date BETWEEN v_date - 7 AND v_date + 7
  ORDER BY abs(entry_date - v_date), created_at LIMIT 1;
 IF v_in IS NOT NULL THEN
  UPDATE company_ledger_entries SET entry_kind = 'fx_exchange', pair_key = v_pair, status = 'confirmed',
   review_note = left(concat_ws(' · ', nullif(review_note, ''), '兑换人民币转入', v_rate), 1000)
  WHERE id = v_in;
 ELSE
  INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, status)
  VALUES (v_date, 'CNY', v_cny_acct, 'in', 'fx_exchange', v_cny, '换汇：' || v_myr_acct || ' → ' || v_cny_acct, v_myr_acct, v_pair, 'fx-expense-in:' || p_id, concat_ws(' · ', '由门店开销改记', v_rate), 'confirmed')
  RETURNING id INTO v_in;
 END IF;
 RETURN jsonb_build_object('pair_key', v_pair, 'rate', v_rate, 'out_id', v_out, 'in_id', v_in);
END $$;
REVOKE ALL ON FUNCTION public.expense_to_fx_exchange(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_to_fx_exchange(uuid, jsonb) TO authenticated;

-- 银行流水对账：改记成换汇的那笔流水也算「已处理」，显示「兑换人民币」
CREATE OR REPLACE FUNCTION public.renovation_expense_bank_keys(p_keys text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
  SELECT jsonb_build_object('key', e.bank_key, 'where',
   CASE WHEN e.status = 'void' THEN '兑换人民币（换汇，不算开销）'
        WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE s.name || ' · 门店开销' END) x
  FROM renovation_expenses e JOIN stores s ON s.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id
   LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
  WHERE public._is_finance() AND e.bank_key = ANY(p_keys)
    AND (e.status IN ('paid', 'approved', 'pending') OR (e.status = 'void' AND e.closed_reason LIKE '改记为兑换人民币%'))
  UNION ALL
  SELECT jsonb_build_object('key', a.bank_key, 'where', s.name || ' · 门店资产（分 ' || a.months || ' 个月）')
  FROM finance_assets a JOIN stores s ON s.id = a.store_id
  WHERE public._is_finance() AND a.bank_key = ANY(p_keys) AND a.status = 'active') q;
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_keys(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_keys(text[]) TO authenticated;
COMMIT;
