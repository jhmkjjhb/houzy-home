-- refund_approval_migration.sql  (2026-12-26，用户确认)
-- 付出去的钱都要先批准、再同步给财务，财务才能付：
--   退款（商品单 + 整装）：门店申请或系统自动算出 → 店长及以上批准（退多少、退到哪里、不退的写原因）→ 财务才看得到并付款 → 填参考号 → 对银行流水。
--     批准的退款金额超过 finance_rules.refund_owner_over（先定 5000）要总经理 / 管理员批。待退金额后来变了，要重新批。
--   财务「记支付」只剩总经理 / 管理员能用；财务自己提交的请款不再自动批准；批准后金额被改大超过 5% 要重新批；工资要总经理 / 管理员批准才能标记已发。
--   银行流水 / 公司总账补记的支出（钱已经扣走）：照样能记，但上线后付的要店长补批。
-- 收款：finance_receipt_check 给出「门店登记收了多少、财务确认银行到账多少」。
-- 依赖：order_finance_recon_migration.sql。可重复运行。运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

CREATE TABLE IF NOT EXISTS public.finance_rules (id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1), refund_owner_over numeric NOT NULL DEFAULT 5000);
INSERT INTO public.finance_rules(id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.finance_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_rules FROM PUBLIC, anon, authenticated;

ALTER TABLE public.order_finance_refunds
 ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.renovation_projects(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS installment integer, ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS approved numeric, ADD COLUMN IF NOT EXISTS approved_by uuid, ADD COLUMN IF NOT EXISTS approved_at timestamptz,
 ADD COLUMN IF NOT EXISTS payee text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS returned_note text NOT NULL DEFAULT '';
ALTER TABLE public.order_finance_refunds DROP CONSTRAINT IF EXISTS order_finance_refunds_reason_check;
ALTER TABLE public.order_finance_refunds ADD CONSTRAINT order_finance_refunds_reason_check CHECK (reason IN ('cancelled','overpaid','deleted','reno'));
CREATE UNIQUE INDEX IF NOT EXISTS order_finance_refunds_open_project ON public.order_finance_refunds(project_id) WHERE status = 'open';

ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS late_review text CHECK (late_review IN ('wait','ok','bad')),
 ADD COLUMN IF NOT EXISTS late_note text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS late_by uuid, ADD COLUMN IF NOT EXISTS late_at timestamptz;
ALTER TABLE public.payroll_runs ADD COLUMN IF NOT EXISTS submitted_at timestamptz, ADD COLUMN IF NOT EXISTS submitted_by uuid,
 ADD COLUMN IF NOT EXISTS approved_at timestamptz, ADD COLUMN IF NOT EXISTS approved_by uuid;

-- 总经理 / 管理员
CREATE OR REPLACE FUNCTION public._is_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND active AND role IN ('general_manager','admin','superadmin'));
$$;
CREATE OR REPLACE FUNCTION public._push_owners() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(array_agg(id), '{}') FROM profiles WHERE active AND role IN ('general_manager','admin','superadmin');
$$;

-- 待退金额变了：之前的批准作废，要重新批
CREATE OR REPLACE FUNCTION public._order_finance_refund_sync(p_order uuid, p_legacy_paid numeric DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o orders%ROWTYPE; got numeric; v_due numeric;
BEGIN
 SELECT * INTO o FROM orders WHERE id = p_order; IF NOT FOUND THEN RETURN; END IF;
 -- 老订单只标了「已付清」、没有逐笔记录的，按订单金额算已收
 SELECT coalesce(sum(amount), CASE WHEN o.payment_status = 'paid' THEN p_legacy_paid END, 0) INTO got FROM order_payments WHERE order_id = p_order;
 v_due := got - coalesce((SELECT sum(amount) FROM order_finance_items WHERE order_id = p_order AND kind = 'refund' AND voided_at IS NULL),0)
  - coalesce((SELECT sum(kept) FROM order_finance_refunds WHERE order_id = p_order AND status = 'done'),0)
  - CASE WHEN o.status = 'cancelled' THEN 0 ELSE o.amount END;
 IF v_due >= 0.01 THEN
  INSERT INTO order_finance_refunds(order_id, order_no, customer_name, store_id, currency, reason, due, created_by)
  VALUES (o.id, coalesce(o.order_no,''), coalesce((SELECT name FROM customers WHERE id = o.customer_id),''), o.store_id, upper(coalesce(nullif(o.currency,''),'MYR')),
   CASE WHEN o.status = 'cancelled' THEN 'cancelled' ELSE 'overpaid' END, v_due, auth.uid())
  ON CONFLICT (order_id) WHERE status = 'open' DO UPDATE SET due = EXCLUDED.due, reason = EXCLUDED.reason, currency = EXCLUDED.currency,
   returned_note = CASE WHEN order_finance_refunds.approved_at IS NOT NULL AND (order_finance_refunds.due, order_finance_refunds.currency) IS DISTINCT FROM (EXCLUDED.due, EXCLUDED.currency)
    THEN '批准后订单又变了，待退 ' || to_char(order_finance_refunds.due,'FM999999990.00') || ' → ' || to_char(EXCLUDED.due,'FM999999990.00') || '，要重新批准' ELSE order_finance_refunds.returned_note END,
   approved = CASE WHEN (order_finance_refunds.due, order_finance_refunds.currency) = (EXCLUDED.due, EXCLUDED.currency) THEN order_finance_refunds.approved END,
   approved_by = CASE WHEN (order_finance_refunds.due, order_finance_refunds.currency) = (EXCLUDED.due, EXCLUDED.currency) THEN order_finance_refunds.approved_by END,
   approved_at = CASE WHEN (order_finance_refunds.due, order_finance_refunds.currency) = (EXCLUDED.due, EXCLUDED.currency) THEN order_finance_refunds.approved_at END;
 ELSE
  UPDATE order_finance_refunds SET status = 'withdrawn', handled_at = now() WHERE order_id = p_order AND status = 'open';
 END IF;
END $$;

-- 整装退款申请：门店提出，等店长及以上批准
CREATE OR REPLACE FUNCTION public.renovation_refund_request(p_project uuid, p_amount numeric, p_installment integer, p_payee text, p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE; v_paid numeric; v_id uuid;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = p_project FOR UPDATE;
 IF p.id IS NULL OR NOT _reno_access(p.store_id, p.created_by) THEN RAISE EXCEPTION '无此门店项目权限'; END IF;
 IF p.state = 'draft' THEN RAISE EXCEPTION '合同还没确认，没有收款可以退'; END IF;
 IF EXISTS (SELECT 1 FROM order_finance_refunds WHERE project_id = p.id AND status = 'open') THEN RAISE EXCEPTION '这个项目已经有一笔退款在处理，请等它完成'; END IF;
 SELECT coalesce(sum(CASE WHEN kind = 'receipt' THEN amount ELSE -amount END),0) INTO v_paid FROM renovation_payments WHERE project_id = p.id AND voided_at IS NULL AND verified_at IS NOT NULL;
 IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount,2) OR p_amount > v_paid THEN RAISE EXCEPTION '退款金额要在 0.01 到 % 之间（已确认收到的钱）', to_char(v_paid,'FM999999990.00'); END IF;
 IF p_installment IS NOT NULL AND (p_installment < 1 OR p_installment > jsonb_array_length(_reno_billing_plan(p.id))) THEN RAISE EXCEPTION '所选期数不在合同付款计划内'; END IF;
 IF btrim(coalesce(p_reason,'')) = '' THEN RAISE EXCEPTION '请写退款原因'; END IF;
 INSERT INTO order_finance_refunds(project_id, order_no, customer_name, store_id, currency, reason, due, installment, note, payee, created_by)
 VALUES (p.id, coalesce(p.contract_no,''), coalesce(p.customer_name,''), p.store_id, 'MYR', 'reno', p_amount, p_installment, left(btrim(p_reason),300), left(btrim(coalesce(p_payee,'')),300), auth.uid()) RETURNING id INTO v_id;
 INSERT INTO renovation_audit(project_id, actor, action, payload) VALUES (p.id, auth.uid(), 'refund_request', jsonb_build_object('refund_id', v_id, 'amount', p_amount, 'reason', p_reason));
 RETURN v_id;
END $$;

-- 店长及以上批准：p_amount 退多少；少退（或不退 = 0）要写原因
CREATE OR REPLACE FUNCTION public.refund_approve(p_refund uuid, p_due numeric, p_amount numeric, p_payee text, p_kept_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r order_finance_refunds%ROWTYPE; me profiles%ROWTYPE; v_why text := left(btrim(coalesce(p_kept_reason,'')),300); v_payee text := left(btrim(coalesce(p_payee,'')),300); v_over numeric;
BEGIN
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund;
 PERFORM 1 FROM orders WHERE id = r.order_id FOR UPDATE;
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund FOR UPDATE;
 IF r.id IS NULL OR NOT _expense_manager(r.store_id) THEN RAISE EXCEPTION '只有店长或上级能批准退款'; END IF;
 IF r.status <> 'open' THEN RAISE EXCEPTION '这条退款已经处理过或已撤回，请刷新'; END IF;
 IF r.approved_at IS NOT NULL THEN RAISE EXCEPTION '这条退款已经批准了，请刷新'; END IF;
 IF p_due IS DISTINCT FROM r.due THEN RAISE EXCEPTION '待退金额已经变成 %，请刷新再批', to_char(r.due,'FM999999990.00'); END IF;
 IF p_amount IS NULL OR p_amount < 0 OR p_amount > r.due OR p_amount <> round(p_amount,2) THEN RAISE EXCEPTION '退款金额要在 0 到 % 之间', to_char(r.due,'FM999999990.00'); END IF;
 IF p_amount < r.due AND v_why = '' THEN RAISE EXCEPTION '没有全部退，请写明剩下的为什么不退'; END IF;
 SELECT refund_owner_over INTO v_over FROM finance_rules WHERE id = 1;
 IF p_amount > v_over AND NOT _is_owner() THEN RAISE EXCEPTION '退款超过 %，要总经理或管理员批准', to_char(v_over,'FM999,999,990'); END IF;
 IF p_amount > 0 AND v_payee = '' THEN RAISE EXCEPTION '请写退到哪里（银行、户名、账号；现金就写现金）'; END IF;
 IF p_amount = 0 THEN
  UPDATE order_finance_refunds SET status = CASE WHEN reason = 'reno' THEN 'withdrawn' ELSE 'done' END, refunded = 0, kept = CASE WHEN reason = 'reno' THEN 0 ELSE due END, kept_reason = v_why,
   approved = 0, approved_by = auth.uid(), approved_at = now(), handled_by = auth.uid(), handled_at = now(), returned_note = '' WHERE id = r.id;
 ELSE
  UPDATE order_finance_refunds SET approved = p_amount, kept_reason = CASE WHEN p_amount < due THEN v_why ELSE '' END, payee = v_payee, approved_by = auth.uid(), approved_at = now(), returned_note = '' WHERE id = r.id;
 END IF;
 SELECT * INTO me FROM profiles WHERE id = auth.uid();
 IF r.order_id IS NOT NULL THEN
  INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes) VALUES (r.order_id, '', me.id, me.role, me.name,
   '批准退款 ' || to_char(p_amount,'FM999999990.00') || CASE WHEN p_amount < r.due THEN '，不退 ' || to_char(r.due - p_amount,'FM999999990.00') || '（' || v_why || '）' ELSE '' END);
 ELSIF r.project_id IS NOT NULL THEN
  INSERT INTO renovation_audit(project_id, actor, action, payload) VALUES (r.project_id, auth.uid(), CASE WHEN p_amount = 0 THEN 'refund_reject' ELSE 'refund_approve' END, jsonb_build_object('refund_id', r.id, 'amount', p_amount, 'reason', v_why));
 END IF;
END $$;

-- 财务退回给店长重批（账号不对、金额不对）
CREATE OR REPLACE FUNCTION public.refund_return(p_refund uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以退回'; END IF;
 IF btrim(coalesce(p_reason,'')) = '' THEN RAISE EXCEPTION '请写退回原因'; END IF;
 UPDATE order_finance_refunds SET approved = NULL, approved_by = NULL, approved_at = NULL, returned_note = '财务退回：' || left(btrim(p_reason),280) WHERE id = p_refund AND status = 'open' AND approved_at IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION '这条退款已经处理过或已撤回，请刷新'; END IF;
END $$;

-- 财务付退款：只能付批准的金额
CREATE OR REPLACE FUNCTION public.order_finance_refund_act(p_refund uuid, p_due numeric, p_amount numeric, p_method text DEFAULT NULL, p_paid_on date DEFAULT NULL, p_reference text DEFAULT NULL, p_kept_reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r order_finance_refunds%ROWTYPE; me profiles%ROWTYPE; p renovation_projects%ROWTYPE; e renovation_payments%ROWTYPE; v_item uuid; v_paid numeric; v_ref text := nullif(btrim(left(p_reference,200)),'');
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以处理退款'; END IF;
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund;
 PERFORM 1 FROM orders WHERE id = r.order_id FOR UPDATE;
 SELECT * INTO p FROM renovation_projects WHERE id = r.project_id FOR UPDATE;
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund FOR UPDATE;
 IF r.id IS NULL OR r.status <> 'open' THEN RAISE EXCEPTION '这条退款已经处理过或已撤回，请刷新'; END IF;
 IF r.approved_at IS NULL THEN RAISE EXCEPTION '还没有店长批准，不能付款'; END IF;
 IF p_due IS DISTINCT FROM r.due OR p_amount IS DISTINCT FROM r.approved THEN RAISE EXCEPTION '批准的退款是 %，请刷新再付', to_char(r.approved,'FM999999990.00'); END IF;
 IF p_method IS NULL OR p_method NOT IN ('transfer','cash','card','ewallet','hitpay') THEN RAISE EXCEPTION '请选退款方式'; END IF;
 IF p_paid_on IS NULL OR p_paid_on > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '退款日期不对'; END IF;
 IF v_ref IS NULL AND (p_method <> 'cash' OR r.reason = 'reno') THEN RAISE EXCEPTION '请填退款参考号或收据编号'; END IF;
 IF r.reason = 'reno' THEN
  IF p.id IS NULL THEN RAISE EXCEPTION '找不到这个整装项目'; END IF;
  IF p_method = 'hitpay' THEN RAISE EXCEPTION '整装退款请选银行转账、现金、电子钱包或刷卡'; END IF;
  SELECT coalesce(sum(CASE WHEN kind = 'receipt' THEN amount ELSE -amount END),0) INTO v_paid FROM renovation_payments WHERE project_id = p.id AND voided_at IS NULL AND verified_at IS NOT NULL;
  IF r.approved > v_paid THEN RAISE EXCEPTION '退款超过这个项目已确认收到的钱（%），请退回店长重批', to_char(v_paid,'FM999999990.00'); END IF;
  IF EXISTS (SELECT 1 FROM renovation_payments WHERE kind = 'refund' AND lower(reference) = lower(v_ref) AND voided_at IS NULL) THEN RAISE EXCEPTION '同一参考号已经登记过退款，请核对'; END IF;
  INSERT INTO renovation_payments(id, project_id, kind, amount, method, paid_on, reference, note, created_by, verified_by, verified_at, installment)
  VALUES (gen_random_uuid(), p.id, 'refund', r.approved, CASE p_method WHEN 'transfer' THEN 'bank_transfer' ELSE p_method END, p_paid_on, v_ref, '退款原因：' || r.note, auth.uid(), auth.uid(), now(), r.installment) RETURNING * INTO e;
  PERFORM _reno_check_installment_totals(p.id);
  UPDATE renovation_projects SET revision = revision + 1, updated_at = now() WHERE id = p.id;
  INSERT INTO renovation_audit(project_id, actor, action, payload) VALUES (p.id, auth.uid(), 'payment_add', to_jsonb(e) || jsonb_build_object('refund_id', r.id, 'approved_by', r.approved_by));
 ELSE
  INSERT INTO order_finance_items(order_id, order_no, customer_name, store_id, currency, kind, amount, method, paid_on, reference, created_by)
  VALUES (r.order_id, r.order_no, r.customer_name, r.store_id, r.currency, 'refund', r.approved, p_method, p_paid_on, v_ref, auth.uid()) RETURNING id INTO v_item;
 END IF;
 UPDATE order_finance_refunds SET status = 'done', refunded = r.approved, kept = CASE WHEN r.reason = 'reno' THEN 0 ELSE r.due - r.approved END, item_id = v_item, handled_by = auth.uid(), handled_at = now() WHERE id = r.id;
 IF r.order_id IS NOT NULL THEN
  SELECT * INTO me FROM profiles WHERE id = auth.uid();
  INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes) VALUES (r.order_id, '', me.id, me.role, me.name,
   '财务已付退款 ' || to_char(r.approved,'FM999999990.00') || coalesce('；参考号 ' || v_ref,''));
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public._push_on_order_finance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i order_finance_items%ROWTYPE; r order_finance_refunds%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME = 'order_finance_items' THEN
  SELECT * INTO i FROM order_finance_items WHERE id = NEW.id;
  IF i.id IS NULL OR i.voided_at IS NOT NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
   PERFORM _push_send(_push_finance(), CASE WHEN i.kind = 'refund' THEN '↩️ 新退款待对账 ' ELSE '💰 新收款待对账 ' END || _push_money(i.amount, i.currency),
    concat_ws(' · ', '商品单 ' || i.order_no, nullif(i.customer_name,''), CASE i.method WHEN 'transfer' THEN '银行转账' WHEN 'ewallet' THEN '电子钱包' WHEN 'card' THEN '刷卡' WHEN 'cash' THEN '现金' WHEN 'hitpay' THEN 'HitPay' ELSE i.method END,
     to_char(i.paid_on,'MM/DD'), '参考号 ' || nullif(i.reference,''), '记录：' || nullif(_push_who(i.created_by),'')), '/portal/finance.html?tab=recon', 'ofi-' || i.id);
  ELSIF i.reconcile_status = 'problem' AND (OLD.reconcile_status IS DISTINCT FROM 'problem' OR OLD.reconcile_note <> i.reconcile_note) THEN
   PERFORM _push_send(_push_managers(i.store_id) || ARRAY[i.created_by], '❗ 收款对账有问题 ' || i.order_no || ' · ' || _push_money(i.amount, i.currency),
    concat_ws(' · ', nullif(i.customer_name,''), to_char(i.paid_on,'MM/DD'), '财务说：' || left(i.reconcile_note,100)), '/portal/staff.html', 'ofi-' || i.id);
  END IF;
 ELSE
  SELECT * INTO r FROM order_finance_refunds WHERE id = NEW.id;
  IF TG_OP = 'INSERT' AND r.status = 'open' THEN
   -- 先给店长批，批了才通知财务
   PERFORM _push_send(_push_managers(r.store_id), '↩️ ' || CASE r.reason WHEN 'cancelled' THEN '退单' WHEN 'deleted' THEN '订单被删除' WHEN 'reno' THEN '整装退款申请' ELSE '多收了钱' END || '，退款待你批准 ' || _push_money(r.due, r.currency),
    concat_ws(' · ', CASE WHEN r.reason = 'reno' THEN '整装 ' ELSE '商品单 ' END || r.order_no, nullif(r.customer_name,''), nullif(left(r.note,80),''), '操作：' || nullif(_push_who(r.created_by),'')), '/portal/finance.html?tab=approve', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'open' AND OLD.approved_at IS NULL AND NEW.approved_at IS NOT NULL AND r.approved_at IS NOT NULL THEN
   PERFORM _push_send(_push_finance(), '💸 退款已批准，待付款 ' || _push_money(r.approved, r.currency),
    concat_ws(' · ', CASE WHEN r.reason = 'reno' THEN '整装 ' ELSE '商品单 ' END || r.order_no, nullif(r.customer_name,''), '退到：' || nullif(left(r.payee,120),''), '批准：' || nullif(_push_who(r.approved_by),'')), '/portal/finance.html?tab=recon', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'open' AND OLD.approved_at IS NOT NULL AND r.approved_at IS NULL THEN
   PERFORM _push_send(_push_managers(r.store_id) || ARRAY[OLD.approved_by], '↩️ 退款要重新批准 ' || r.order_no || ' · ' || _push_money(r.due, r.currency), concat_ws(' · ', nullif(r.customer_name,''), left(r.returned_note,200)), '/portal/finance.html?tab=approve', 'ofr-' || r.id);
   PERFORM _push_send(_push_finance(), '✋ 先不要退款 ' || r.order_no, concat_ws(' · ', nullif(r.customer_name,''), left(r.returned_note,200)), '/portal/finance.html?tab=recon', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'withdrawn' THEN
   IF r.reason = 'reno' THEN PERFORM _push_send(ARRAY[r.created_by], '↩️ 退款申请没有批准 ' || r.order_no, concat_ws(' · ', nullif(r.customer_name,''), '原因：' || nullif(r.kept_reason,'')), '/portal/renovation.html#' || r.project_id, 'ofr-' || r.id); RETURN NULL; END IF;
   PERFORM _push_send(_push_managers(r.store_id) || CASE WHEN OLD.approved_at IS NOT NULL THEN _push_finance() ELSE '{}'::uuid[] END, '✋ 先不要退款 ' || r.order_no, concat_ws(' · ', nullif(r.customer_name,''), '订单已恢复或金额已改回，原本待退 ' || _push_money(r.due, r.currency)), '/portal/finance.html?tab=recon', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'done' THEN
   PERFORM _push_send(_push_managers(r.store_id) || ARRAY[r.created_by], CASE WHEN r.refunded > 0 THEN '↩️ 财务已付退款 ' ELSE '↩️ 已决定不退款 ' END || r.order_no,
    concat_ws(' · ', nullif(r.customer_name,''), '退 ' || _push_money(r.refunded, r.currency), CASE WHEN r.kept > 0 THEN '不退 ' || _push_money(r.kept, r.currency) || '（' || r.kept_reason || '）' END), '/portal/staff.html', 'ofr-' || r.id);
  END IF;
 END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- 财务只看得到批准过的退款
CREATE OR REPLACE FUNCTION public.order_finance_recon(p_scope text DEFAULT 'todo') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE done boolean := p_scope = 'done';
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以对账'; END IF;
 RETURN jsonb_build_object(
  'items', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('source','order','id',i.id,'order_id',i.order_id,'contract_no',i.order_no,
    'customer_name',coalesce(c.name,i.customer_name),'store_id',coalesce(o.store_id,i.store_id),'store',s.name,'currency',i.currency,'kind',i.kind,'amount',i.amount,'method',i.method,'paid_on',i.paid_on,
    'reference',i.reference,'note',i.note,'verified',i.verified,'created_by',CASE WHEN i.created_by IS NULL THEN '系统' ELSE _push_who(i.created_by) END,'created_at',i.created_at,
    'reconcile_status',i.reconcile_status,'reconcile_note',i.reconcile_note,'reconciled_at',i.reconciled_at,'seqs',i.seqs,'order_status',coalesce(o.status,'deleted'),
    'order_amount',o.amount,'order_terms',jsonb_array_length(_order_finance_plan(o)),
    'order_received',(SELECT sum(p.amount) FROM order_payments p WHERE p.order_id=o.id)) x
   FROM order_finance_items i LEFT JOIN orders o ON o.id=i.order_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN stores s ON s.id=coalesce(o.store_id,i.store_id)
   WHERE i.voided_at IS NULL AND CASE WHEN done THEN i.reconcile_status='ok' AND i.reconciled_at>now()-interval '60 days' ELSE i.reconcile_status IS DISTINCT FROM 'ok' END
   ORDER BY i.created_at DESC LIMIT 300) q),'[]'),
  'refunds', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('id',r.id,'order_id',r.order_id,'order_no',r.order_no,'customer_name',r.customer_name,'store_id',r.store_id,'store',s.name,
    'currency',r.currency,'reason',r.reason,'due',r.due,'approved',r.approved,'payee',r.payee,'approved_by',_push_who(r.approved_by),'approved_at',r.approved_at,'status',r.status,'refunded',r.refunded,'kept',r.kept,'kept_reason',r.kept_reason,'created_by',_push_who(r.created_by),'created_at',r.created_at,'handled_at',r.handled_at,'handled_by',_push_who(r.handled_by),
    'why',CASE WHEN r.reason='reno' THEN r.note WHEN r.reason='cancelled' THEN (SELECT l.notes FROM order_logs l WHERE l.order_id=r.order_id AND l.status='cancelled' ORDER BY l.created_at DESC LIMIT 1) END) x
   FROM order_finance_refunds r LEFT JOIN stores s ON s.id=r.store_id WHERE CASE WHEN done THEN r.status IN ('done','reopened') AND r.handled_at>now()-interval '60 days' ELSE r.status='open' AND r.approved_at IS NOT NULL END
   ORDER BY r.created_at DESC LIMIT 200) q),'[]'),
  'changes', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('id',h.id,'order_no',h.order_no,'customer_name',h.customer_name,'store',s.name,'currency',h.currency,'kind',h.kind,
    'before',h.before,'after',h.after,'created_by',CASE WHEN h.created_by IS NULL THEN '系统' ELSE _push_who(h.created_by) END,'created_at',h.created_at,'seen',h.seen_at IS NOT NULL) x
   FROM order_finance_changes h LEFT JOIN stores s ON s.id=h.store_id WHERE h.before<>h.after AND (h.seen_at IS NULL OR h.created_at>now()-interval '60 days')
   ORDER BY h.created_at DESC LIMIT 200) q),'[]'));
