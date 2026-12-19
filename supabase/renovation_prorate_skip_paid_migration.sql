-- Run after renovation_prorate_installments_migration.sql. Safe to run again.
-- 2026-12-19: an installment that already has any payment (confirmed or waiting to be checked)
-- no longer takes a share of a signed addition or deduction. The change goes only to the
-- installments with nothing paid yet, by the contract ratio. Part-paid installments take a share
-- only when no installment is untouched.

-- New plan after adding p_delta (negative for a deduction). Raises if there is no room.
CREATE OR REPLACE FUNCTION public._reno_prorate_plan(p_id uuid,p_delta numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE;plan jsonb;base jsonb;n integer;i integer;amt numeric[];paid numeric[];w numeric[];
 open integer[];share numeric[];remaining numeric;sw numeric;acc numeric;last integer;clamped boolean;room numeric;got numeric;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id=p_id;
 plan:=coalesce(p.adjusted_payments,p.snapshot->'payments','[]'::jsonb);base:=coalesce(p.snapshot->'payments','[]'::jsonb);n:=jsonb_array_length(plan);
 IF n=0 THEN RAISE EXCEPTION '合同没有付款计划，无法调整各期金额'; END IF;
 FOR i IN 1..n LOOP
  amt[i]:=(plan->(i-1)->>'amount')::numeric;
  w[i]:=greatest(coalesce((plan->(i-1)->>'contract_amount')::numeric,(base->(i-1)->>'amount')::numeric,amt[i]),0);
  SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END) FILTER(WHERE verified_at IS NOT NULL),0)
   +coalesce(sum(amount) FILTER(WHERE verified_at IS NULL),0) INTO got
  FROM _reno_payment_lines(p_id) WHERE installment=i AND voided_at IS NULL;
  paid[i]:=got;
  IF paid[i]=0 THEN open:=open||i; END IF;
 END LOOP;
 -- Only when every installment already has money on it do part-paid ones take the change.
 IF coalesce(array_length(open,1),0)=0 THEN FOR i IN 1..n LOOP IF paid[i]<amt[i] THEN open:=open||i; END IF; END LOOP; END IF;
 remaining:=round(p_delta,2);
 WHILE remaining<>0 LOOP
  IF coalesce(array_length(open,1),0)=0 THEN RAISE EXCEPTION '原合同已没有未付清的期数可以调整，请先核对收退款'; END IF;
  sw:=0;FOREACH i IN ARRAY open LOOP sw:=sw+w[i]; END LOOP;
  last:=open[array_length(open,1)];acc:=0;clamped:=false;
  FOREACH i IN ARRAY open LOOP
   IF i=last THEN share[i]:=remaining-acc;
   ELSE share[i]:=trunc(remaining*CASE WHEN sw>0 THEN w[i]/sw ELSE 1.0/array_length(open,1) END);acc:=acc+share[i]; END IF;
  END LOOP;
  -- An installment never drops below what has already been paid on it; the rest moves to the others.
  FOREACH i IN ARRAY open LOOP
   IF amt[i]+share[i]<paid[i] THEN room:=paid[i]-amt[i];amt[i]:=paid[i];remaining:=remaining-room;open:=array_remove(open,i);clamped:=true;EXIT; END IF;
  END LOOP;
  IF NOT clamped THEN FOREACH i IN ARRAY open LOOP amt[i]:=amt[i]+share[i]; END LOOP;remaining:=0; END IF;
 END LOOP;
 FOR i IN 1..n LOOP
  plan:=jsonb_set(plan,ARRAY[(i-1)::text],(plan->(i-1))||jsonb_build_object('amount',amt[i],'contract_amount',w[i]));
 END LOOP;
 RETURN plan;
END;$$;
REVOKE ALL ON FUNCTION public._reno_prorate_plan(uuid,numeric) FROM PUBLIC;

-- One-off correction for plans signed under the old rule: a part-paid installment that was raised
-- above its contract amount goes back to max(contract amount, paid); the released amount is spread
-- over the untouched installments by the rule above. Project totals do not change.
DO $$
DECLARE r record;plan jsonb;n integer;i integer;amt numeric;base numeric;got numeric;released numeric;
BEGIN
 FOR r IN SELECT id FROM renovation_projects WHERE adjusted_payments IS NOT NULL LOOP
  SELECT adjusted_payments INTO plan FROM renovation_projects WHERE id=r.id;
  n:=jsonb_array_length(plan);released:=0;
  FOR i IN 1..n LOOP
   amt:=(plan->(i-1)->>'amount')::numeric;base:=(plan->(i-1)->>'contract_amount')::numeric;
   CONTINUE WHEN base IS NULL OR amt<=base;
   SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END) FILTER(WHERE verified_at IS NOT NULL),0)
    +coalesce(sum(amount) FILTER(WHERE verified_at IS NULL),0) INTO got
   FROM _reno_payment_lines(r.id) WHERE installment=i AND voided_at IS NULL;
   CONTINUE WHEN got<=0 OR got>=amt;
   released:=released+amt-greatest(base,got);
   plan:=jsonb_set(plan,ARRAY[(i-1)::text],(plan->(i-1))||jsonb_build_object('amount',greatest(base,got)));
  END LOOP;
  CONTINUE WHEN released=0;
  UPDATE renovation_projects SET adjusted_payments=plan WHERE id=r.id;
  BEGIN
   UPDATE renovation_projects SET adjusted_payments=_reno_prorate_plan(r.id,released),revision=revision+1,updated_at=now() WHERE id=r.id;
  EXCEPTION WHEN others THEN RAISE EXCEPTION '项目 % 无法重新分摊：%',r.id,SQLERRM;
  END;
  RAISE NOTICE '项目 % 已把 RM% 从已付款的期挪到未付款的期',r.id,released;
 END LOOP;
END$$;
