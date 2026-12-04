-- 从银行流水直接记支出并归属（2026-12-04）
-- 付款对账上传流水后，「银行有、系统没有」的支取，财务点「归到…」选整装单 / 子订单 / 普通订单 / 门店开销，
-- 直接记成一笔「已付款 + 已对上银行」的支出，算进那一单的成本。银行流水本身就是凭证，可以不传单据照片。
-- 同一笔流水只能归一次（按流水编号去重）。只有财务能做。依赖 renovation_expenses_migration.sql、expense_bank_reconcile_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'request' CHECK (source IN ('request', 'bank'));
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS bank_key text;
CREATE UNIQUE INDEX IF NOT EXISTS reno_expenses_bank_key ON public.renovation_expenses(bank_key) WHERE bank_key IS NOT NULL;

-- 单据照片：原来必须 1–8 张；银行流水来的可以 0 张
DO $c$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.renovation_expenses'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) ~ 'jsonb_array_length\(docs\)' LOOP
  EXECUTE format('ALTER TABLE public.renovation_expenses DROP CONSTRAINT %I', c.conname);
 END LOOP;
END $c$;
ALTER TABLE public.renovation_expenses DROP CONSTRAINT IF EXISTS reno_expenses_docs;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT reno_expenses_docs CHECK (jsonb_typeof(docs) = 'array' AND jsonb_array_length(docs) <= 8 AND (jsonb_array_length(docs) >= 1 OR source = 'bank'));

-- 这份流水里哪些已经归属过了
CREATE OR REPLACE FUNCTION public.renovation_expense_bank_keys(p_keys text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('key', e.bank_key, 'where',
   CASE WHEN e.project_id IS NOT NULL THEN '整装 ' || p.contract_no || ' · ' || coalesce(w.group_name, '整单公共') WHEN e.order_id IS NOT NULL THEN '订单 ' || o.order_no ELSE s.name || ' · 门店开销' END)), '[]'::jsonb)
 FROM renovation_expenses e JOIN stores s ON s.id = e.store_id LEFT JOIN renovation_projects p ON p.id = e.project_id
  LEFT JOIN renovation_work_orders w ON w.id = e.work_order_id LEFT JOIN orders o ON o.id = e.order_id
 WHERE public._is_finance() AND e.bank_key = ANY(p_keys) AND e.status IN ('paid', 'approved', 'pending');
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_bank_keys(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_bank_keys(text[]) TO authenticated;

-- p_data: {project_id [+ work_order_id] | order_id | store_id, category, payee, amount, paid_on, description, bank_key, note}
CREATE OR REPLACE FUNCTION public.renovation_expense_from_bank(p_data jsonb)
RETURNS public.renovation_expenses LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_from_bank(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_from_bank(jsonb) TO authenticated;
COMMIT;