END $$;
CREATE OR REPLACE FUNCTION public.order_finance_status(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF auth_user_level() < 1 OR NOT _order_visible(p_order) THEN RAISE EXCEPTION '没有权限'; END IF;
 RETURN jsonb_build_object(
  'items', coalesce((SELECT jsonb_agg(jsonb_build_object('payment_ids',payment_ids,'status',reconcile_status,'note',reconcile_note)) FROM order_finance_items WHERE order_id = p_order AND kind = 'receipt' AND voided_at IS NULL),'[]'),
  'refunds', coalesce((SELECT jsonb_agg(jsonb_build_object('status',status,'due',due,'approved',CASE WHEN approved_at IS NOT NULL THEN approved END,'returned_note',returned_note,'can',status = 'open' AND approved_at IS NULL AND _expense_manager(store_id),'refunded',refunded,'kept',kept,'kept_reason',kept_reason) ORDER BY created_at) FROM order_finance_refunds WHERE order_id = p_order AND status IN ('open','done')),'[]'));
END $$;

-- 整装项目页：这个项目的退款申请到哪一步
CREATE OR REPLACE FUNCTION public.renovation_refund_status(p_project uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = p_project;
 IF p.id IS NULL OR NOT (_reno_access(p.store_id, p.created_by) OR _is_finance()) THEN RAISE EXCEPTION '无此门店项目权限'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('status',status,'due',due,'approved',CASE WHEN approved_at IS NOT NULL THEN approved END,'refunded',refunded,'kept_reason',kept_reason,'returned_note',returned_note,'note',note,
   'can',status = 'open' AND approved_at IS NULL AND _expense_manager(store_id),'created_by',_push_who(created_by),'created_at',created_at) ORDER BY created_at DESC)
  FROM order_finance_refunds WHERE project_id = p.id AND (status = 'open' OR created_at > now() - interval '60 days')),'[]');
