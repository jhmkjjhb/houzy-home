-- 每家店一个固定成本比例：预计成本 = 合同价 × 该店比例，不用逐张单填；加减项改了合同价，预计成本自动跟着变
-- 只有总经理 / 管理员能改比例（没设的店先用 70%）；店长以上和财务看得到预计成本，店员、监理看不到。
-- 取代之前「逐张单填预计成本」：那张表是空的才会删掉，里面有资料就停下来，什么都不改。
-- 要先跑过 finance_usable_cash_migration.sql；那一份以后重跑了，这一份也要再跑。可以重复执行；不改订单和账目。
BEGIN;

DO $$ DECLARE n int; BEGIN
 IF to_regclass('public.job_costs') IS NOT NULL THEN
  EXECUTE 'SELECT count(*) FROM public.job_costs' INTO n;
  IF n > 0 THEN RAISE EXCEPTION '已经有 % 张单填过预计成本，先停下来看清楚', n; END IF;
  DROP TABLE public.job_costs;
 END IF;
END $$;
DROP FUNCTION IF EXISTS public.job_cost_save(uuid, jsonb, text);

-- 只留门店的比例（以前按整装 / 商品、按单设的不用了）
ALTER TABLE public.finance_rules ALTER COLUMN cost_pct SET DEFAULT '{}';
UPDATE public.finance_rules r SET cost_pct = coalesce((SELECT jsonb_object_agg(key, value) FROM jsonb_each(r.cost_pct) WHERE key IN (SELECT id::text FROM public.stores)), '{}') WHERE id = 1;

