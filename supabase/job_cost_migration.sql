-- 每张单的预计成本：开工前先填材料、工人、厂家等大约要花多少，做的时候和实际支出比，超出就提醒
-- 只有店长以上（自己管的门店）和财务看得到、能填；店员、监理看不到。改的时候要写原因，旧数字都留着。
-- 「真正能动用的钱」有预计成本的单，就用预计成本，不再用 70% 估。
-- 要先跑过 finance_usable_cash_migration.sql。可以重复执行；不改任何现有数据。
BEGIN;

CREATE TABLE IF NOT EXISTS public.job_costs (
 job_id uuid PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('reno', 'order')), lines jsonb NOT NULL, total numeric(12,2) NOT NULL CHECK (total > 0),
 set_by uuid, set_at timestamptz NOT NULL DEFAULT now(), history jsonb NOT NULL DEFAULT '[]');
ALTER TABLE public.job_costs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_costs FROM PUBLIC, anon, authenticated;

-- 单上已经花的（已批准 + 已付，同币种）；跟「每单利润」同一个算法
CREATE OR REPLACE FUNCTION public._job_spent(p_job uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(sum(amount), 0) FROM renovation_expenses WHERE p_job IN (project_id, order_id) AND status IN ('approved', 'paid')
$$;

CREATE OR REPLACE FUNCTION public.job_cost_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() AND NOT EXISTS (SELECT 1 FROM stores s WHERE public._expense_manager(s.id)) THEN RAISE EXCEPTION '只有店长以上和财务能看预计成本' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((WITH vis AS (SELECT id FROM stores s WHERE public._is_finance() OR public._expense_manager(s.id)),
  job AS (
   SELECT 'reno' kind, p.id, p.contract_no no, coalesce(p.customer_name, '') nm, 'MYR' cur, p.current_total total, p.state IN ('confirmed', 'executing') open, p.store_id sid
    FROM renovation_projects p WHERE p.store_id IN (SELECT id FROM vis) AND p.state <> 'draft'
   UNION ALL
   SELECT 'order', o.id, o.order_no, coalesce(c.name, ''), upper(coalesce(nullif(o.currency, ''), 'MYR')), o.amount, o.status NOT IN ('draft', 'pending_payment', 'completed', 'after_sales', 'closed'), o.store_id
    FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE o.store_id IN (SELECT id FROM vis) AND o.status <> 'cancelled')
  SELECT jsonb_agg(jsonb_build_object('id', j.id, 'kind', j.kind, 'no', j.no, 'name', j.nm, 'store_id', j.sid, 'currency', j.cur, 'contract', j.total, 'open', j.open, 'spent', public._job_spent(j.id),
    'est', k.total, 'lines', k.lines, 'by', public._push_who(k.set_by), 'at', k.set_at, 'history', coalesce(k.history, '[]')) ORDER BY j.kind DESC, j.no DESC)
  FROM job j LEFT JOIN job_costs k ON k.job_id = j.id WHERE j.open OR k.job_id IS NOT NULL), '[]');
END $$;

CREATE OR REPLACE FUNCTION public.job_cost_save(p_job uuid, p_lines jsonb, p_reason text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_store uuid; v_kind text; v_open boolean; o job_costs; x record; a numeric; l jsonb := '{}'; t numeric := 0; why text := left(btrim(coalesce(p_reason, '')), 300);
BEGIN
 SELECT store_id, 'reno', state <> 'draft' INTO v_store, v_kind, v_open FROM renovation_projects WHERE id = p_job;
 IF NOT FOUND THEN SELECT store_id, 'order', status NOT IN ('draft', 'cancelled') INTO v_store, v_kind, v_open FROM orders WHERE id = p_job; END IF;
 IF v_kind IS NULL OR NOT (public._is_finance() OR public._expense_manager(v_store)) THEN RAISE EXCEPTION '找不到这张单，或你不能填它的预计成本' USING ERRCODE = '42501'; END IF;
 IF NOT v_open THEN RAISE EXCEPTION '草稿或已取消的单不用填预计成本'; END IF;
 IF jsonb_typeof(p_lines) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION '请填预计成本'; END IF;
 FOR x IN SELECT key, btrim(value) v FROM jsonb_each_text(p_lines) LOOP
  IF x.key NOT IN ('material', 'labour', 'subcontract', 'transport', 'misc', 'commission') THEN RAISE EXCEPTION '不认识的成本类别：%', x.key; END IF;
  CONTINUE WHEN coalesce(x.v, '') = '';
  IF x.v !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION '金额没填对：%', x.v; END IF;
  a := x.v::numeric; IF a > 0 THEN l := l || jsonb_build_object(x.key, a); t := t + a; END IF;
 END LOOP;
 IF t <= 0 THEN RAISE EXCEPTION '请至少填一项预计成本'; END IF;
 SELECT * INTO o FROM job_costs WHERE job_id = p_job FOR UPDATE;
 IF FOUND THEN
  IF o.lines = l THEN RETURN; END IF;
  IF why = '' THEN RAISE EXCEPTION '改预计成本要写原因'; END IF;
  UPDATE job_costs SET lines = l, total = t, set_by = auth.uid(), set_at = now(),
   history = history || jsonb_build_array(jsonb_build_object('total', o.total, 'lines', o.lines, 'by', public._push_who(o.set_by), 'at', o.set_at, 'why', why)) WHERE job_id = p_job;
 ELSE
  INSERT INTO job_costs(job_id, kind, lines, total, set_by) VALUES (p_job, v_kind, l, t, auth.uid());
 END IF;
END $$;

-- 批准或付款让一张单第一次超出预计成本：马上提醒店长和老板。提醒失败不能挡住付款
CREATE OR REPLACE FUNCTION public._job_cost_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j uuid := coalesce(NEW.project_id, NEW.order_id); est numeric; now_ numeric; was numeric; nm text; cur text := CASE WHEN NEW.currency = 'MYR' THEN 'RM ' ELSE NEW.currency || ' ' END;
BEGIN
 IF j IS NULL OR NEW.status NOT IN ('approved', 'paid') THEN RETURN NULL; END IF;
 SELECT total INTO est FROM job_costs WHERE job_id = j;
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

-- 「真正能动用的钱」：只多了「有预计成本就用预计成本」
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
  SELECT 'reno' k, p.id, p.contract_no no, p.customer_name nm, p.current_total total FROM renovation_projects p WHERE p.state <> 'accepted'
  UNION ALL
  SELECT 'order', o.id, o.order_no, c.name, o.amount FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
   WHERE o.status NOT IN ('draft', 'cancelled', 'completed', 'after_sales', 'closed') AND upper(coalesce(nullif(o.currency, ''), 'MYR')) = 'MYR'
 ), j AS (
  SELECT job.*, coalesce((got ->> job.id::text)::numeric, 0) - coalesce((rf ->> job.id::text)::numeric, 0) g,
   coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.status IN ('approved', 'paid') AND e.currency = 'MYR' AND job.id IN (e.order_id, e.project_id)), 0) spent,
   -- 填了预计成本：比例 = 预计成本 ÷ 合同价；没填才用老板定的比例
   coalesce(round(c.total / nullif(job.total, 0) * 100, 6), (pctj ->> job.id::text)::numeric, (pctj ->> job.k)::numeric) pct, pctj ? job.id::text own, c.total est
   FROM job LEFT JOIN job_costs c ON c.job_id = job.id
 ), z AS (SELECT j.*, greatest(0, round(g * pct / 100, 2) - spent) keep FROM j WHERE g > 0)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'kind', z.k, 'no', z.no, 'name', coalesce(z.nm, ''), 'got', z.g, 'spent', z.spent, 'pct', round(z.pct, 1), 'own', z.own, 'est', z.est, 'keep', z.keep) ORDER BY z.keep DESC, z.no), '[]'), coalesce(sum(z.keep), 0)
  INTO jobs, res FROM z;

 RETURN jsonb_build_object('ready', true, 'as_of', d, 'balance', bal, 'in_after', r_in, 'out_after', r_out, 'cash', bal + r_in - r_out,
  'approved', ap, 'approved_n', ap_n, 'approved_fx', fx, 'payroll', pay, 'refunds', ref, 'reserve', res, 'jobs', jobs, 'unverified', unv, 'cash_hand', cash,
  'pct', jsonb_build_object('reno', pctj -> 'reno', 'order', pctj -> 'order'), 'usable', bal + r_in - r_out - ap - pay - ref - res);
END $$;

REVOKE ALL ON FUNCTION public._job_spent(uuid), public._job_cost_alert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.job_cost_list(), public.job_cost_save(uuid, jsonb, text), public.finance_usable_cash() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.job_cost_list(), public.job_cost_save(uuid, jsonb, text), public.finance_usable_cash() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
