-- 整装收款：财务对账（2026-12-01）
-- 每笔收款多一个「财务对账」状态：财务（主职位或兼任财务）/ 总经理及以上核对银行流水后标记「对账无误」或「有问题」。
-- 不改原来的收款登记、核对现金、作废规则。可重复执行。
BEGIN;

-- 对账状态（加列，不动原有字段）
ALTER TABLE public.renovation_payments ADD COLUMN IF NOT EXISTS reconciled_at timestamptz;
ALTER TABLE public.renovation_payments ADD COLUMN IF NOT EXISTS reconciled_by uuid REFERENCES public.profiles(id);
ALTER TABLE public.renovation_payments ADD COLUMN IF NOT EXISTS reconcile_status text CHECK (reconcile_status IN ('ok','problem'));
ALTER TABLE public.renovation_payments ADD COLUMN IF NOT EXISTS reconcile_note text NOT NULL DEFAULT '';

-- 财务待对账列表：未作废、还没对账（或标了有问题）的收退款，所有门店
CREATE OR REPLACE FUNCTION public.renovation_payment_reconcile_list(p_scope text DEFAULT 'todo')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务可以对账'; END IF;
 RETURN coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (
  SELECT jsonb_build_object('id', e.id, 'project_id', p.id, 'contract_no', p.contract_no, 'customer_name', p.customer_name,
   'store', (SELECT s.name FROM stores s WHERE s.id = p.store_id), 'kind', e.kind, 'amount', e.amount, 'method', e.method,
   'paid_on', e.paid_on, 'reference', e.reference, 'note', e.note, 'verified', e.verified_at IS NOT NULL,
   'created_by', (SELECT pr.name FROM profiles pr WHERE pr.id = e.created_by), 'created_at', e.created_at,
   'reconcile_status', e.reconcile_status, 'reconcile_note', e.reconcile_note, 'reconciled_at', e.reconciled_at ) x
  FROM renovation_payments e JOIN renovation_projects p ON p.id = e.project_id
  WHERE e.voided_at IS NULL AND (CASE WHEN p_scope = 'done' THEN e.reconcile_status = 'ok' AND e.reconciled_at > now() - interval '60 days'
   ELSE e.reconcile_status IS DISTINCT FROM 'ok' END)
  ORDER BY e.created_at DESC LIMIT 300) q), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.renovation_payment_reconcile_list(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_payment_reconcile_list(text) TO authenticated;

-- 财务标记：ok = 对账无误；problem = 有问题（必须写说明，门店能看到）
CREATE OR REPLACE FUNCTION public.renovation_payment_reconcile(p_payment uuid, p_status text, p_note text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e public.renovation_payments;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务可以对账'; END IF;
 IF p_status NOT IN ('ok', 'problem') THEN RAISE EXCEPTION '状态不对'; END IF;
 IF p_status = 'problem' AND btrim(coalesce(p_note, '')) = '' THEN RAISE EXCEPTION '请写明哪里对不上'; END IF;
 SELECT * INTO e FROM public.renovation_payments WHERE id = p_payment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔收款'; END IF;
 IF e.voided_at IS NOT NULL THEN RAISE EXCEPTION '这笔收款已作废'; END IF;
 UPDATE public.renovation_payments SET reconcile_status = p_status, reconcile_note = left(btrim(coalesce(p_note, '')), 500),
  reconciled_at = now(), reconciled_by = auth.uid() WHERE id = p_payment;
 INSERT INTO public.renovation_audit(project_id, actor, action, payload)
 VALUES (e.project_id, auth.uid(), 'payment_reconcile', jsonb_build_object('payment_id', e.id, 'status', p_status, 'note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.renovation_payment_reconcile(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_payment_reconcile(uuid, text, text) TO authenticated;

COMMIT;