END $$;

-- 等我批准的：退款、补批的支出、工资
CREATE OR REPLACE FUNCTION public.approval_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录'; END IF;
 RETURN jsonb_build_object('limit', (SELECT refund_owner_over FROM finance_rules WHERE id = 1), 'owner', _is_owner(),
  'refunds', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'project_id',r.project_id,'order_no',r.order_no,'customer_name',r.customer_name,'store',s.name,'currency',r.currency,'reason',r.reason,'due',r.due,
    'payee',r.payee,'returned_note',r.returned_note,'created_by',_push_who(r.created_by),'created_at',r.created_at,'order_amount',o.amount,'received',(SELECT sum(amount) FROM order_payments WHERE order_id = r.order_id),
    'why',CASE WHEN r.reason = 'reno' THEN r.note WHEN r.reason = 'cancelled' THEN (SELECT l.notes FROM order_logs l WHERE l.order_id = r.order_id AND l.status = 'cancelled' ORDER BY l.created_at DESC LIMIT 1) END) ORDER BY r.created_at)
   FROM order_finance_refunds r LEFT JOIN stores s ON s.id = r.store_id LEFT JOIN orders o ON o.id = r.order_id WHERE r.status = 'open' AND r.approved_at IS NULL AND _expense_manager(r.store_id)),'[]'),
  'late', coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'payee',e.payee,'amount',e.amount,'currency',e.currency,'paid_on',e.paid_on,'note',e.note,'where',_expense_where(e.project_id,e.work_order_id,e.order_id,e.store_id),'created_by',_push_who(e.created_by)) ORDER BY e.paid_on)
   FROM renovation_expenses e WHERE e.late_review = 'wait' AND e.status = 'paid' AND _expense_manager(e.store_id) AND (_is_owner() OR e.created_by <> auth.uid())),'[]'),
  'payroll', CASE WHEN _is_owner() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'month',r.month,'people',(SELECT count(*) FROM payroll_lines WHERE run_id = r.id),'net',(SELECT sum(net) FROM payroll_lines WHERE run_id = r.id),
    'submitted_by',_push_who(r.submitted_by),'submitted_at',r.submitted_at) ORDER BY r.month) FROM payroll_runs r WHERE r.status = 'draft' AND r.submitted_at IS NOT NULL AND r.approved_at IS NULL),'[]') ELSE '[]'::jsonb END);