CREATE OR REPLACE FUNCTION public._store_cost_pct(p_store uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce((SELECT (cost_pct ->> p_store::text)::numeric FROM finance_rules WHERE id = 1), 70)
$$;

CREATE OR REPLACE FUNCTION public.finance_cost_pct_set(p_key text, p_pct numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能改成本比例' USING ERRCODE = '42501'; END IF;
 IF p_pct IS NULL OR p_pct <> p_pct OR p_pct < 1 OR p_pct > 200 THEN RAISE EXCEPTION '成本比例请填 1 到 200'; END IF;
 IF NOT EXISTS (SELECT 1 FROM stores WHERE id::text = p_key) THEN RAISE EXCEPTION '找不到这家店'; END IF;
 UPDATE finance_rules SET cost_pct = cost_pct || jsonb_build_object(p_key, round(p_pct, 1)) WHERE id = 1;
END $$;

-- 单上已经花的（已批准 + 已付，同币种）；跟「每单利润」同一个算法
CREATE OR REPLACE FUNCTION public._job_spent(p_job uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(sum(amount), 0) FROM renovation_expenses WHERE p_job IN (project_id, order_id) AND status IN ('approved', 'paid')
$$;

-- 预计成本；合同价是 0 的单没有预计成本
CREATE OR REPLACE FUNCTION public._job_est(p_job uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT round(v * public._store_cost_pct(s) / 100, 2) FROM (SELECT store_id s, current_total v FROM renovation_projects WHERE id = p_job UNION ALL SELECT store_id, amount FROM orders WHERE id = p_job) j WHERE v > 0
$$;

CREATE OR REPLACE FUNCTION public.job_cost_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() AND NOT EXISTS (SELECT 1 FROM stores s WHERE public._expense_manager(s.id)) THEN RAISE EXCEPTION '只有店长以上和财务能看预计成本' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((WITH vis AS (SELECT id FROM stores s WHERE public._is_finance() OR public._expense_manager(s.id)),
  job AS (
   SELECT p.id, p.store_id sid, p.contract_no no, 'MYR' cur, p.current_total total, p.state IN ('confirmed', 'executing') open FROM renovation_projects p WHERE p.store_id IN (SELECT id FROM vis) AND p.state <> 'draft'
   UNION ALL
   SELECT o.id, o.store_id, o.order_no, upper(coalesce(nullif(o.currency, ''), 'MYR')), o.amount, o.status NOT IN ('draft', 'pending_payment', 'completed', 'after_sales', 'closed') FROM orders o WHERE o.store_id IN (SELECT id FROM vis) AND o.status <> 'cancelled')
  SELECT jsonb_agg(jsonb_build_object('id', id, 'no', no, 'currency', cur, 'contract', total, 'open', open, 'pct', public._store_cost_pct(sid), 'spent', public._job_spent(id), 'est', public._job_est(id)) ORDER BY no DESC) FROM job), '[]');
END $$;

-- 批准或付款让一张单第一次超出预计成本：马上提醒店长和老板。提醒失败不能挡住付款
CREATE OR REPLACE FUNCTION public._job_cost_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j uuid := coalesce(NEW.project_id, NEW.order_id); est numeric; now_ numeric; was numeric; nm text; cur text := CASE WHEN NEW.currency = 'MYR' THEN 'RM ' ELSE NEW.currency || ' ' END;
BEGIN
 IF j IS NULL OR NEW.status NOT IN ('approved', 'paid') THEN RETURN NULL; END IF;
 est := public._job_est(j);
 IF est IS NULL THEN RETURN NULL; END IF;
 now_ := public._job_spent(j); was := now_ - NEW.amount;
 IF TG_OP = 'UPDATE' THEN IF OLD.status IN ('approved', 'paid') AND coalesce(OLD.project_id, OLD.order_id) = j THEN was := was + OLD.amount; END IF; END IF;
 IF now_ > est AND was <= est THEN
  SELECT contract_no || ' ' || coalesce(customer_name, '') INTO nm FROM renovation_projects WHERE id = j;
  IF nm IS NULL THEN SELECT order_no INTO nm FROM orders WHERE id = j; END IF;
  PERFORM public._push_send(public._push_managers(NEW.store_id), '⚠️ 超出预计成本 ' || coalesce(nm, ''), '已花 ' || cur || to_char(now_, 'FM999,999,990.00') || '，预计 ' || cur || to_char(est, 'FM999,999,990.00') || '，超出 ' || cur || to_char(now_ - est, 'FM999,999,990.00'),
   '/portal/finance.html?tab=profit', 'job-cost-' || j);
 END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS zz_job_cost_alert ON public.renovation_expenses;
CREATE TRIGGER zz_job_cost_alert AFTER INSERT OR UPDATE OF status, amount, project_id, order_id ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._job_cost_alert();

-- 「真正能动用的钱」：每张单按所属门店的比例留成本
CREATE OR REPLACE FUNCTION public.finance_usable_cash() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d date; bal numeric; r_in numeric := 0; r_out numeric := 0; ap numeric := 0; ap_n int := 0; fx numeric := 0; pay numeric := 0; ref numeric := 0; unv numeric := 0; cash numeric := 0; jobs jsonb; res numeric;
 used uuid[] := '{}'; hit uuid; x record; got jsonb := '{}'; un jsonb := '{}'; rf jsonb := '{}'; k text; v numeric; y record;
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能看' USING ERRCODE = '42501'; END IF;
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
  SELECT 'reno' k, p.id, p.contract_no no, p.customer_name nm, p.store_id sid FROM renovation_projects p WHERE p.state <> 'accepted'
  UNION ALL
  SELECT 'order', o.id, o.order_no, c.name, o.store_id FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
   WHERE o.status NOT IN ('draft', 'cancelled', 'completed', 'after_sales', 'closed') AND upper(coalesce(nullif(o.currency, ''), 'MYR')) = 'MYR'
 ), j AS (
  SELECT job.*, coalesce((got ->> job.id::text)::numeric, 0) - coalesce((rf ->> job.id::text)::numeric, 0) g,
   coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.status IN ('approved', 'paid') AND e.currency = 'MYR' AND job.id IN (e.order_id, e.project_id)), 0) spent,
   public._store_cost_pct(job.sid) pct FROM job
 ), z AS (SELECT j.*, greatest(0, round(g * pct / 100, 2) - spent) keep FROM j WHERE g > 0)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'kind', z.k, 'no', z.no, 'name', coalesce(z.nm, ''), 'got', z.g, 'spent', z.spent, 'pct', z.pct, 'keep', z.keep) ORDER BY z.keep DESC, z.no), '[]'), coalesce(sum(z.keep), 0)
  INTO jobs, res FROM z;

 RETURN jsonb_build_object('ready', true, 'as_of', d, 'balance', bal, 'in_after', r_in, 'out_after', r_out, 'cash', bal + r_in - r_out,
  'approved', ap, 'approved_n', ap_n, 'approved_fx', fx, 'payroll', pay, 'refunds', ref, 'reserve', res, 'jobs', jobs, 'unverified', unv, 'cash_hand', cash,
  'stores', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'pct', public._store_cost_pct(s.id)) ORDER BY s.name), '[]') FROM stores s
    WHERE coalesce(to_jsonb(s) ->> 'is_entity', 'false') <> 'true' AND (coalesce(to_jsonb(s) ->> 'active', 'true') <> 'false'
     OR EXISTS (SELECT 1 FROM renovation_projects p WHERE p.store_id = s.id AND p.state <> 'accepted') OR EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id AND o.status NOT IN ('draft', 'cancelled', 'completed', 'after_sales', 'closed')))), 'usable', bal + r_in - r_out - ap - pay - ref - res);
END $$;

REVOKE ALL ON FUNCTION public._store_cost_pct(uuid), public._job_spent(uuid), public._job_est(uuid), public._job_cost_alert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.job_cost_list(), public.finance_cost_pct_set(text, numeric), public.finance_usable_cash() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.job_cost_list(), public.finance_cost_pct_set(text, numeric), public.finance_usable_cash() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
