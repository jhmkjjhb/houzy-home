-- 老板首页「真正能动用的钱」（只算马币，只有老板看得到）
-- 能动用 = 现在的钱 − 已批准还没付的（请款、工资、退款） − 客户付来的钱里还要花在他们单上的成本
-- 现在的钱 = 总账余额 + 流水之后财务已查到账的收款 − 流水之后已付、总账还没有的款
-- 还没查到账的收款不算；它带来的成本也不预留。现金存进银行才算。个人垫付不是公司的钱，不算。
-- 每张单要预留 = 已收 × 成本比例 − 已批准和已付的支出，最少 0。比例由老板定，可以每张单单独定。
-- 注意：finance_usable_cash() 后来在 store_cost_pct_migration.sql 里改过；重跑这份之后要再跑那一份。
-- 可以重复执行；不改任何现有数据。

ALTER TABLE public.finance_rules ADD COLUMN IF NOT EXISTS cost_pct jsonb NOT NULL DEFAULT '{"reno":70,"order":70}';
INSERT INTO public.finance_rules(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.finance_cost_pct_set(p_key text, p_pct numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能改成本比例' USING ERRCODE = '42501'; END IF;
 IF p_pct IS NOT NULL AND (p_pct <> p_pct OR p_pct < 1 OR p_pct > 200) THEN RAISE EXCEPTION '成本比例请填 1 到 200'; END IF;
 IF p_key IN ('reno', 'order') THEN
  IF p_pct IS NULL THEN RAISE EXCEPTION '请填成本比例'; END IF;
 ELSIF NOT EXISTS (SELECT 1 FROM renovation_projects WHERE id::text = p_key) AND NOT EXISTS (SELECT 1 FROM orders WHERE id::text = p_key) THEN
  RAISE EXCEPTION '找不到这张单';
 END IF;
 -- 单独的比例清空 = 跟总比例
 UPDATE finance_rules SET cost_pct = CASE WHEN p_pct IS NULL THEN cost_pct - p_key ELSE cost_pct || jsonb_build_object(p_key, round(p_pct, 1)) END WHERE id = 1;
END $$;

CREATE OR REPLACE FUNCTION public.finance_usable_cash() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pctj jsonb; d date; bal numeric; r_in numeric := 0; r_out numeric := 0; ap numeric := 0; ap_n int := 0; fx numeric := 0; pay numeric := 0; ref numeric := 0; unv numeric := 0; cash numeric := 0; jobs jsonb; res numeric;
 used uuid[] := '{}'; hit uuid; x record; got jsonb := '{}'; un jsonb := '{}'; rf jsonb := '{}'; k text; v numeric; y record;
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能看' USING ERRCODE = '42501'; END IF;
 SELECT cost_pct INTO pctj FROM finance_rules WHERE id = 1;
 pctj := '{"reno":70,"order":70}'::jsonb || coalesce(pctj, '{}');

 -- d = 流水最后一笔的日期。那一天可能还没完，所以当天付的要到总账里找过才知道扣了没有
 SELECT coalesce(sum(CASE direction WHEN 'in' THEN amount ELSE -amount END), 0),
        max(entry_date) FILTER (WHERE account_name ~* 'uob' AND (btrim(coalesce(source_file, '')) <> '' OR cardinality(stmt_keys) > 0))
   INTO bal, d FROM company_ledger_entries WHERE status <> 'void' AND currency = 'MYR' AND account_name !~ '垫付' AND btrim(account_name) <> '';
 IF d IS NULL THEN RETURN jsonb_build_object('ready', false); END IF;

 -- 付出去的：先到总账找同金额、日期相近、还没连到别的请款的那一笔。找到 = 余额已经少了；一笔总账只抵一次。
 -- 请款往回看 120 天，让旧款先占住自己的流水，免得被新请款抢走。现金退的不从银行扣
 -- 找不到：付款日在流水最后一天或之后才扣（更早的流水是完整的，没有就是从别的户口付、或几笔合并付）
 FOR x IN
  SELECT 'exp' t, e.amount, e.paid_on dt, least(coalesce(e.spent_on, e.paid_on), e.paid_on) - 5 lo, e.paid_on + 5 hi, NULL::uuid job, false c FROM renovation_expenses e
   WHERE e.status = 'paid' AND e.currency = 'MYR' AND e.paid_on > d - 120 AND coalesce(e.paid_account, '') !~ '垫付|国内|支付宝|微信|人民币'
    AND NOT (coalesce(btrim(e.paid_account), '') = '' AND coalesce(nullif(e.orig_currency, ''), 'MYR') <> 'MYR')
    AND NOT EXISTS (SELECT 1 FROM company_ledger_entries l WHERE l.expense_id = e.id AND l.status <> 'void')
  UNION ALL SELECT 'refund', r.amount, r.paid_on, r.paid_on - 5, r.paid_on + 5, r.project_id, coalesce(r.method = 'cash', false) FROM renovation_payments r WHERE r.voided_at IS NULL AND r.kind <> 'receipt' AND r.paid_on > d - 15
  UNION ALL SELECT 'refund', i.amount, i.paid_on, i.paid_on - 5, i.paid_on + 5, i.order_id, coalesce(i.method = 'cash', false) FROM order_finance_items i WHERE i.voided_at IS NULL AND i.kind = 'refund' AND i.currency = 'MYR' AND i.paid_on > d - 15
  ORDER BY 3, 2
 LOOP
  SELECT l.id INTO hit FROM company_ledger_entries l WHERE l.status <> 'void' AND l.currency = 'MYR' AND l.direction = 'out' AND l.account_name !~ '垫付' AND l.amount = x.amount
    AND l.entry_date BETWEEN x.lo AND x.hi AND NOT l.id = ANY (used) AND l.asset_id IS NULL AND btrim(coalesce(l.pair_key, '')) = ''
    AND l.expense_id IS NULL AND CASE x.t WHEN 'exp' THEN l.entry_kind IN ('unclassified', 'operating_expense') ELSE coalesce(l.income_project_id, l.income_order_id, x.job) = x.job END
   ORDER BY abs(l.entry_date - x.dt), l.id LIMIT 1;
  IF hit IS NOT NULL THEN used := used || hit; ELSIF x.dt >= d AND NOT x.c THEN r_out := r_out + x.amount; END IF;
 END LOOP;

 -- 已批准还没点「已付」的：银行其实已经扣了（总账里还没归的那笔）就不再扣
 FOR x IN SELECT e.amount, e.spent_on, coalesce(nullif(e.orig_currency, ''), 'MYR') <> 'MYR' f FROM renovation_expenses e WHERE e.status = 'approved' AND e.currency = 'MYR' ORDER BY e.spent_on, e.amount LOOP
  SELECT l.id INTO hit FROM company_ledger_entries l WHERE l.status = 'review' AND l.currency = 'MYR' AND l.direction = 'out' AND l.account_name !~ '垫付' AND l.amount = x.amount
    AND l.entry_date BETWEEN x.spent_on - 5 AND x.spent_on + 60 AND NOT l.id = ANY (used) AND l.expense_id IS NULL AND l.asset_id IS NULL AND btrim(coalesce(l.pair_key, '')) = '' AND l.entry_kind IN ('unclassified', 'operating_expense')
   ORDER BY abs(l.entry_date - x.spent_on), l.id LIMIT 1;
  IF hit IS NOT NULL THEN used := used || hit; ELSE ap := ap + x.amount; ap_n := ap_n + 1; IF x.f THEN fx := fx + x.amount; END IF; END IF;
 END LOOP;

 -- 工资：先找整批转账的总数，没有再逐个人找；流水上找不到的才扣（发了的看发放日，批了没发的一律扣）。
 -- 社保和税（员工份＋公司份）没有「已交」记录，留到流水过了下个月 15 号（缴款期限）为止
 FOR x IN SELECT r.id, r.month, r.status = 'paid' done, CASE WHEN r.status = 'paid' THEN r.paid_on ELSE (r.approved_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date END dt, sum(l.net) net,
    sum(l.epf_ee + l.epf_er + l.socso_ee + l.socso_er + l.eis_ee + l.eis_er + l.pcb) tax
   FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id WHERE r.status = 'paid' OR r.approved_at IS NOT NULL GROUP BY r.id, r.month, r.status, r.paid_on, r.approved_at ORDER BY 4, 2 LOOP
  IF NOT x.done OR d < (to_date(x.month || '-01', 'YYYY-MM-DD') + interval '1 month 14 days')::date THEN pay := pay + x.tax; END IF;
  CONTINUE WHEN x.done AND x.dt <= d - 15;
  FOR y IN SELECT 0 o, x.net amount UNION ALL SELECT 1, l.net FROM payroll_lines l WHERE l.run_id = x.id AND l.net > 0 ORDER BY 1, 2 LOOP
   SELECT l.id INTO hit FROM company_ledger_entries l WHERE l.status <> 'void' AND l.currency = 'MYR' AND l.direction = 'out' AND l.account_name !~ '垫付' AND l.amount = y.amount
     AND l.entry_date BETWEEN x.dt - CASE WHEN x.done THEN 5 ELSE 0 END AND x.dt + CASE WHEN x.done THEN 5 ELSE 25 END AND NOT l.id = ANY (used) AND l.asset_id IS NULL AND btrim(coalesce(l.pair_key, '')) = ''
     AND l.entry_kind IN ('unclassified', 'operating_expense') AND (l.expense_id IS NULL OR EXISTS (SELECT 1 FROM renovation_expenses e WHERE e.id = l.expense_id AND e.source IN ('ledger', 'bank')))
    ORDER BY abs(l.entry_date - x.dt), l.id LIMIT 1;
   IF hit IS NOT NULL THEN used := used || hit; EXIT WHEN y.o = 0;
   ELSIF y.o = 1 AND NOT x.done THEN pay := pay + y.amount;
   ELSIF y.o = 1 AND x.dt >= d THEN r_out := r_out + y.amount; END IF;
  END LOOP;
 END LOOP;

 -- 客户付来的：商品单按财务对账那一笔（一笔转账可能抵两期）；最早没有逐笔记录、只标「已付清」的旧单按整张金额
 FOR x IN
  SELECT r.project_id job, r.amount, r.paid_on dt, coalesce(r.reconcile_status = 'ok', false) ok, coalesce(r.method = 'cash', false) c, coalesce(r.method IN ('hitpay', 'card', 'ewallet'), false) fee FROM renovation_payments r WHERE r.voided_at IS NULL AND r.kind = 'receipt'
  UNION ALL SELECT i.order_id, i.amount, i.paid_on, coalesce(i.reconcile_status = 'ok', false), coalesce(i.method = 'cash', false), coalesce(i.method IN ('hitpay', 'card', 'ewallet'), false) FROM order_finance_items i WHERE i.voided_at IS NULL AND i.kind = 'receipt' AND i.currency = 'MYR' AND i.order_id IS NOT NULL
  UNION ALL SELECT p.order_id, p.amount, (p.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, false, coalesce(p.method = 'cash', false), coalesce(p.method IN ('hitpay', 'card', 'ewallet'), false) FROM order_payments p JOIN orders o ON o.id = p.order_id
   WHERE upper(coalesce(nullif(o.currency, ''), 'MYR')) = 'MYR' AND NOT EXISTS (SELECT 1 FROM order_finance_items i WHERE i.voided_at IS NULL AND i.kind = 'receipt' AND p.id = ANY (i.payment_ids))
  UNION ALL SELECT o.id, o.amount, NULL, true, false, false FROM orders o WHERE o.payment_status = 'paid' AND NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id)
  ORDER BY 3 NULLS FIRST, 2
 LOOP
  k := x.job::text; hit := NULL;
  IF x.dt > d - 15 THEN
   SELECT l.id INTO hit FROM company_ledger_entries l WHERE l.status <> 'void' AND l.currency = 'MYR' AND l.direction = 'in' AND l.account_name !~ '垫付' AND l.amount = x.amount AND l.entry_date BETWEEN x.dt - 5 AND x.dt + 5
     AND NOT l.id = ANY (used) AND coalesce(l.income_project_id, l.income_order_id, x.job) = x.job AND l.entry_kind IN ('unclassified', 'income')
    ORDER BY (coalesce(l.income_project_id, l.income_order_id) IS NULL), abs(l.entry_date - x.dt), l.id LIMIT 1;
  END IF;
  IF hit IS NOT NULL THEN used := used || hit;
  ELSIF x.c THEN IF x.dt > d THEN cash := cash + x.amount; END IF;             -- 现金：存进银行才算，但成本照留
  ELSIF x.ok AND (x.dt > d OR (x.dt = d AND NOT x.fee)) THEN r_in := r_in + x.amount;
  ELSIF x.fee AND x.dt <= d THEN NULL;                                         -- HitPay、刷卡扣了手续费，金额对不上：当作已在余额里，成本照留
  ELSIF x.dt > d - 5 AND NOT x.ok THEN                                         -- 没查到账、流水上也没有：当作还没收到
   unv := unv + x.amount; un := un || jsonb_build_object(k, coalesce((un ->> k)::numeric, 0) + x.amount); CONTINUE;
  END IF;
  got := got || jsonb_build_object(k, coalesce((got ->> k)::numeric, 0) + x.amount);
 END LOOP;
 -- 已经退掉的
 FOR x IN SELECT r.project_id job, r.amount FROM renovation_payments r WHERE r.voided_at IS NULL AND r.kind <> 'receipt'
  UNION ALL SELECT i.order_id, i.amount FROM order_finance_items i WHERE i.voided_at IS NULL AND i.kind = 'refund' AND i.currency = 'MYR' AND i.order_id IS NOT NULL LOOP
  k := x.job::text; got := got || jsonb_build_object(k, coalesce((got ->> k)::numeric, 0) - x.amount);
 END LOOP;
 -- 等着退的（还没批的也先留着）；那张单还没查到账的钱本来就没算进来，先抵掉
 -- 批了的先看银行是不是已经退出去、只是还没点
 FOR x IN SELECT coalesce(f.project_id, f.order_id) jid, coalesce(f.project_id, f.order_id)::text job, coalesce(f.approved, f.due) amount, (f.approved_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date ad
   FROM order_finance_refunds f WHERE f.status = 'open' AND f.currency = 'MYR' ORDER BY f.approved_at NULLS LAST, 3 LOOP
  IF x.job IS NOT NULL THEN rf := rf || jsonb_build_object(x.job, coalesce((rf ->> x.job)::numeric, 0) + x.amount); END IF;
  hit := NULL;
  IF x.ad IS NOT NULL THEN
   SELECT l.id INTO hit FROM company_ledger_entries l WHERE l.status = 'review' AND l.currency = 'MYR' AND l.direction = 'out' AND l.account_name !~ '垫付' AND l.amount = x.amount AND l.entry_date BETWEEN x.ad AND x.ad + 60
     AND NOT l.id = ANY (used) AND l.expense_id IS NULL AND l.asset_id IS NULL AND btrim(coalesce(l.pair_key, '')) = '' AND coalesce(l.income_project_id, l.income_order_id, x.jid) IS NOT DISTINCT FROM x.jid ORDER BY l.entry_date, l.id LIMIT 1;
  END IF;
  IF hit IS NOT NULL THEN used := used || hit; CONTINUE; END IF;
  v := least(x.amount, coalesce((un ->> x.job)::numeric, 0)); ref := ref + x.amount - v;
  IF v > 0 THEN un := un || jsonb_build_object(x.job, (un ->> x.job)::numeric - v); rf := rf || jsonb_build_object(x.job, (rf ->> x.job)::numeric - v); END IF;
 END LOOP;

 WITH job AS (
  SELECT 'reno' k, p.id, p.contract_no no, p.customer_name nm FROM renovation_projects p WHERE p.state <> 'accepted'
  UNION ALL
  SELECT 'order', o.id, o.order_no, c.name FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
   WHERE o.status NOT IN ('draft', 'cancelled', 'completed', 'after_sales', 'closed') AND upper(coalesce(nullif(o.currency, ''), 'MYR')) = 'MYR'
 ), j AS (
  SELECT job.*, coalesce((got ->> job.id::text)::numeric, 0) - coalesce((rf ->> job.id::text)::numeric, 0) g,
   coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.status IN ('approved', 'paid') AND e.currency = 'MYR' AND job.id IN (e.order_id, e.project_id)), 0) spent,
   coalesce((pctj ->> job.id::text)::numeric, (pctj ->> job.k)::numeric) pct, pctj ? job.id::text own FROM job
 ), z AS (SELECT j.*, greatest(0, round(g * pct / 100, 2) - spent) keep FROM j WHERE g > 0)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'kind', z.k, 'no', z.no, 'name', coalesce(z.nm, ''), 'got', z.g, 'spent', z.spent, 'pct', z.pct, 'own', z.own, 'keep', z.keep) ORDER BY z.keep DESC, z.no), '[]'), coalesce(sum(z.keep), 0)
  INTO jobs, res FROM z;

 RETURN jsonb_build_object('ready', true, 'as_of', d, 'balance', bal, 'in_after', r_in, 'out_after', r_out, 'cash', bal + r_in - r_out,
  'approved', ap, 'approved_n', ap_n, 'approved_fx', fx, 'payroll', pay, 'refunds', ref, 'reserve', res, 'jobs', jobs, 'unverified', unv, 'cash_hand', cash,
  'pct', jsonb_build_object('reno', pctj -> 'reno', 'order', pctj -> 'order'), 'usable', bal + r_in - r_out - ap - pay - ref - res);
END $$;

REVOKE ALL ON FUNCTION public.finance_usable_cash(), public.finance_cost_pct_set(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_usable_cash(), public.finance_cost_pct_set(text, numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
