-- 月底对账与关账（2026-12-26）
-- 1. 每个户口（马币、人民币、个人垫付）填银行实际余额，和总账比，差多少直接显示
-- 2. 该核对的都核对完，老板才能关账；关账后那个月及以前的钱不能再改，要改先由老板重新打开（留记录）
-- 3. 付人民币时带出最近一次实际换汇的汇率
-- 4. 每周一提醒财务：还有几笔没核对、上个月关账了没有
BEGIN;

CREATE TABLE IF NOT EXISTS public.finance_balance_checks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 account_name text NOT NULL, currency text NOT NULL, parts jsonb NOT NULL DEFAULT '{}', actual numeric NOT NULL, system numeric NOT NULL,
 note text NOT NULL DEFAULT '', created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS finance_balance_checks_idx ON public.finance_balance_checks(month, account_name, currency, created_at DESC);
CREATE TABLE IF NOT EXISTS public.finance_closings(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 closed_by uuid, closed_at timestamptz NOT NULL DEFAULT now(), note text NOT NULL DEFAULT '', snapshot jsonb NOT NULL DEFAULT '{}',
 reopened_by uuid, reopened_at timestamptz, reopen_reason text);
CREATE UNIQUE INDEX IF NOT EXISTS finance_closings_one ON public.finance_closings(month) WHERE reopened_at IS NULL;
ALTER TABLE public.finance_balance_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_closings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_balance_checks, public.finance_closings FROM anon, authenticated;

-- 关账关到哪一天（没关过 = NULL）
CREATE OR REPLACE FUNCTION public._finance_locked_through() RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT ((max(month) || '-01')::date + interval '1 month - 1 day')::date FROM finance_closings WHERE reopened_at IS NULL
$$;

-- 某户口到某天为止的总账余额
CREATE OR REPLACE FUNCTION public._ledger_balance(p_account text, p_currency text, p_to date) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT coalesce(sum(CASE direction WHEN 'in' THEN amount ELSE -amount END), 0) FROM company_ledger_entries
 WHERE status <> 'void' AND account_name = p_account AND currency = p_currency AND entry_date <= p_to
$$;

