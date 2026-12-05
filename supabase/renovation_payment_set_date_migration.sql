-- 财务改收款日期（2026-12-05）
-- 门店登记的收款日期错了（例如两笔都记成 8 月 28 日，实际一笔是 8 月 30 日），财务对照银行流水后可以自己改。
-- 只有财务能改；必须写原因；已作废的不能改；改前改后的日期写进整装项目操作记录。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public.renovation_payment_set_date(p_payment uuid, p_date date, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e public.renovation_payments;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务可以改收款日期'; END IF;
 IF p_date IS NULL THEN RAISE EXCEPTION '请填新的收款日期'; END IF;
 IF p_date > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '收款日期不能是将来'; END IF;
 IF p_date < date '2020-01-01' THEN RAISE EXCEPTION '收款日期不对'; END IF;
 IF btrim(coalesce(p_reason, '')) = '' THEN RAISE EXCEPTION '请写改日期的原因'; END IF;
 SELECT * INTO e FROM public.renovation_payments WHERE id = p_payment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔收款'; END IF;
 IF e.voided_at IS NOT NULL THEN RAISE EXCEPTION '这笔收款已作废'; END IF;
 IF e.paid_on = p_date THEN RETURN; END IF;
 UPDATE public.renovation_payments SET paid_on = p_date WHERE id = p_payment;
 INSERT INTO public.renovation_audit(project_id, actor, action, payload)
 VALUES (e.project_id, auth.uid(), 'payment_set_date', jsonb_build_object('payment_id', e.id, 'from', e.paid_on, 'to', p_date, 'reason', left(btrim(p_reason), 300)));
END $$;
REVOKE ALL ON FUNCTION public.renovation_payment_set_date(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_payment_set_date(uuid, date, text) TO authenticated;
COMMIT;
