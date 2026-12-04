-- 请款用外币付（2026-12-04）
-- 在国外买材料，用人民币等外币付款：请款时填外币金额 + 汇率，系统折成马币（整装单 / 订单的成本、毛利都按折算后的金额算）。
-- 提交时的汇率是预估；财务付款时填「付款当天实际汇率」，金额按实际汇率重算并锁定。原币金额、预估汇率、实际汇率都留着。
-- 依赖 renovation_expenses_migration.sql。可重复执行。
BEGIN;
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS orig_currency text CHECK (orig_currency ~ '^[A-Z]{3}$');
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS orig_amount numeric(14,2) CHECK (orig_amount > 0);
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS fx_rate numeric(14,6) CHECK (fx_rate > 0);
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS fx_est_rate numeric(14,6) CHECK (fx_est_rate > 0);
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS fx_final boolean NOT NULL DEFAULT false;

-- p_final = false：请款人刚提交后记下原币和预估汇率（金额必须等于 原币 × 汇率）
-- p_final = true ：财务按付款当天实际汇率重算马币金额（付款前，或财务直接登记已付款时）
CREATE OR REPLACE FUNCTION public.renovation_expense_fx(p_id uuid, p_currency text, p_orig numeric, p_rate numeric, p_final boolean DEFAULT false)
RETURNS public.renovation_expenses LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE; v_cur text := upper(btrim(coalesce(p_currency, ''))); v_amt numeric;
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这笔请款'; END IF;
 IF v_cur !~ '^[A-Z]{3}$' OR v_cur = e.currency THEN RAISE EXCEPTION '外币币种不对'; END IF;
 IF coalesce(p_orig, 0) <= 0 OR coalesce(p_rate, 0) <= 0 OR p_rate > 1000 THEN RAISE EXCEPTION '请填外币金额和汇率'; END IF;
 v_amt := round(p_orig * p_rate, 2);
 IF NOT p_final THEN
  IF e.created_by <> auth.uid() OR e.orig_currency IS NOT NULL OR e.created_at < now() - interval '10 minutes' THEN RAISE EXCEPTION '不能这样改'; END IF;
  IF abs(v_amt - e.amount) > 0.01 THEN RAISE EXCEPTION '金额和 外币 × 汇率 对不上'; END IF;
  UPDATE renovation_expenses SET orig_currency = v_cur, orig_amount = round(p_orig, 2), fx_rate = p_rate, fx_est_rate = p_rate,
   fx_final = (status = 'paid') WHERE id = e.id RETURNING * INTO e;
 ELSE
  IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能填实际汇率'; END IF;
  IF e.status NOT IN ('pending', 'approved', 'paid') THEN RAISE EXCEPTION '已退回或已作废的不用填'; END IF;
  IF e.fx_final AND e.status = 'paid' AND e.paid_at < now() - interval '10 minutes' THEN RAISE EXCEPTION '已付款并锁定了实际汇率'; END IF;
  IF e.orig_currency IS NOT NULL AND e.orig_currency <> v_cur THEN RAISE EXCEPTION '币种和提交时不一样（%）', e.orig_currency; END IF;
  UPDATE renovation_expenses SET orig_currency = v_cur, orig_amount = round(p_orig, 2), fx_rate = p_rate, fx_est_rate = coalesce(fx_est_rate, p_rate),
   fx_final = true, amount = v_amt, sst = least(sst, v_amt) WHERE id = e.id RETURNING * INTO e;
 END IF;
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.renovation_expense_fx(uuid, text, numeric, numeric, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_fx(uuid, text, numeric, numeric, boolean) TO authenticated;
COMMIT;
