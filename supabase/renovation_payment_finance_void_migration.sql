-- 财务作废重复收款（2026-12-06）
-- 财务对账时发现门店重复登记了收款，可以自己作废（原来只有店长及以上能作废）。
-- 只能作废「收款」（退款仍由店长处理）；必须写原因；和店长作废一样：重新核对各期合计、项目版本号 +1、写操作记录。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.renovation_payment_finance_void(p_payment uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e public.renovation_payments;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务可以在对账时作废收款'; END IF;
 IF coalesce(length(btrim(p_reason)), 0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION '请填写作废原因（最多500字）'; END IF;
 SELECT * INTO e FROM public.renovation_payments WHERE id = p_payment;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔收款'; END IF;
 PERFORM 1 FROM public.renovation_projects WHERE id = e.project_id FOR UPDATE;
 SELECT * INTO e FROM public.renovation_payments WHERE id = p_payment FOR UPDATE;
 IF e.voided_at IS NOT NULL THEN RAISE EXCEPTION '这笔收款已作废'; END IF;
 IF e.kind <> 'receipt' THEN RAISE EXCEPTION '退款记录请由店长作废'; END IF;
 UPDATE public.renovation_payments SET voided_by = auth.uid(), voided_at = now(), void_reason = btrim(p_reason)
  WHERE id = p_payment RETURNING * INTO e;
 PERFORM public._reno_check_installment_totals(e.project_id);
 UPDATE public.renovation_projects SET revision = revision + 1, updated_at = now() WHERE id = e.project_id;
 INSERT INTO public.renovation_audit(project_id, actor, action, payload)
 VALUES (e.project_id, auth.uid(), 'payment_void', to_jsonb(e) || jsonb_build_object('by_finance', true));
END $$;
REVOKE ALL ON FUNCTION public.renovation_payment_finance_void(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_payment_finance_void(uuid, text) TO authenticated;
COMMIT;
