-- 银行流水配对：存入的银行利息直接归好（2026-12-20）
-- finance_bank_interest()：把一笔存入记成「银行利息」，写进公司总账（营业收入，来由「银行利息」，已确认）。
--   总账里已有同一天、同金额、还没挂流水的 UOB 进账（例如之前整份导入过），就用那一笔，不重复记；已写明是客户付款等别的来由的不动。
-- finance_bank_ledger_hits()：流水里哪几笔总账已经有了，页面上提醒，避免再记一次。
-- 作废那笔总账后，流水会重新显示成没归。只有财务能用。
-- 依赖 company_ledger、ledger_every_entry_attributed、expense_fx_exchange 三个迁移。可重复执行。
BEGIN;
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS bank_key text;
CREATE UNIQUE INDEX IF NOT EXISTS company_ledger_bank_key_idx ON public.company_ledger_entries(bank_key) WHERE bank_key IS NOT NULL AND status <> 'void';

CREATE OR REPLACE FUNCTION public.finance_bank_interest(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.finance_bank_interest(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_bank_interest(jsonb) TO authenticated;

-- p_lines: [{key, d, side: in|out, amount}]。同日同额有几笔就配几笔，不会一笔总账提醒两行流水。
CREATE OR REPLACE FUNCTION public.finance_bank_ledger_hits(p_lines jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 WITH l AS (SELECT x->>'key' k, (x->>'d')::date d, x->>'side' side, round((x->>'amount')::numeric, 2) amt, row_number() OVER (PARTITION BY x->>'d', x->>'side', round((x->>'amount')::numeric, 2) ORDER BY n) rn
   FROM jsonb_array_elements(p_lines) WITH ORDINALITY t(x, n)),
 g AS (SELECT e.*, row_number() OVER (PARTITION BY entry_date, direction, amount ORDER BY created_at, id) rn FROM company_ledger_entries e
   WHERE e.status <> 'void' AND e.bank_key IS NULL AND e.currency = 'MYR' AND e.account_name ~* 'uob')
 SELECT CASE WHEN public._is_finance() THEN coalesce(jsonb_agg(jsonb_build_object('key', l.k, 'id', g.id, 'status', g.status,
   'where', coalesce(nullif(g.expense_where, ''), nullif(g.income_note, ''), nullif(g.project_ref, ''), ''))), '[]'::jsonb) ELSE '[]'::jsonb END
 FROM l JOIN g ON g.entry_date = l.d AND g.direction = l.side AND g.amount = l.amt AND g.rn = l.rn;
$$;
REVOKE ALL ON FUNCTION public.finance_bank_ledger_hits(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_bank_ledger_hits(jsonb) TO authenticated;

-- 再上传同一份流水时，记成银行利息的也算「已归属」（其余和 expense_fx_exchange 里的一样）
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
  WHERE public._is_finance() AND a.bank_key = ANY(p_keys) AND a.status = 'active'
  UNION ALL
  SELECT jsonb_build_object('key', g.bank_key, 'where', '公司总账 · ' || coalesce(nullif(g.income_note, ''), '已记'))
  FROM company_ledger_entries g WHERE public._is_finance() AND g.bank_key = ANY(p_keys) AND g.status <> 'void') q;
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_keys(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_keys(text[]) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