-- 关账后不能改那段时间的钱。只管会让数字变的栏位；对账标记、备注、凭证照样能补
CREATE OR REPLACE FUNCTION public._finance_month_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE k date := public._finance_locked_through(); o jsonb; n jsonb; d date; hit date; x jsonb; f text; cols text[]; dcols text[]; counts boolean;
BEGIN
 IF k IS NULL THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
 IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME = 'order_payments' THEN
  IF o IS NOT NULL THEN o := o || jsonb_build_object('paid_at', (OLD.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date); END IF;
  IF n IS NOT NULL THEN n := n || jsonb_build_object('paid_at', (NEW.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date); END IF;
  dcols := '{paid_at}'; cols := '{order_id,amount,paid_at}';
 ELSIF TG_TABLE_NAME = 'renovation_payments' THEN dcols := '{paid_on}'; cols := '{project_id,kind,amount,paid_on,voided_at}';
 ELSIF TG_TABLE_NAME = 'order_finance_items' THEN
  IF coalesce(n, o)->>'kind' <> 'refund' THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF; -- 收款跟着订单付款走
  dcols := '{paid_on}'; cols := '{amount,currency,paid_on,voided_at}';
 ELSIF TG_TABLE_NAME = 'company_ledger_entries' THEN
  dcols := '{entry_date}'; cols := '{entry_date,amount,currency,direction,account_name,entry_kind}';
  IF o IS NOT NULL THEN o := o || jsonb_build_object('_void', o->>'status' = 'void'); END IF;
  IF n IS NOT NULL THEN n := n || jsonb_build_object('_void', n->>'status' = 'void'); END IF;
  cols := cols || '{_void}'::text[];
 ELSIF TG_TABLE_NAME = 'finance_assets' THEN dcols := '{start_month}'; cols := '{store_id,currency,amount,months,start_month,status}';
 ELSE -- renovation_expenses：成本按单据日期算，付款按付款日期算
  dcols := '{spent_on}'; cols := '{store_id,project_id,order_id,work_order_id,category,amount,currency,spent_on,_counts}';
  IF o IS NOT NULL THEN o := o || jsonb_build_object('_counts', o->>'status' IN ('approved','paid')); END IF;
  IF n IS NOT NULL THEN n := n || jsonb_build_object('_counts', n->>'status' IN ('approved','paid')); END IF;
  -- 付款日期 / 户口落在已关账的月份
  IF n IS NOT NULL AND n->>'status' = 'paid' AND (n->>'paid_on')::date <= k AND (o IS NULL OR o->>'status' <> 'paid' OR o->>'paid_on' IS DISTINCT FROM n->>'paid_on' OR (o->>'paid_account' IS NOT NULL AND o->>'paid_account' IS DISTINCT FROM n->>'paid_account')) THEN hit := (n->>'paid_on')::date;
  ELSIF o IS NOT NULL AND o->>'status' = 'paid' AND (o->>'paid_on')::date <= k AND (n IS NULL OR n->>'status' <> 'paid' OR o->>'paid_on' IS DISTINCT FROM n->>'paid_on') THEN hit := (o->>'paid_on')::date; END IF;
  -- 待批、已退回的不影响数字，改它们不拦；但不能新交一张已关账月份的
  IF TG_OP = 'UPDATE' AND NOT (o->>'_counts')::boolean AND NOT (n->>'_counts')::boolean THEN cols := '{}'; END IF;
 END IF;
 IF hit IS NULL AND TG_OP = 'UPDATE' THEN
  counts := false; FOREACH f IN ARRAY cols LOOP IF o->f IS DISTINCT FROM n->f THEN counts := true; END IF; END LOOP;
  IF NOT counts THEN RETURN NEW; END IF;
 END IF;
 IF hit IS NULL THEN
  FOREACH f IN ARRAY dcols LOOP
   FOREACH x IN ARRAY ARRAY[o, n] LOOP d := (x->>f)::date; IF d IS NOT NULL AND d <= k THEN hit := d; END IF; END LOOP;
  END LOOP;
 END IF;
 IF hit IS NOT NULL THEN
  RAISE EXCEPTION '% 已经关账，不能再改那个月的钱。补记的请用本月日期，并在备注写原来的日期；一定要改旧账，请总经理 / 管理员到「银行核对 → 月底对账」重新打开', to_char(hit, 'YYYY 年 FMMM 月');
 END IF;
 RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['order_payments','renovation_payments','order_finance_items','company_ledger_entries','finance_assets','renovation_expenses'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS zz_finance_month_guard ON public.%I', t);
  EXECUTE format('CREATE TRIGGER zz_finance_month_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public._finance_month_guard()', t);
 END LOOP; END $$;

-- 关账前要清掉的事：到那个月底为止，还有几笔没核对
CREATE OR REPLACE FUNCTION public._finance_close_todo(p_to date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT jsonb_build_object(
  'statement', (SELECT count(*) FROM unnest(public._statement_missing('UOB 马币')) m WHERE (m || '-01')::date <= p_to),
  'receipts', (SELECT count(*) FROM renovation_payments WHERE voided_at IS NULL AND paid_on <= p_to AND reconcile_status IS DISTINCT FROM 'ok')
            + (SELECT count(*) FROM order_finance_items WHERE voided_at IS NULL AND paid_on <= p_to AND reconcile_status IS DISTINCT FROM 'ok'),
  'payments', (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND paid_on <= p_to AND bank_status IS DISTINCT FROM 'ok'),
  'pending', (SELECT count(*) FROM renovation_expenses WHERE status = 'pending' AND spent_on <= p_to),
  'fx_unpaid', (SELECT count(*) FROM renovation_expenses WHERE status = 'approved' AND orig_currency IS NOT NULL AND spent_on <= p_to),
  'ledger', (SELECT count(*) FROM company_ledger_entries WHERE status = 'review' AND (entry_date IS NULL OR entry_date <= p_to)))
$$;

-- 月底对账页要的全部资料
CREATE OR REPLACE FUNCTION public.finance_close_status(p_month text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; m text := coalesce(p_month, to_char(date_trunc('month', today) - interval '1 day', 'YYYY-MM')); e date; k date := public._finance_locked_through();
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能看月底对账' USING ERRCODE = '42501'; END IF;
 IF m !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION '月份不对'; END IF;
 e := ((m || '-01')::date + interval '1 month - 1 day')::date;
 RETURN jsonb_build_object('month', m, 'ended', e < today, 'owner', public._is_owner(), 'closed', coalesce(k >= e, false), 'locked', to_char(k, 'YYYY-MM'),
  'todo', public._finance_close_todo(e),
  'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('account', a.account_name, 'currency', a.currency, 'advance', a.account_name ~ '垫付', 'system', a.sys,
     'actual', c.actual, 'parts', c.parts, 'note', c.note, 'by', public._push_who(c.created_by), 'at', c.created_at, 'stale', c.system IS NOT NULL AND c.system <> a.sys) ORDER BY a.account_name ~ '垫付', a.currency DESC, a.account_name)
    FROM (SELECT account_name, currency, public._ledger_balance(account_name, currency, e) sys FROM company_ledger_entries
          WHERE status <> 'void' AND btrim(account_name) <> '' AND entry_date <= e GROUP BY 1, 2) a
    LEFT JOIN LATERAL (SELECT * FROM finance_balance_checks b WHERE b.month = m AND b.account_name = a.account_name AND b.currency = a.currency ORDER BY b.created_at DESC LIMIT 1) c ON true), '[]'),
  -- 个人垫的钱，公司户口却也记了付出去：同币种同金额、7 天内
  'advance_twice', coalesce((SELECT jsonb_agg(jsonb_build_object('out_id', o.id, 'adv_id', v.id, 'account', o.account_name, 'who', v.account_name, 'currency', o.currency, 'amount', o.amount, 'out_date', o.entry_date, 'adv_date', v.entry_date, 'text', o.description, 'adv_text', v.description) ORDER BY o.entry_date)
    FROM company_ledger_entries v JOIN LATERAL (SELECT * FROM company_ledger_entries c WHERE c.status <> 'void' AND c.direction = 'out' AND c.currency = v.currency AND c.amount = v.amount AND c.account_name !~ '垫付'
       AND abs(c.entry_date - v.entry_date) <= 7 AND coalesce(btrim(c.pair_key), '') = '' ORDER BY abs(c.entry_date - v.entry_date), c.id LIMIT 1) o ON true
    WHERE v.status <> 'void' AND v.direction = 'in' AND v.account_name ~ '垫付' AND v.entry_date <= e AND coalesce(btrim(v.pair_key), '') = ''), '[]'),
  -- 中国采购、还没记运费或清关的整装单（只提醒，不挡关账）
  'landed', coalesce((SELECT jsonb_agg(jsonb_build_object('no', p.contract_no, 'name', p.customer_name, 'goods', x.g) ORDER BY x.g DESC) FROM renovation_projects p
    JOIN (SELECT project_id, sum(amount) FILTER (WHERE category = 'material' AND orig_currency = 'CNY') g, count(*) FILTER (WHERE category = 'transport') t
          FROM renovation_expenses WHERE status IN ('approved', 'paid') AND spent_on <= e AND project_id IS NOT NULL GROUP BY 1) x ON x.project_id = p.id WHERE x.g > 0 AND x.t = 0), '[]'),
  'history', coalesce((SELECT jsonb_agg(h ORDER BY h->>'closed_at' DESC) FROM (SELECT jsonb_build_object('month', month, 'closed_by', public._push_who(closed_by), 'closed_at', closed_at, 'note', note,
     'reopened_by', public._push_who(reopened_by), 'reopened_at', reopened_at, 'reason', reopen_reason) h FROM finance_closings ORDER BY closed_at DESC LIMIT 24) z), '[]'));
END $$;

CREATE OR REPLACE FUNCTION public.finance_balance_check(p_month text, p_account text, p_currency text, p_parts jsonb, p_note text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE e date; s numeric; a numeric := 0; r record;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能对余额' USING ERRCODE = '42501'; END IF;
 IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION '月份不对'; END IF;
 e := ((p_month || '-01')::date + interval '1 month - 1 day')::date;
 IF e >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '这个月还没过完，月底后再对'; END IF;
 IF e <= public._finance_locked_through() THEN RAISE EXCEPTION '这个月已经关账'; END IF;
 IF NOT EXISTS (SELECT 1 FROM company_ledger_entries WHERE account_name = p_account AND currency = p_currency AND status <> 'void') THEN RAISE EXCEPTION '总账里没有这个户口'; END IF;
 IF jsonb_typeof(p_parts) IS DISTINCT FROM 'object' OR p_parts = '{}'::jsonb THEN RAISE EXCEPTION '请填实际余额'; END IF;
 FOR r IN SELECT key, value FROM jsonb_each_text(p_parts) LOOP
  IF r.value IS NULL OR r.value !~ '^-?\d{1,12}(\.\d{1,2})?$' THEN RAISE EXCEPTION '「%」的余额没填对', left(r.key, 20); END IF;
  a := a + r.value::numeric;
 END LOOP;
 s := public._ledger_balance(p_account, p_currency, e);
 IF a <> s AND btrim(coalesce(p_note, '')) = '' THEN RAISE EXCEPTION '和总账差 %，请写差在哪里', to_char(a - s, 'FM999,999,990.00'); END IF;
 INSERT INTO finance_balance_checks(month, account_name, currency, parts, actual, system, note, created_by) VALUES (p_month, p_account, p_currency, p_parts, a, s, left(btrim(coalesce(p_note, '')), 500), auth.uid());
 RETURN jsonb_build_object('actual', a, 'system', s, 'diff', a - s);
END $$;

CREATE OR REPLACE FUNCTION public.finance_month_close(p_month text, p_note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE st jsonb; a jsonb; k text; v text; off text := '';
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能关账' USING ERRCODE = '42501'; END IF;
 IF p_month IS NULL THEN RAISE EXCEPTION '月份不对'; END IF;
 LOCK TABLE finance_closings IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE company_ledger_entries, renovation_expenses, renovation_payments, order_payments, order_finance_items, finance_assets IN SHARE MODE; -- 查完到关好之间，不让别人改钱
 st := public.finance_close_status(p_month);
 IF NOT (st->>'ended')::boolean THEN RAISE EXCEPTION '这个月还没过完'; END IF;
 IF (st->>'closed')::boolean THEN RAISE EXCEPTION '这个月已经关账'; END IF;
 FOR k, v IN SELECT * FROM jsonb_each_text(st->'todo') LOOP IF v::int > 0 THEN RAISE EXCEPTION '还有没核对完的，先清完再关账'; END IF; END LOOP;
 IF jsonb_array_length(st->'accounts') = 0 THEN RAISE EXCEPTION '总账里还没有户口'; END IF;
 FOR a IN SELECT * FROM jsonb_array_elements(st->'accounts') LOOP
  IF a->>'actual' IS NULL OR (a->>'stale')::boolean THEN RAISE EXCEPTION '「%」的余额还没对', a->>'account'; END IF;
  IF (a->>'actual')::numeric <> (a->>'system')::numeric THEN off := off || (a->>'account') || ' '; END IF;
 END LOOP;
 IF off <> '' AND btrim(coalesce(p_note, '')) = '' THEN RAISE EXCEPTION '还有户口对不上（%），要写明为什么接受这个差额才能关账', btrim(off); END IF;
 INSERT INTO finance_closings(month, closed_by, note, snapshot) VALUES (p_month, auth.uid(), left(btrim(coalesce(p_note, '')), 500), st - 'history');
END $$;

CREATE OR REPLACE FUNCTION public.finance_month_reopen(p_month text, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF NOT public._is_owner() THEN RAISE EXCEPTION '只有总经理 / 管理员能重新打开' USING ERRCODE = '42501'; END IF;
 IF btrim(coalesce(p_reason, '')) = '' THEN RAISE EXCEPTION '请写为什么要重新打开'; END IF;
 LOCK TABLE finance_closings IN SHARE ROW EXCLUSIVE MODE;
 IF p_month IS DISTINCT FROM (SELECT max(month) FROM finance_closings WHERE reopened_at IS NULL) THEN RAISE EXCEPTION '只能从最近关账的那个月开始重新打开'; END IF;
 UPDATE finance_closings SET reopened_at = now(), reopened_by = auth.uid(), reopen_reason = left(btrim(p_reason), 500) WHERE month = p_month AND reopened_at IS NULL;
 PERFORM public._push_send(public._push_finance(), '🔓 ' || p_month || ' 重新打开了', '原因：' || left(btrim(p_reason), 200) || '。改完要重新对余额、重新关账', '/portal/finance.html?tab=close', 'close-' || p_month);
END $$;

-- 个人垫的钱：公司户口记了付出去，补一笔同额进账，公司户口才不会变少（欠垫付人的数不变）
CREATE OR REPLACE FUNCTION public.finance_advance_link(p_out uuid, p_adv uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE o company_ledger_entries%ROWTYPE; v company_ledger_entries%ROWTYPE; k text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能操作' USING ERRCODE = '42501'; END IF;
 PERFORM 1 FROM company_ledger_entries WHERE id IN (p_out, p_adv) ORDER BY id FOR UPDATE;
 SELECT * INTO o FROM company_ledger_entries WHERE id = p_out; SELECT * INTO v FROM company_ledger_entries WHERE id = p_adv;
 IF o.id IS NULL OR v.id IS NULL OR o.status = 'void' OR v.status = 'void' OR o.direction <> 'out' OR v.direction <> 'in' OR o.account_name ~ '垫付' OR v.account_name !~ '垫付'
  OR o.currency <> v.currency OR o.amount <> v.amount OR abs(o.entry_date - v.entry_date) > 7 THEN RAISE EXCEPTION '这两笔对不上，请刷新'; END IF;
 IF btrim(coalesce(o.pair_key, '')) <> '' OR btrim(coalesce(v.pair_key, '')) <> '' THEN RAISE EXCEPTION '这笔已经处理过了'; END IF;
 k := 'ADV-' || to_char(o.entry_date, 'YYYYMMDD') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
 INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, status)
  VALUES (o.entry_date, o.currency, o.account_name, 'in', 'transfer', o.amount, '个人垫付代付：' || left(coalesce(o.description, ''), 200), v.account_name, k, 'manual:' || gen_random_uuid(), '这笔由个人垫付，不是从公司户口出的，补同额进账抵回', 'confirmed');
 UPDATE company_ledger_entries SET pair_key = k, review_note = left(concat_ws(' · ', nullif(review_note, ''), '核对：这笔由个人垫付'), 1000) WHERE id IN (p_out, p_adv);
END $$;

-- 垫付页的「公司账上还剩」：个人垫付的账户不是公司的钱，不加进来（只改这一处）
CREATE OR REPLACE FUNCTION public.finance_advances()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能看' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object(
  'items', coalesce((SELECT jsonb_agg(x ORDER BY x->>'date' DESC) FROM (
    SELECT jsonb_build_object('src', 'expense', 'id', e.id, 'date', e.paid_on, 'who', coalesce(nullif(e.advanced_by, ''), '未写是谁'), 'kind', 'advance',
      'currency', coalesce(e.orig_currency, e.currency), 'amount', coalesce(e.orig_amount, e.amount),
      'what', '付给 ' || e.payee || ' · ' || CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE '门店开销' END) x
     FROM renovation_expenses e LEFT JOIN renovation_projects p ON p.id = e.project_id LEFT JOIN orders o ON o.id = e.order_id
     WHERE e.status = 'paid' AND e.paid_account = '个人垫付' AND e.source <> 'ledger'
    UNION ALL
    SELECT jsonb_build_object('src', 'ledger', 'id', g.id, 'date', g.entry_date, 'who', coalesce(nullif(g.counterparty, ''), nullif(g.account_name, ''), '未写是谁'),
      'kind', CASE WHEN g.entry_kind = 'owner_repayment' THEN 'repay' ELSE 'advance' END, 'currency', g.currency, 'amount', g.amount,
      'what', coalesce(g.description, '') || CASE WHEN g.status = 'review' THEN '（总账待核对）' ELSE '' END)
     FROM company_ledger_entries g
     WHERE g.status <> 'void' AND ((g.entry_kind = 'owner_advance' AND g.direction = 'in') OR (g.entry_kind = 'owner_repayment' AND g.direction = 'out'))) q), '[]'::jsonb),
  'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'net', net, 'net_confirmed', net_c) ORDER BY currency) FROM (
    SELECT currency, sum(CASE WHEN direction = 'in' THEN amount ELSE -amount END) net,
     sum(CASE WHEN status = 'confirmed' THEN CASE WHEN direction = 'in' THEN amount ELSE -amount END ELSE 0 END) net_c
    FROM company_ledger_entries WHERE status <> 'void' AND account_name !~ '垫付' GROUP BY currency) b), '[]'::jsonb));
