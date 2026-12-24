-- order_addon_spread_migration.sql  (2026-12-25)
-- 已有收款的分期订单，之后补录商品加了钱：加的钱平均分到还没收的几期，已收的那几期不变。
-- 以前是按百分比重算，首期少收的部分全部落在最后一期。还没有收款的单不受影响，照旧按百分比。
-- orders.pay_adjust：每期另外加多少（和 pay_splits 对应），只由触发器写。可重复运行。
-- 替换 order_drafts_migration.sql 的 _order_payment_quote；之后如重跑那个文件，要再跑一次本文件。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pay_adjust jsonb;

CREATE OR REPLACE FUNCTION public._spread_order_addon()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n integer; due integer[]; k integer; delta numeric; each numeric; adj numeric[]; i integer; me profiles%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF current_setting('houzy.pay_adjust_rpc',true) IS NOT DISTINCT FROM 'on' THEN RETURN NEW; END IF;
 NEW.pay_adjust:=OLD.pay_adjust;
 -- 分期重新设过，之前分摊的作废
 IF to_jsonb(NEW)->'pay_splits' IS DISTINCT FROM to_jsonb(OLD)->'pay_splits' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF NEW.amount IS NULL OR OLD.amount IS NULL OR NEW.amount<=OLD.amount OR OLD.status='draft' OR OLD.draft_pending
  OR jsonb_typeof(to_jsonb(NEW)->'pay_splits') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
 n:=jsonb_array_length(to_jsonb(NEW)->'pay_splits');
 IF n<2 OR NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=NEW.id) THEN RETURN NEW; END IF;
 SELECT array_agg(g ORDER BY g) INTO due FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=NEW.id AND p.seq=g);
 k:=coalesce(array_length(due,1),0);
 IF k=0 THEN RETURN NEW; END IF;
 IF jsonb_typeof(OLD.pay_adjust)='array' AND jsonb_array_length(OLD.pay_adjust)=n THEN
  SELECT array_agg(v::numeric ORDER BY o) INTO adj FROM jsonb_array_elements_text(OLD.pay_adjust) WITH ORDINALITY t(v,o);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 delta:=NEW.amount-OLD.amount; each:=round(delta/k,2);
 FOR i IN 1..k LOOP adj[due[i]]:=adj[due[i]]+CASE WHEN i=k THEN delta-each*(k-1) ELSE each END; END LOOP;
 NEW.pay_adjust:=to_jsonb(adj);
 SELECT * INTO me FROM profiles WHERE id=auth.uid();
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,
  '订单金额 '||to_char(OLD.amount,'FM999999990.00')||' → '||to_char(NEW.amount,'FM999999990.00')||'，加的 '||to_char(delta,'FM999999990.00')
  ||' 平均分到还没收的第 '||array_to_string(due,'、')||' 期');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._spread_order_addon() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_spread_order_addon ON public.orders;
CREATE TRIGGER trg_spread_order_addon BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public._spread_order_addon();

CREATE OR REPLACE FUNCTION public._order_payment_quote(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;doc jsonb;currency text;n integer;splits numeric[];s integer;total numeric;recorded numeric;due numeric;
 stop_with text;each numeric;adj numeric[];
BEGIN
 SELECT * INTO o FROM orders WHERE id=p_order;
 IF o.id IS NULL THEN RETURN jsonb_build_object('payable',false,'reason','not_found'); END IF;
 doc:=to_jsonb(o);currency:=upper(coalesce(doc->>'currency','MYR'));total:=o.amount;
 IF o.status='draft' OR o.draft_pending THEN stop_with:='draft';
 ELSIF lower(coalesce(o.status,'')) IN ('cancelled','canceled','closed','void','refunded') THEN stop_with:='closed';
 ELSIF o.status='pending_payment' AND o.payment_status='unpaid' AND _order_hold_deadline(o.id)<=now()
  AND NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order) THEN stop_with:='expired';
 ELSIF currency<>'MYR' THEN stop_with:='currency';
 ELSIF coalesce(total,0)<=0 THEN stop_with:='invalid_amount';
 ELSIF o.payment_status='paid' OR lower(coalesce(doc->>'hitpay_status','')) IN ('completed','paid','succeeded','success') THEN stop_with:='paid';
 ELSIF lower(coalesce(doc->>'hitpay_status',''))='review' THEN stop_with:='review';
 ELSIF EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order AND method='cash' AND verified_at IS NULL) THEN stop_with:='pending_verify';
 END IF;
 IF stop_with IS NOT NULL THEN RETURN jsonb_build_object('payable',false,'reason',stop_with); END IF;
 IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN
  SELECT array_agg((v)::numeric ORDER BY i) INTO splits FROM jsonb_array_elements_text(doc->'pay_splits') WITH ORDINALITY t(v,i);
  n:=array_length(splits,1);
 ELSE
  n:=greatest(coalesce((doc->>'installments')::integer,1),1);each:=floor(100.0/n);
  splits:=array_fill(each,ARRAY[n]);splits[n]:=100-each*(n-1);
 END IF;
 -- 补录加的钱单独分摊：先按百分比算原来的金额，再加这一期分到的
 IF jsonb_typeof(o.pay_adjust)='array' AND jsonb_array_length(o.pay_adjust)=n THEN
  SELECT array_agg((v)::numeric ORDER BY i) INTO adj FROM jsonb_array_elements_text(o.pay_adjust) WITH ORDINALITY t(v,i);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 SELECT min(g) INTO s FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=p_order AND p.seq=g);
 IF s IS NULL THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 SELECT coalesce(sum(p.amount),0) INTO recorded FROM order_payments p WHERE p.order_id=p_order;
 due:=CASE WHEN s=n THEN total-recorded ELSE round((total-(SELECT sum(v) FROM unnest(adj) v))*splits[s]/100,2)+adj[s] END;
 IF due<=0 THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 RETURN jsonb_build_object('payable',true,'seq',s,'installments',n,'pct',splits[s],'amount',due,'currency',currency,'order_no',o.order_no);
END $$;
REVOKE ALL ON FUNCTION public._order_payment_quote(uuid) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
