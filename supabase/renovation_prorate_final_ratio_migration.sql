-- Run after renovation_prorate_skip_paid_migration.sql. Safe to run again.
-- 2026-12-20: the final installment is always its contract share (e.g. 5%) of the current project
-- total. Installments with any payment stay as they are; the other unpaid installments take the
-- rest by the contract ratio. The unpaid amounts are worked out afresh from the total, so what an
-- earlier rule did to them (deductions before 2026-11-13 came off the final installment first)
-- no longer carries over. Whole ringgit; the remainder and cents go to the last unpaid installment.
BEGIN;

-- New plan after adding p_delta (negative for a deduction). Raises if there is no room.
CREATE OR REPLACE FUNCTION public._reno_prorate_plan(p_id uuid,p_delta numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE;plan jsonb;base jsonb;n integer;i integer;amt numeric[];paid numeric[];w numeric[];
 open integer[];share numeric[];remaining numeric;sw numeric;acc numeric;last integer;clamped boolean;room numeric;got numeric;
 total numeric:=0;allw numeric:=0;rest numeric;final numeric:=0;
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
  paid[i]:=got;total:=total+amt[i];allw:=allw+w[i];
  IF paid[i]=0 THEN open:=open||i; END IF;
 END LOOP;
 total:=total+round(p_delta,2);
 IF coalesce(array_length(open,1),0)>0 THEN
  -- What the untouched installments have to add up to.
  rest:=total;FOR i IN 1..n LOOP IF NOT i=ANY(open) THEN rest:=rest-amt[i]; END IF; END LOOP;
  IF rest<0 THEN RAISE EXCEPTION '原合同已没有未付清的期数可以调整，请先核对收退款'; END IF;
  last:=open[array_length(open,1)];
  IF last=n AND allw>0 THEN final:=least(rest,trunc(total*w[n]/allw)); END IF;
  sw:=0;FOREACH i IN ARRAY open LOOP IF i<>n THEN sw:=sw+w[i]; END IF; END LOOP;
  acc:=0;
  FOREACH i IN ARRAY open LOOP
   IF i=last THEN amt[i]:=rest-acc;
   ELSE amt[i]:=CASE WHEN sw>0 THEN trunc((rest-final)*w[i]/sw) ELSE 0 END;acc:=acc+amt[i]; END IF;
  END LOOP;
 ELSE
  -- Every installment already has money on it: part-paid ones take the change by ratio.
  FOR i IN 1..n LOOP IF paid[i]<amt[i] THEN open:=open||i; END IF; END LOOP;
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
 END IF;
 FOR i IN 1..n LOOP
  plan:=jsonb_set(plan,ARRAY[(i-1)::text],(plan->(i-1))||jsonb_build_object('amount',amt[i],'contract_amount',w[i]));
 END LOOP;
 RETURN plan;
END;$$;
REVOKE ALL ON FUNCTION public._reno_prorate_plan(uuid,numeric) FROM PUBLIC;

-- Correct every project that already has signed changes. Totals stay the same; the old plan is kept
-- in the audit log.
DROP TABLE IF EXISTS pg_temp.reno_final_ratio_result;
CREATE TEMP TABLE reno_final_ratio_result(contract_no text,customer_name text,n integer,old_amount numeric,new_amount numeric);
DO $$
DECLARE r record;plan jsonb;
BEGIN
 FOR r IN SELECT * FROM renovation_projects WHERE adjusted_payments IS NOT NULL AND jsonb_array_length(adjusted_payments)>0 FOR UPDATE LOOP
  BEGIN plan:=_reno_prorate_plan(r.id,0);
  EXCEPTION WHEN others THEN RAISE EXCEPTION '项目 % 无法重新分摊：%',r.contract_no,SQLERRM; END;
  CONTINUE WHEN (SELECT jsonb_agg((x->>'amount')::numeric ORDER BY o) FROM jsonb_array_elements(plan) WITH ORDINALITY e(x,o))
   =(SELECT jsonb_agg((x->>'amount')::numeric ORDER BY o) FROM jsonb_array_elements(r.adjusted_payments) WITH ORDINALITY e(x,o));
  UPDATE renovation_projects SET adjusted_payments=plan,revision=revision+1,updated_at=now() WHERE id=r.id;
  INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(r.id,NULL,'installments_final_ratio_corrected',jsonb_build_object('before',r.adjusted_payments,'after',plan));
  INSERT INTO reno_final_ratio_result SELECT r.contract_no,r.customer_name,o,(x->>'amount')::numeric,(plan->(o::integer-1)->>'amount')::numeric
   FROM jsonb_array_elements(r.adjusted_payments) WITH ORDINALITY e(x,o);
 END LOOP;
END$$;
COMMIT;

-- What changed (empty when nothing needed correcting).
SELECT contract_no AS "合同号",customer_name AS "客户",n AS "第几期",old_amount AS "原来应付",new_amount AS "现在应付",new_amount-old_amount AS "变化"
FROM reno_final_ratio_result ORDER BY contract_no,n;