END $function$;

-- 最近一次实际换汇：1 马币换了几人民币（先看配成一对的；没配对的，只认 7 天内、比例合理、而且只有一种配法的）
CREATE OR REPLACE FUNCTION public.finance_fx_latest(p_on date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t date := coalesce(p_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
BEGIN
 IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND active AND role NOT IN ('customer', 'supplier', 'logistics')) THEN RAISE EXCEPTION '没有权限' USING ERRCODE = '42501'; END IF;
 RETURN (WITH f AS (SELECT id, entry_date d, currency c, direction w, amount a, nullif(btrim(pair_key), '') p FROM company_ledger_entries WHERE status <> 'void' AND entry_kind = 'fx_exchange' AND entry_date <= t),
  pr AS (SELECT m.id mid, n.id nid, greatest(m.d, n.d) d, n.a / m.a r, m.p IS NOT NULL paired FROM f m JOIN f n ON m.c = 'MYR' AND n.c = 'CNY' AND m.w <> n.w
          AND ((m.p IS NOT NULL AND m.p = n.p) OR (m.p IS NULL AND n.p IS NULL AND abs(m.d - n.d) <= 7)) WHERE n.a / m.a BETWEEN 1.3 AND 2.2),
  ok AS (SELECT * FROM pr x WHERE paired OR NOT EXISTS (SELECT 1 FROM pr y WHERE NOT y.paired AND (y.mid, y.nid) <> (x.mid, x.nid) AND (y.mid = x.mid OR y.nid = x.nid)))
  SELECT jsonb_build_object('rate', round(r, 4), 'date', d, 'paired', paired) FROM ok ORDER BY d DESC, paired DESC LIMIT 1);
END $$;

-- 每周一早上 9 点：没做完才提醒
CREATE OR REPLACE FUNCTION public._push_finance_weekly() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; last date := (date_trunc('month', today) - interval '1 day')::date; t jsonb := public._finance_close_todo(today); s text; l int := (t->>'ledger')::int;
BEGIN
 s := concat_ws('，', CASE WHEN (t->>'receipts')::int > 0 THEN (t->>'receipts') || ' 笔收款要查到账' END, CASE WHEN (t->>'payments')::int > 0 THEN (t->>'payments') || ' 笔付款要对银行' END,
  CASE WHEN l > 0 THEN '总账 ' || l || ' 笔待确认' END, CASE WHEN coalesce(public._finance_locked_through() < last, true) THEN to_char(last, 'FMMM') || ' 月还没关账' END);
 IF s = '' THEN RETURN; END IF;
 PERFORM public._push_send(public._push_finance(), '🏦 本周银行核对', s || '。先查收款，再对付款，最后清总账和对余额', '/portal/finance.html', 'finance-weekly-' || to_char(today, 'YYYYMMDD'));
END $$;

REVOKE ALL ON FUNCTION public._finance_locked_through(), public._ledger_balance(text,text,date), public._finance_month_guard(), public._finance_close_todo(date), public._push_finance_weekly() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finance_close_status(text), public.finance_balance_check(text,text,text,jsonb,text), public.finance_month_close(text,text), public.finance_month_reopen(text,text), public.finance_advance_link(uuid,uuid), public.finance_fx_latest(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_close_status(text), public.finance_balance_check(text,text,text,jsonb,text), public.finance_month_close(text,text), public.finance_month_reopen(text,text), public.finance_advance_link(uuid,uuid), public.finance_fx_latest(date) TO authenticated;
SELECT cron.schedule('finance-weekly-check', '0 1 * * 1', 'SELECT public._push_finance_weekly()');
NOTIFY pgrst, 'reload schema';
COMMIT;
