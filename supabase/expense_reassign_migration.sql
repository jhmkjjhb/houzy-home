-- 财务改请款归属（2026-12-04）
-- 财务可以把一笔请款（待批准 / 待付款 / 已付款都行）改到另一张整装单、另一个子订单、另一张普通订单，或改成门店开销。
-- 必须写原因；每次改动记在这笔请款的 moves 里（什么时候、谁改的、从哪到哪、原因），不能删。
-- 金额、单据、付款信息都不变，只改「这笔钱算在哪」。币种不同的订单不能互相改（例如马币的钱不能挂到新币订单）。
-- 依赖 renovation_expenses_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS moves jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public._expense_where(p_project uuid, p_wo uuid, p_order uuid, p_store uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT CASE
  WHEN p_project IS NOT NULL THEN '整装 ' || coalesce((SELECT contract_no || ' · ' || customer_name FROM renovation_projects WHERE id = p_project), '?')
   || ' · ' || coalesce((SELECT group_name FROM renovation_work_orders WHERE id = p_wo), '整单公共')
  WHEN p_order IS NOT NULL THEN '订单 ' || coalesce((SELECT order_no FROM orders WHERE id = p_order), '?')
  ELSE coalesce((SELECT name FROM stores WHERE id = p_store), '?') || ' · 门店开销' END;
$$;
REVOKE ALL ON FUNCTION public._expense_where(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- p_data: {project_id [+ work_order_id] | order_id | store_id, category, reason}
CREATE OR REPLACE FUNCTION public.renovation_expense_reassign(p_id uuid, p_data jsonb)
RETURNS public.renovation_expenses LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE; p renovation_projects%ROWTYPE; w renovation_work_orders%ROWTYPE; o orders%ROWTYPE;
 v_store uuid; v_cur text; v_cat text := nullif(p_data->>'category', ''); v_reason text := btrim(coalesce(p_data->>'reason', ''));
 v_from text; v_to text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能改请款归属'; END IF;
 IF v_reason = '' THEN RAISE EXCEPTION '请写改的原因'; END IF;
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这笔请款'; END IF;
 IF e.status NOT IN ('pending', 'approved', 'paid') THEN RAISE EXCEPTION '已退回或已作废的请款不用改'; END IF;
 v_from := _expense_where(e.project_id, e.work_order_id, e.order_id, e.store_id);
 IF coalesce(p_data->>'project_id', '') <> '' THEN
  SELECT * INTO p FROM renovation_projects WHERE id = (p_data->>'project_id')::uuid;
  IF p.id IS NULL OR NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '这张整装单还没确认合同，不能记支出'; END IF;
  IF coalesce(p_data->>'work_order_id', '') <> '' THEN
   SELECT * INTO w FROM renovation_work_orders WHERE id = (p_data->>'work_order_id')::uuid AND project_id = p.id AND cancelled_at IS NULL;
   IF w.id IS NULL THEN RAISE EXCEPTION '子订单不存在或已作废'; END IF;
  END IF;
  v_store := p.store_id; v_cur := 'MYR';
  v_cat := coalesce(v_cat, nullif(e.category, 'overhead'));
  IF v_cat IS NULL OR v_cat = 'overhead' THEN RAISE EXCEPTION '挂到整装单要选费用类别（材料、工人、外包等）'; END IF;
 ELSIF coalesce(p_data->>'order_id', '') <> '' THEN
  SELECT * INTO o FROM orders WHERE id = (p_data->>'order_id')::uuid;
  IF o.id IS NULL OR o.status = 'cancelled' THEN RAISE EXCEPTION '订单不存在或已取消'; END IF;
  v_store := o.store_id; v_cur := upper(coalesce(nullif(to_jsonb(o)->>'currency', ''), 'MYR'));
  v_cat := coalesce(v_cat, nullif(e.category, 'overhead'));
  IF v_cat IS NULL OR v_cat = 'overhead' THEN RAISE EXCEPTION '挂到订单要选费用类别（材料、运输、佣金等）'; END IF;
 ELSIF coalesce(p_data->>'store_id', '') <> '' THEN
  v_store := (p_data->>'store_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM stores WHERE id = v_store) THEN RAISE EXCEPTION '门店不存在'; END IF;
  -- 国内公司（隐藏门店）只记人民币；马来西亚 / 新加坡门店是马币或新币
  v_cur := CASE WHEN (SELECT is_entity FROM stores WHERE id = v_store) THEN 'CNY' WHEN e.currency IN ('MYR', 'SGD') THEN e.currency ELSE 'MYR' END; v_cat := 'overhead';
 ELSE RAISE EXCEPTION '请选改到哪里';
 END IF;
 IF v_cat NOT IN ('material', 'labour', 'subcontract', 'transport', 'misc', 'commission', 'overhead') THEN RAISE EXCEPTION '费用类别不对'; END IF;
 IF v_cur <> e.currency THEN RAISE EXCEPTION '币种不同（这笔是 %，目标是 %），不能改过去', e.currency, v_cur; END IF;
 v_to := _expense_where(p.id, w.id, o.id, v_store);
 IF v_to = v_from AND v_cat = e.category THEN RAISE EXCEPTION '没有改动'; END IF;
 UPDATE renovation_expenses SET project_id = p.id, work_order_id = w.id, order_id = o.id, store_id = v_store, category = v_cat,
  moves = moves || jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'by_name', (SELECT name FROM profiles WHERE id = auth.uid()),
   'from', v_from, 'to', v_to, 'from_category', e.category, 'to_category', v_cat, 'reason', left(v_reason, 300)))
  WHERE id = e.id RETURNING * INTO e;
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_reassign(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_reassign(uuid, jsonb) TO authenticated;
COMMIT;