END $$;
CREATE OR REPLACE FUNCTION public._approvals_waiting() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT ((SELECT count(*) FROM order_finance_refunds r WHERE r.status = 'open' AND r.approved_at IS NULL AND _expense_manager(r.store_id))
  + (SELECT count(*) FROM renovation_expenses e WHERE e.late_review = 'wait' AND e.status = 'paid' AND _expense_manager(e.store_id) AND (_is_owner() OR e.created_by <> auth.uid()))
  + CASE WHEN _is_owner() THEN (SELECT count(*) FROM payroll_runs WHERE status = 'draft' AND submitted_at IS NOT NULL AND approved_at IS NULL) ELSE 0 END)::int;
$$;

-- 整装退款不能再由门店直接登记
CREATE OR REPLACE FUNCTION public.renovation_payment_command(p_id uuid, p_revision integer, p_action text, p_entry uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p renovation_projects%ROWTYPE;e renovation_payments%ROWTYPE;amt numeric;manager boolean;total numeric;paid numeric;pending numeric;delta numeric;verified boolean;stage integer;previous_stage integer;allocs jsonb;allocation jsonb;allocation_stage integer;allocation_amount numeric;allocation_total numeric;seen_stages integer[];
BEGIN
 IF auth.uid() IS NULL OR p_entry IS NULL OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION '请登录后重试'; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id=p_id FOR UPDATE;
 IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN RAISE EXCEPTION '无此门店项目权限'; END IF;
 IF p.state='draft' THEN RAISE EXCEPTION '请先确认合同，再登记实际收款'; END IF;
 IF p_action='add' AND p_data->>'kind'='refund' THEN RAISE EXCEPTION '退款要先提交申请，店长批准后由财务付款，不能直接登记'; END IF;
 manager:=_reno_access(p.store_id,p.created_by,true);
 SELECT * INTO e FROM renovation_payments WHERE id=p_entry;
 previous_stage:=e.installment;
 allocs:=CASE WHEN p_action='add' THEN p_data->'allocations' END;
 IF p_action='add' AND allocs IS NOT NULL AND p_data->>'installment' IS NOT NULL THEN RAISE EXCEPTION '拆分归款时不要同时指定单一期数'; END IF;
 IF p_action IN ('add','assign') THEN
  IF p_action='add' AND allocs IS NOT NULL THEN stage:=NULL;
  ELSIF p_data->>'installment' IS NOT NULL THEN
   IF p_data->>'installment' !~ '^[1-9][0-9]{0,2}$' THEN RAISE EXCEPTION '请选择有效合同期数'; END IF;
   stage:=(p_data->>'installment')::integer;
   IF stage>jsonb_array_length(_reno_billing_plan(p_id)) THEN RAISE EXCEPTION '所选期数不在合同付款计划内'; END IF;
  END IF;
 ELSE stage:=e.installment;
 END IF;
 IF stage IS NOT NULL AND coalesce((_reno_billing_plan(p_id)->(stage-1)->>'pending_signature')::boolean,false) THEN RAISE EXCEPTION '该增项尚未由客户电子签名，不得收款或归期'; END IF;
 -- A retry can safely return the existing record, but cannot reuse another payload.
 IF p_action='add' AND e.id IS NOT NULL THEN
  IF e.project_id=p_id AND e.created_by=auth.uid() AND e.kind=p_data->>'kind' AND e.amount=(p_data->>'amount')::numeric
   AND e.method=p_data->>'method' AND e.paid_on=(p_data->>'paid_on')::date AND e.reference=trim(p_data->>'reference') AND e.note=coalesce(p_data->>'note','') AND e.installment IS NOT DISTINCT FROM stage AND e.allocations IS NOT DISTINCT FROM allocs THEN RETURN to_jsonb(e); END IF;
  RAISE EXCEPTION '收款记录编号已使用，请刷新后核对';
 END IF;
 IF p.revision<>p_revision OR p_revision IS NULL THEN RAISE EXCEPTION '项目已被其他人修改，请刷新后重试'; END IF;
 total:=p.current_total;
 SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END) FILTER(WHERE verified_at IS NOT NULL),0),coalesce(sum(amount) FILTER(WHERE verified_at IS NULL),0)
 INTO paid,pending FROM renovation_payments WHERE project_id=p_id AND voided_at IS NULL;
 IF p_action='add' THEN
  amt:=(p_data->>'amount')::numeric;
  IF amt IS NULL OR amt<=0 OR amt<>round(amt,2) OR amt>999999999999.99 OR (p_data->>'kind') IS NULL OR p_data->>'kind' NOT IN ('receipt','refund')
   OR (p_data->>'method') IS NULL OR p_data->>'method' NOT IN ('bank_transfer','ewallet','card','cash') THEN RAISE EXCEPTION '请填写有效收款类别、方式及两位小数金额'; END IF;
  IF (p_data->>'paid_on')::date IS NULL OR (p_data->>'paid_on')::date>(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date OR NOT isfinite((p_data->>'paid_on')::date) THEN RAISE EXCEPTION '请填写有效收退款日期，不得晚于今天'; END IF;
  -- Deposits may precede signing slightly; anything earlier is a typo. Back-dating into a
  -- closed month changes settled performance, so it needs a manager and a written reason.
  IF nullif(p.snapshot->>'signed_on','') IS NOT NULL AND (p_data->>'paid_on')::date<(p.snapshot->>'signed_on')::date-180 THEN RAISE EXCEPTION '收退款日期不得早于签约日前180天，请核对日期'; END IF;
  IF (p_data->>'paid_on')::date<date_trunc('month',now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AND (NOT manager OR coalesce(length(trim(p_data->>'note')),0)=0) THEN RAISE EXCEPTION '补登上月或更早的收退款会改动已结算业绩，须由店长或上级登记，并在备注写明原因'; END IF;
  IF allocs IS NOT NULL THEN
   IF jsonb_typeof(allocs)<>'array' THEN RAISE EXCEPTION '归款明细必须是列表'; END IF;
   IF jsonb_array_length(allocs) NOT BETWEEN 2 AND 50 THEN RAISE EXCEPTION '合并进款须分配到2至50个付款节点'; END IF;
   allocation_total:=0;seen_stages:=ARRAY[]::integer[];
   FOR allocation IN SELECT value FROM jsonb_array_elements(allocs) LOOP
    IF jsonb_typeof(allocation)<>'object' OR coalesce(allocation->>'installment','') !~ '^[1-9][0-9]{0,2}$'
     OR coalesce(allocation->>'amount','') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION '归款期数或金额格式无效'; END IF;
    allocation_stage:=(allocation->>'installment')::integer;
    allocation_amount:=(allocation->>'amount')::numeric;
    IF allocation_amount<=0 OR allocation_stage=ANY(seen_stages)
     OR allocation_stage>jsonb_array_length(_reno_billing_plan(p_id)) THEN RAISE EXCEPTION '归款节点无效或重复'; END IF;
    IF coalesce((_reno_billing_plan(p_id)->(allocation_stage-1)->>'pending_signature')::boolean,false)
     OR coalesce((_reno_billing_plan(p_id)->(allocation_stage-1)->>'cancelled')::boolean,false)
     THEN RAISE EXCEPTION '待签或已作废增项不能收款'; END IF;
    seen_stages:=array_append(seen_stages,allocation_stage);
    allocation_total:=allocation_total+allocation_amount;
   END LOOP;
   IF allocation_total<>amt THEN RAISE EXCEPTION '各节点归款合计必须等于这笔实际收退款'; END IF;
  END IF;
  IF coalesce(length(trim(p_data->>'reference')),0) NOT BETWEEN 1 AND 200 OR length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION '请填写银行参考号或收据编号（最多200字），备注最多1000字'; END IF;
  IF p_data->>'kind'='refund' AND NOT manager THEN RAISE EXCEPTION '退款须由店长或上级登记'; END IF;
  IF p_data->>'kind'='receipt' AND paid+pending+amt>total THEN RAISE EXCEPTION '收款金额超过合同剩余应收（含待核对现金）'; END IF;
  IF p_data->>'kind'='refund' AND amt>paid THEN RAISE EXCEPTION '退款金额超过已确认净收款'; END IF;
  IF EXISTS(SELECT 1 FROM renovation_payments WHERE kind=p_data->>'kind' AND lower(reference)=lower(trim(p_data->>'reference')) AND voided_at IS NULL) THEN RAISE EXCEPTION '同一参考号或收据编号已在本项目或其他项目登记，请勿重复收款；一笔转账付多个项目请在参考号后加项目编号区分'; END IF;
  verified:=(p_data->>'method'<>'cash' OR manager);
  INSERT INTO renovation_payments(id,project_id,kind,amount,method,paid_on,reference,note,created_by,verified_by,verified_at,installment,allocations)
   VALUES(p_entry,p_id,p_data->>'kind',amt,p_data->>'method',(p_data->>'paid_on')::date,trim(p_data->>'reference'),coalesce(p_data->>'note',''),auth.uid(),CASE WHEN verified THEN auth.uid() END,CASE WHEN verified THEN now() END,stage,allocs) RETURNING * INTO e;
 ELSIF p_action='assign' THEN
  IF e.allocations IS NOT NULL THEN RAISE EXCEPTION '合并进款不可用单一期数调整；请由店长核对后作废重登'; END IF;
  IF e.id IS NULL OR e.project_id<>p_id OR e.voided_at IS NOT NULL THEN RAISE EXCEPTION '无此有效收退款记录'; END IF;
  IF NOT manager AND e.created_by<>auth.uid() THEN RAISE EXCEPTION '请由原登记员工或店长调整期数'; END IF;
  IF coalesce(length(trim(p_data->>'reason')),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION '请填写调整期数的原因'; END IF;
  UPDATE renovation_payments SET installment=stage WHERE id=p_entry RETURNING * INTO e;
 ELSIF p_action IN ('verify','void') THEN
  IF NOT manager THEN RAISE EXCEPTION '核对收款或作废记录须由店长或上级操作'; END IF;
  IF e.id IS NULL OR e.project_id<>p_id OR e.voided_at IS NOT NULL THEN RAISE EXCEPTION '无此有效收款记录'; END IF;
  IF p_action='verify' THEN
   IF e.verified_at IS NOT NULL THEN RAISE EXCEPTION '此笔收款已核对'; END IF;
   IF paid+e.amount>total THEN RAISE EXCEPTION '收款金额超过合同总额'; END IF;
   UPDATE renovation_payments SET verified_by=auth.uid(),verified_at=now() WHERE id=p_entry RETURNING * INTO e;
  ELSE
   IF coalesce(length(trim(p_data->>'reason')),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION '请填写作废原因（最多500字）'; END IF;
   delta:=CASE WHEN e.verified_at IS NULL THEN 0 WHEN e.kind='receipt' THEN -e.amount ELSE e.amount END;
   IF paid+delta<0 OR paid+delta+pending-(CASE WHEN e.verified_at IS NULL THEN e.amount ELSE 0 END)>total THEN RAISE EXCEPTION '作废将导致收款余额异常，请先核对后续收退款'; END IF;
   UPDATE renovation_payments SET voided_by=auth.uid(),voided_at=now(),void_reason=trim(p_data->>'reason') WHERE id=p_entry RETURNING * INTO e;
  END IF;
 ELSE RAISE EXCEPTION '不支持的收款操作';
 END IF;
 PERFORM _reno_check_installment_totals(p_id);
 UPDATE renovation_projects SET revision=revision+1,updated_at=now() WHERE id=p_id;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p_id,auth.uid(),'payment_'||p_action,to_jsonb(e)||jsonb_build_object('previous_installment',previous_stage,'assignment_reason',CASE WHEN p_action='assign' THEN p_data->>'reason' END));
 RETURN to_jsonb(e);
END;$function$;

-- 请款：财务不能直接记成已付；财务自己提交的不自动批准
CREATE OR REPLACE FUNCTION public.renovation_expense_submit(p_data jsonb)
 RETURNS renovation_expenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE p renovation_projects%ROWTYPE;w renovation_work_orders%ROWTYPE;e renovation_expenses%ROWTYPE;o orders%ROWTYPE;dup renovation_expenses%ROWTYPE;
 v_cur text:='MYR';v_hashes jsonb:=coalesce(p_data->'doc_hashes','[]'::jsonb);v_store uuid;v_amount numeric;v_total numeric;v_sst numeric;v_proof text;v_docs jsonb:=p_data->'docs';x jsonb;v_cat text:=p_data->>'category';v_day date;
 v_auto boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND active) THEN RAISE EXCEPTION '请先登录' USING ERRCODE='42501'; END IF;
 IF coalesce(p_data->>'project_id','')<>'' THEN
  SELECT * INTO p FROM renovation_projects WHERE id=(p_data->>'project_id')::uuid;
  IF p.id IS NULL OR NOT (public._reno_access(p.store_id,p.created_by) OR public._is_finance()
   OR EXISTS(SELECT 1 FROM renovation_site_supervisors s WHERE s.project_id=p.id AND s.profile_id=auth.uid() AND s.active AND s.kind='internal')) THEN RAISE EXCEPTION '你没有这个项目的权限'; END IF;
  IF NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '合同确认后才能记这一单的支出'; END IF;
  v_store:=p.store_id;
  IF v_cat='overhead' THEN RAISE EXCEPTION '门店开销不要挂在项目上'; END IF;
  IF coalesce(p_data->>'work_order_id','')<>'' THEN
   SELECT * INTO w FROM renovation_work_orders WHERE id=(p_data->>'work_order_id')::uuid AND project_id=p.id AND cancelled_at IS NULL;
   IF w.id IS NULL THEN RAISE EXCEPTION '子订单不存在或已作废'; END IF;
  END IF;
 ELSIF coalesce(p_data->>'order_id','')<>'' THEN
  SELECT * INTO o FROM orders WHERE id=(p_data->>'order_id')::uuid;
  IF o.id IS NULL OR NOT public._expense_order_ok(o.id) THEN RAISE EXCEPTION '你没有这张订单的权限，或订单已取消'; END IF;
  IF v_cat='overhead' THEN RAISE EXCEPTION '门店开销不要挂在订单上'; END IF;
  v_store:=o.store_id;v_cur:=upper(coalesce(nullif(to_jsonb(o)->>'currency',''),'MYR'));
 ELSE
  v_store:=nullif(p_data->>'store_id','')::uuid;
  IF v_store IS NULL OR NOT (public._is_finance() OR public._expense_manager(v_store)) THEN RAISE EXCEPTION '门店开销只有店长或财务能记'; END IF;
  v_cat:='overhead';
  v_cur:=CASE WHEN upper(coalesce(p_data->>'currency',''))='SGD' THEN 'SGD' ELSE 'MYR' END;
 END IF;
 IF v_cat IS NULL OR v_cat NOT IN ('material','labour','subcontract','transport','misc','commission','overhead') THEN RAISE EXCEPTION '请选类别'; END IF;
 v_amount:=round(nullif(p_data->>'amount','')::numeric,2);v_sst:=round(coalesce(nullif(p_data->>'sst','')::numeric,0),2);
 IF v_amount IS NULL OR v_amount<=0 THEN RAISE EXCEPTION '请填写金额'; END IF;
 IF v_sst<0 OR v_sst>v_amount THEN RAISE EXCEPTION 'SST 金额不对'; END IF;
 IF jsonb_typeof(v_docs) IS DISTINCT FROM 'array' OR jsonb_array_length(v_docs)=0 THEN RAISE EXCEPTION '必须上传发票、收据或签收单'; END IF;
 IF jsonb_array_length(v_docs)>8 THEN RAISE EXCEPTION '一笔最多 8 张单据'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(v_docs) LOOP
  IF jsonb_typeof(x)<>'string' OR split_part(x#>>'{}','/',1)<>auth.uid()::text
   OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='renovation-expenses' AND name=x#>>'{}') THEN RAISE EXCEPTION '单据照片还没上传好，请重新拍'; END IF;
 END LOOP;
 IF jsonb_typeof(v_hashes)<>'array' OR jsonb_array_length(v_hashes)>8 THEN v_hashes:='[]'::jsonb; END IF;
 -- 防重复报销：同一收款人 + 同一单据号，或同一张照片（指纹相同），已经报过就拦住（同一次拆单共用照片不算）
 SELECT * INTO dup FROM renovation_expenses x WHERE x.status IN ('pending','approved','paid')
  AND NOT (x.created_by=auth.uid() AND x.docs ?| ARRAY(SELECT jsonb_array_elements_text(v_docs)))
  AND ((btrim(coalesce(p_data->>'doc_no',''))<>'' AND lower(x.payee)=lower(btrim(coalesce(p_data->>'payee',''))) AND x.doc_no=btrim(p_data->>'doc_no'))
   OR (jsonb_array_length(v_hashes)>0 AND x.doc_hashes ?| ARRAY(SELECT h FROM jsonb_array_elements_text(v_hashes) h WHERE length(h)=64)))
  ORDER BY x.created_at LIMIT 1;
 IF dup.id IS NOT NULL THEN RAISE EXCEPTION '这张单据已经报过了（% 提交，% %，状态：%），不能重复请款',to_char(dup.created_at AT TIME ZONE 'Asia/Kuala_Lumpur','YYYY-MM-DD'),dup.currency,dup.amount,
  CASE dup.status WHEN 'pending' THEN '待批准' WHEN 'approved' THEN '待付款' ELSE '已付' END; END IF;
 v_day:=coalesce(nullif(p_data->>'spent_on','')::date,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 IF v_day>(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date+30 OR v_day<'2020-01-01' THEN RAISE EXCEPTION '日期不对'; END IF;
 -- 同一张单据拆成几笔：按合计算，超过 RM 500 就都要店长批（拆小单绕不过去）
 SELECT v_amount+coalesce(sum(x.amount),0) INTO v_total FROM renovation_expenses x
  WHERE x.created_by=auth.uid() AND x.status IN ('pending','approved','paid') AND x.docs ?| ARRAY(SELECT jsonb_array_elements_text(v_docs));
 IF v_total>500 THEN
  UPDATE renovation_expenses x SET status='pending',approved_by=NULL,approved_at=NULL
   WHERE x.created_by=auth.uid() AND x.status='approved' AND x.approved_by=auth.uid() AND x.docs ?| ARRAY(SELECT jsonb_array_elements_text(v_docs))
    AND NOT public._expense_manager(x.store_id);
 END IF;
 -- 财务直接登记已经付掉的款（例如公司直接付的材料款）：不用店长批，记成已付，要有转账参考号或截图
 IF coalesce(p_data->>'paid','')='true' THEN
  IF NOT public._is_owner() THEN RAISE EXCEPTION '钱要先批准才能付：请提交请款，店长批准后再付款。银行已经自动扣掉的，从银行流水记支出'; END IF;
  v_proof:=nullif(btrim(coalesce(p_data->>'paid_proof','')),'');
  IF v_proof IS NULL AND btrim(coalesce(p_data->>'paid_ref',''))='' THEN RAISE EXCEPTION '请上传转账截图或填写转账参考号'; END IF;
  IF v_proof IS NOT NULL AND (split_part(v_proof,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='renovation-expenses' AND name=v_proof)) THEN RAISE EXCEPTION '转账截图还没上传好'; END IF;
  INSERT INTO renovation_expenses(order_id,currency,doc_hashes,store_id,project_id,work_order_id,category,payee,payee_bank,amount,sst,doc_type,doc_no,docs,spent_on,note,status,created_by,approved_by,approved_at,paid_by,paid_at,paid_on,paid_ref,paid_proof)
  VALUES(o.id,v_cur,v_hashes,v_store,p.id,w.id,v_cat,btrim(coalesce(p_data->>'payee','')),btrim(coalesce(p_data->>'payee_bank','')),v_amount,v_sst,p_data->>'doc_type',btrim(coalesce(p_data->>'doc_no','')),v_docs,v_day,btrim(coalesce(p_data->>'note','')),
   'paid',auth.uid(),auth.uid(),now(),auth.uid(),now(),coalesce(nullif(p_data->>'paid_on','')::date,v_day),left(btrim(coalesce(p_data->>'paid_ref','')),120),v_proof)
  RETURNING * INTO e;
  RETURN e;
 END IF;
 -- RM 500 以下自动批准；提交人自己就能付款（财务）的除外，不然等于自己批自己付
 v_auto:=v_total<=500 AND (NOT public._is_finance() OR public._is_owner());
 INSERT INTO renovation_expenses(order_id,currency,doc_hashes,store_id,project_id,work_order_id,category,payee,payee_bank,amount,sst,doc_type,doc_no,docs,spent_on,note,status,created_by,approved_by,approved_at)
 VALUES(o.id,v_cur,v_hashes,v_store,p.id,w.id,v_cat,btrim(coalesce(p_data->>'payee','')),btrim(coalesce(p_data->>'payee_bank','')),v_amount,v_sst,p_data->>'doc_type',btrim(coalesce(p_data->>'doc_no','')),v_docs,v_day,btrim(coalesce(p_data->>'note','')),
  CASE WHEN v_auto THEN 'approved' ELSE 'pending' END,auth.uid(),
  CASE WHEN v_auto THEN auth.uid() END,CASE WHEN v_auto THEN now() END)
 RETURNING * INTO e;
 RETURN e;
END $function$;

-- 批准后金额被改大（例如填实际汇率）超过 5%：退回待批准
CREATE OR REPLACE FUNCTION public._expense_reapprove() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF OLD.status = 'approved' AND NEW.status = 'approved' AND NEW.amount > OLD.amount * 1.05 AND auth.uid() IS NOT NULL AND NOT _is_owner() THEN
  NEW.status := 'pending'; NEW.approved_by := NULL; NEW.approved_at := NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_reapprove ON public.renovation_expenses;
CREATE TRIGGER expense_reapprove BEFORE UPDATE OF amount ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_reapprove();

-- 从银行流水 / 总账补记的支出：钱已经扣走，上线后付的要店长补批（旧账不用）
CREATE OR REPLACE FUNCTION public._expense_late_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.source IN ('bank','ledger') AND NEW.status = 'paid' AND NEW.paid_on >= date '2026-12-27' AND auth.uid() IS NOT NULL AND NOT _is_owner() THEN NEW.late_review := 'wait'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_late_review ON public.renovation_expenses;
CREATE TRIGGER expense_late_review BEFORE INSERT ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_late_review();
CREATE OR REPLACE FUNCTION public.expense_late_act(p_id uuid, p_ok boolean, p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE;
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF e.id IS NULL OR NOT _expense_manager(e.store_id) THEN RAISE EXCEPTION '只有店长或上级能补批'; END IF;
 IF e.created_by = auth.uid() AND NOT _is_owner() THEN RAISE EXCEPTION '自己记的要别人补批'; END IF;
 IF e.late_review IS DISTINCT FROM 'wait' THEN RAISE EXCEPTION '这笔已经处理过了，请刷新'; END IF;
 IF p_ok IS NOT TRUE AND btrim(coalesce(p_note,'')) = '' THEN RAISE EXCEPTION '请写哪里不对'; END IF;
 -- 不认可的：付款对账标「有问题」，财务要去追
 UPDATE renovation_expenses SET late_review = CASE WHEN p_ok THEN 'ok' ELSE 'bad' END, late_note = left(btrim(coalesce(p_note,'')),300), late_by = auth.uid(), late_at = now(),
  bank_status = CASE WHEN p_ok THEN bank_status ELSE 'problem' END, bank_note = CASE WHEN p_ok THEN bank_note ELSE '店长不认可这笔支出：' || left(btrim(p_note),280) END WHERE id = e.id;
 IF p_ok IS NOT TRUE THEN PERFORM _push_send(_push_finance() || _push_owners(), '❗ 店长不认可一笔支出 ' || _push_money(e.amount, e.currency), concat_ws(' · ', '付给 ' || e.payee, to_char(e.paid_on,'MM/DD'), '原因：' || left(btrim(p_note),100)), '/portal/finance.html?tab=bankout', 'exp-' || e.id); END IF;
END $$;

-- 工资：财务做好 → 提交 → 总经理 / 管理员批准 → 才能标记已发。批准后改了工资表，要重新批
CREATE OR REPLACE FUNCTION public._payroll_unapprove() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME = 'payroll_runs' THEN NEW.submitted_at := NULL; NEW.submitted_by := NULL; NEW.approved_at := NULL; NEW.approved_by := NULL; RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND to_jsonb(OLD) - 'updated_at' = to_jsonb(NEW) - 'updated_at' THEN RETURN NULL; END IF; -- 没改数字，只是重新保存
 UPDATE payroll_runs SET submitted_at = NULL, submitted_by = NULL, approved_at = NULL, approved_by = NULL WHERE id = coalesce(NEW.run_id, OLD.run_id) AND status = 'draft' AND (submitted_at IS NOT NULL OR approved_at IS NOT NULL);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS payroll_run_clean ON public.payroll_runs;
CREATE TRIGGER payroll_run_clean BEFORE INSERT ON public.payroll_runs FOR EACH ROW EXECUTE FUNCTION public._payroll_unapprove();
DROP TRIGGER IF EXISTS payroll_line_unapprove ON public.payroll_lines;
CREATE TRIGGER payroll_line_unapprove AFTER INSERT OR UPDATE OR DELETE ON public.payroll_lines FOR EACH ROW EXECUTE FUNCTION public._payroll_unapprove();
CREATE OR REPLACE FUNCTION public.payroll_submit(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE; v_net numeric;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务能提交工资表'; END IF;
 SELECT sum(net) INTO v_net FROM payroll_lines WHERE run_id = p_run;
 IF v_net IS NULL THEN RAISE EXCEPTION '工资表是空的'; END IF;
 UPDATE payroll_runs SET submitted_at = now(), submitted_by = auth.uid() WHERE id = p_run AND status = 'draft' AND approved_at IS NULL RETURNING * INTO r;
 IF r.id IS NULL THEN RAISE EXCEPTION '这个月的工资已经批准或已发，请刷新'; END IF;
 PERFORM _push_send(_push_owners(), '👥 ' || r.month || ' 工资待你批准 ' || _push_money(v_net, 'MYR'), '提交：' || _push_who(auth.uid()), '/portal/finance.html?tab=approve', 'payroll-' || r.id);
END $$;
CREATE OR REPLACE FUNCTION public.payroll_approve(p_run uuid, p_net numeric, p_ok boolean, p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE;
BEGIN
 IF NOT _is_owner() THEN RAISE EXCEPTION '工资要总经理或管理员批准'; END IF;
 SELECT * INTO r FROM payroll_runs WHERE id = p_run FOR UPDATE;
 IF r.id IS NULL OR r.status <> 'draft' OR r.submitted_at IS NULL OR r.approved_at IS NOT NULL THEN RAISE EXCEPTION '这张工资表已经处理过或改过了，请刷新'; END IF;
 IF p_net IS DISTINCT FROM (SELECT sum(net) FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表刚刚改过，请刷新再批'; END IF;
 IF p_ok THEN UPDATE payroll_runs SET approved_at = now(), approved_by = auth.uid() WHERE id = p_run;
 ELSE IF btrim(coalesce(p_note,'')) = '' THEN RAISE EXCEPTION '请写退回原因'; END IF; UPDATE payroll_runs SET submitted_at = NULL, submitted_by = NULL WHERE id = p_run; END IF;
 PERFORM _push_send(ARRAY[r.submitted_by], CASE WHEN p_ok THEN '👍 ' || r.month || ' 工资已批准，可以发了' ELSE '↩️ ' || r.month || ' 工资表被退回' END, left(btrim(coalesce(p_note,'')),200), '/portal/payroll.html', 'payroll-' || r.id);
END $$;
CREATE OR REPLACE FUNCTION public.payroll_set_paid(p_run uuid, p_paid boolean, p_paid_on date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务和管理层能发工资' USING ERRCODE = '42501'; END IF;
 IF p_paid AND NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表是空的'; END IF;
 IF p_paid AND EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run AND net < 0) THEN RAISE EXCEPTION '有人实发是负数，请先核对扣款'; END IF;
 IF p_paid AND NOT _is_owner() AND NOT EXISTS (SELECT 1 FROM payroll_runs WHERE id = p_run AND approved_at IS NOT NULL) THEN RAISE EXCEPTION '工资表还没批准，不能发。请先提交，等总经理或管理员批准'; END IF;
 UPDATE payroll_runs SET approved_at = CASE WHEN p_paid THEN coalesce(approved_at, now()) END, approved_by = CASE WHEN p_paid THEN coalesce(approved_by, auth.uid()) END, submitted_at = CASE WHEN p_paid THEN submitted_at END, status = CASE WHEN p_paid THEN 'paid' ELSE 'draft' END,
  paid_on = CASE WHEN p_paid THEN coalesce(p_paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) END,
  paid_by = CASE WHEN p_paid THEN auth.uid() END
 WHERE id = p_run;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这个月的工资表'; END IF;
END $function$;

-- 收款有没有真的到银行：门店登记收了多少、财务确认到账多少
CREATE OR REPLACE FUNCTION public.finance_receipt_check() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以看'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.currency = 'MYR' DESC, q.currency, q.month) FROM (
  SELECT x.currency, m.month, count(*) n, sum(x.amount) registered, coalesce(sum(x.amount) FILTER (WHERE x.st = 'ok'),0) confirmed,
   coalesce(sum(x.amount) FILTER (WHERE x.st = 'problem'),0) problem, coalesce(sum(x.amount) FILTER (WHERE x.st IS NULL),0) waiting, count(*) FILTER (WHERE x.st IS DISTINCT FROM 'ok') todo,
   (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - min(x.paid_on) FILTER (WHERE x.st IS DISTINCT FROM 'ok') oldest_days
  FROM (SELECT 'MYR' currency, amount, paid_on, reconcile_status st FROM renovation_payments WHERE kind = 'receipt' AND voided_at IS NULL
   UNION ALL SELECT currency, amount, paid_on, reconcile_status FROM order_finance_items WHERE kind = 'receipt' AND voided_at IS NULL) x
  CROSS JOIN LATERAL (SELECT 'all' AS month UNION ALL SELECT 'now' WHERE x.paid_on >= date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) m GROUP BY 1, 2) q),'[]');
END $$;

CREATE OR REPLACE FUNCTION public.finance_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE fin boolean := public._is_finance(); admin boolean := EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'superadmin'));
BEGIN
 RETURN jsonb_build_object(
  -- 待批准：能批这家门店的；自己提交的不算（管理员除外）
  'approve', (SELECT count(*) FROM renovation_expenses e WHERE e.status = 'pending' AND public._expense_manager(e.store_id) AND (admin OR e.created_by <> auth.uid())) + public._approvals_waiting(),
  'pay', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'approved') ELSE 0 END,
  'bankout', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND bank_status IS DISTINCT FROM 'ok') ELSE 0 END,
  'recon', CASE WHEN fin THEN (SELECT count(*) FROM renovation_payments WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok')
   + (SELECT count(*) FROM order_finance_items WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok') + (SELECT count(*) FROM order_finance_refunds WHERE status = 'open' AND approved_at IS NOT NULL) ELSE 0 END,
  'stmt', CASE WHEN fin THEN public.finance_statement_status() ELSE '{}'::jsonb END,
  'unattr', CASE WHEN fin THEN public.finance_unattributed_counts() ELSE '{}'::jsonb END);
END $function$;
CREATE OR REPLACE FUNCTION public.staff_today()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me profiles; mgr boolean; admin boolean;
BEGIN
 SELECT * INTO me FROM profiles WHERE id = auth.uid();
 IF me.id IS NULL OR me.active = false THEN RETURN '{}'::jsonb; END IF;
 mgr := me.role IN ('store_manager', 'regional_manager', 'general_manager', 'admin', 'superadmin');
 admin := me.role IN ('admin', 'superadmin');
 RETURN jsonb_build_object(
  'role', me.role,
  'refund_approve', public._approvals_waiting(),
  -- 能对账的人：首页直接看到还有几笔收款没确认到账
  'recon', CASE WHEN public._is_finance() THEN (SELECT count(*) FROM renovation_payments WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok')
   + (SELECT count(*) FROM order_finance_items WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok') + (SELECT count(*) FROM order_finance_refunds WHERE status = 'open' AND approved_at IS NOT NULL) END,
  'approve', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_expenses e WHERE e.status = 'pending' AND public._expense_manager(e.store_id) AND (admin OR e.created_by <> auth.uid())) ELSE 0 END,
  'cash', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_payments r JOIN renovation_projects p ON p.id = r.project_id
    WHERE r.voided_at IS NULL AND r.verified_at IS NULL AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'issue_confirm', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_site_entries s JOIN renovation_projects p ON p.id = s.project_id
    WHERE s.kind = 'issue' AND s.status = 'resolved' AND p.state IN ('confirmed', 'executing') AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'delay_confirm', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_site_entries s JOIN renovation_projects p ON p.id = s.project_id
    WHERE s.kind IN ('delay', 'pause') AND s.status = 'open' AND p.state IN ('confirmed', 'executing') AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'recon_problem', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_payments r JOIN renovation_projects p ON p.id = r.project_id
    WHERE r.voided_at IS NULL AND r.reconcile_status = 'problem' AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'overdue', (SELECT count(*) FROM orders o WHERE o.deadline_at < now() AND o.status NOT IN ('completed', 'closed', 'cancelled', 'after_sales', 'draft')
    AND (CASE WHEN mgr THEN admin OR me.role = 'general_manager' OR o.store_id = me.store_id OR (me.role = 'regional_manager' AND EXISTS (SELECT 1 FROM stores st WHERE st.id = o.store_id AND st.region = me.region)) ELSE (o.staff_id = auth.uid() OR o.follower_id = auth.uid()) END)),
  'my_rejected', (SELECT count(*) FROM renovation_expenses e WHERE e.created_by = auth.uid() AND e.status = 'rejected' AND e.created_at > now() - interval '14 days'));
END $function$;
REVOKE ALL ON FUNCTION public._is_owner(), public._push_owners(), public._approvals_waiting(), public._expense_reapprove(), public._expense_late_review(), public._payroll_unapprove(), public._order_finance_refund_sync(uuid,numeric), public._push_on_order_finance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.renovation_refund_request(uuid,numeric,integer,text,text), public.refund_approve(uuid,numeric,numeric,text,text), public.refund_return(uuid,text), public.renovation_refund_status(uuid), public.approval_list(), public.expense_late_act(uuid,boolean,text), public.payroll_submit(uuid), public.payroll_approve(uuid,numeric,boolean,text), public.finance_receipt_check() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_refund_request(uuid,numeric,integer,text,text), public.refund_approve(uuid,numeric,numeric,text,text), public.refund_return(uuid,text), public.renovation_refund_status(uuid), public.approval_list(), public.expense_late_act(uuid,boolean,text), public.payroll_submit(uuid), public.payroll_approve(uuid,numeric,boolean,text), public.finance_receipt_check() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
