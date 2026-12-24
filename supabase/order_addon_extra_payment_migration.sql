-- order_addon_extra_payment_migration.sql  (2026-12-25)
-- 全部期数收齐后才补录加钱：后面自动多一期「补录款」（pay_splits 里记 0，应收金额在 pay_adjust），订单变回部分付款。
-- 补录款没收前再补录，加进同一期；收了再补录，再多一期。已完成、质保、关闭、取消的单不加，另开补件单。
-- 先跑 order_addon_spread_migration.sql。替换 hitpay_record_payment、_pay_stage_unpaid_seq、_spread_order_addon；
-- 之后如重跑较早定义它们的文件，要再跑一次本文件。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
-- 补录款可以排在第 5 期之后，比例为 0；开单和改分期仍然最多 5 期、每期至少 1%（order_set_pay_plan 检查）
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_installments_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_installments_check CHECK (installments BETWEEN 1 AND 20);
ALTER TABLE public.order_payments DROP CONSTRAINT IF EXISTS order_payments_seq_check;
ALTER TABLE public.order_payments ADD CONSTRAINT order_payments_seq_check CHECK (seq BETWEEN 1 AND 20);
ALTER TABLE public.order_payments DROP CONSTRAINT IF EXISTS order_payments_pct_check;
ALTER TABLE public.order_payments ADD CONSTRAINT order_payments_pct_check CHECK (pct BETWEEN 0 AND 100);

-- 还有没收（或现金没核对）的补录款
CREATE OR REPLACE FUNCTION public._order_extra_due(p_order uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM orders o, unnest(_order_splits(to_jsonb(o)->'pay_splits',o.installments)) WITH ORDINALITY t(v,i)
  WHERE o.id=p_order AND v=0 AND NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=o.id AND p.seq=i AND (p.method IS DISTINCT FROM 'cash' OR p.verified_at IS NOT NULL)));
$$;
REVOKE ALL ON FUNCTION public._order_extra_due(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._spread_order_addon()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s numeric[]; n integer; due integer[]; k integer; delta numeric; each numeric; adj numeric[]; i integer; me profiles%ROWTYPE; note text; stage text; stages jsonb;
BEGIN
 IF TG_OP='INSERT' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF current_setting('houzy.pay_adjust_rpc',true) IS NOT DISTINCT FROM 'on' THEN RETURN NEW; END IF;
 NEW.pay_adjust:=OLD.pay_adjust;
 -- 分期重新设过，之前分摊的作废
 IF to_jsonb(NEW)->'pay_splits' IS DISTINCT FROM to_jsonb(OLD)->'pay_splits' THEN NEW.pay_adjust:=NULL; RETURN NEW; END IF;
 IF NEW.amount IS NULL OR OLD.amount IS NULL OR NEW.amount=OLD.amount OR OLD.status='draft' OR OLD.draft_pending
  OR NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=NEW.id) THEN RETURN NEW; END IF;
 s:=_order_splits(to_jsonb(NEW)->'pay_splits',NEW.installments); n:=array_length(s,1);
 SELECT array_agg(g ORDER BY g) INTO due FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=NEW.id AND p.seq=g);
 k:=coalesce(array_length(due,1),0);
 IF jsonb_typeof(OLD.pay_adjust)='array' AND jsonb_array_length(OLD.pay_adjust)=n THEN
  SELECT array_agg(v::numeric ORDER BY o) INTO adj FROM jsonb_array_elements_text(OLD.pay_adjust) WITH ORDINALITY t(v,o);
 ELSE adj:=array_fill(0::numeric,ARRAY[n]); END IF;
 SELECT * INTO me FROM profiles WHERE id=auth.uid();
 delta:=NEW.amount-OLD.amount;

 IF delta<0 THEN
  -- 补录错了又删掉：还没收的补录款不用收了，把那一期拿掉，恢复结清
  IF s[n]=0 AND due=ARRAY[n] AND (SELECT sum(amount) FROM order_payments WHERE order_id=NEW.id AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL))>=NEW.amount THEN
   NEW:=jsonb_populate_record(NEW,jsonb_build_object('pay_splits',to_jsonb(s[1:n-1]),'installments',n-1,'pay_adjust',to_jsonb(adj[1:n-1]),
    'pay_stages',CASE WHEN jsonb_typeof(NEW.pay_stages)='array' THEN NEW.pay_stages-(n-1) END,'payment_status','paid'));
   INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,'订单金额调低，还没收的补录款取消');
  END IF;
  RETURN NEW;
 END IF;

 IF k>0 THEN
  each:=round(delta/k,2);
  FOR i IN 1..k LOOP adj[due[i]]:=adj[due[i]]+CASE WHEN i=k THEN delta-each*(k-1) ELSE each END; END LOOP;
  NEW.pay_adjust:=to_jsonb(adj);
  note:=CASE WHEN s[due[1]]=0 THEN ' 加到还没收的补录款' ELSE ' 平均分到还没收的第 '||array_to_string(due,'、')||' 期' END;
 ELSE
  -- 全部收齐后才加钱：后面多一期「补录款」。比例记 0，应收金额就是加的钱
  IF OLD.status IN ('completed','after_sales','closed','cancelled') OR n>=20
   OR (SELECT coalesce(sum(pct),0) FROM order_payments WHERE order_id=NEW.id)<100 THEN RETURN NEW; END IF;
  stage:=CASE WHEN OLD.status IN ('shipped','in_transit','arrived') THEN 'on_arrival' WHEN OLD.status IN ('installing','pending_confirm') THEN 'on_completion' ELSE 'before_ship' END;
  stages:=CASE WHEN jsonb_typeof(NEW.pay_stages)='array' AND jsonb_array_length(NEW.pay_stages)=n THEN NEW.pay_stages
   ELSE (SELECT jsonb_agg(CASE WHEN g=1 THEN 'null'::jsonb ELSE '"before_ship"'::jsonb END ORDER BY g) FROM generate_series(1,n) g) END;
  NEW:=jsonb_populate_record(NEW,jsonb_build_object('pay_splits',to_jsonb(s||0::numeric),'installments',n+1,'pay_adjust',to_jsonb(adj||delta),
   'pay_stages',stages||jsonb_build_array(stage),'payment_status','partial',
   -- 以前的放行只管以前的款
   'pay_stage_waivers',coalesce(NEW.pay_stage_waivers,'{}'::jsonb)-stage,
   'hitpay_status',CASE WHEN lower(coalesce(NEW.hitpay_status,'')) IN ('completed','paid','succeeded','success') THEN 'partial' ELSE NEW.hitpay_status END));
  note:=' 另立一期补录款（'||CASE stage WHEN 'before_ship' THEN '发货前收' WHEN 'on_arrival' THEN '安装前收' ELSE '签收前收' END||'），前面已收的不变';
 END IF;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(NEW.id,'',me.id,coalesce(me.role,'system'),me.name,
  '订单金额 '||to_char(OLD.amount,'FM999999990.00')||' → '||to_char(NEW.amount,'FM999999990.00')||'，加的 '||to_char(delta,'FM999999990.00')||note);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._spread_order_addon() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.hitpay_record_payment(p_request text, p_reference text, p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE l order_payment_links%ROWTYPE;o orders%ROWTYPE;q jsonb;paid numeric;expected numeric;doc jsonb;first_pct numeric;counted numeric;s integer;n integer;splits numeric[];each numeric;remaining numeric;fully boolean:=false;
BEGIN
 SELECT * INTO l FROM order_payment_links WHERE payment_request_id=p_request;
 IF l.id IS NOT NULL THEN SELECT * INTO o FROM orders WHERE id=l.order_id FOR UPDATE;
 ELSE
  SELECT * INTO o FROM orders WHERE hitpay_payment_id=p_request AND p_request IS NOT NULL FOR UPDATE;
  IF o.id IS NULL THEN SELECT * INTO o FROM orders WHERE order_no=p_reference AND p_reference IS NOT NULL FOR UPDATE; END IF;
 END IF;
 IF o.id IS NULL THEN RETURN jsonb_build_object('result','ignored'); END IF;
 SELECT * INTO l FROM order_payment_links WHERE id=l.id;
 IF l.status='paid' OR (l.id IS NULL AND o.hitpay_paid_at IS NOT NULL AND o.hitpay_payment_id=p_request) THEN RETURN jsonb_build_object('result','duplicate','order_id',o.id); END IF;
 IF l.status='review' OR (l.id IS NULL AND o.hitpay_status='review' AND o.hitpay_payment_id=p_request) THEN RETURN jsonb_build_object('result','review','order_id',o.id); END IF;
 paid:=coalesce(p_amount,l.amount);
 q:=_order_payment_quote(o.id);expected:=(q->>'amount')::numeric;
 s:=(q->>'seq')::integer;
 IF paid IS NULL OR NOT coalesce((q->>'payable')::boolean,false) OR (l.id IS NOT NULL AND (l.seq<>s OR paid<>expected)) OR (l.id IS NULL AND paid<>expected AND paid<>o.amount-(SELECT coalesce(sum(amount),0) FROM order_payments WHERE order_id=o.id)) THEN
  -- Money arrived that does not match. Never mark it paid; a person decides.
  UPDATE order_payment_links SET status='review',paid_amount=paid,paid_at=now() WHERE id=l.id;
  UPDATE orders SET hitpay_status='review' WHERE id=o.id;
  PERFORM _hitpay_log(o.id,o.status,'HitPay 收到 '||coalesce(paid::text,'未知金额')||'，与当前应收 '||coalesce(expected::text,'无')||' 不符，未计入，请店长核对');
  RETURN jsonb_build_object('result','review','order_id',o.id);
 END IF;
 doc:=to_jsonb(o);
 n:=(q->>'installments')::integer;
 IF l.id IS NULL AND paid<>expected THEN
  -- An older whole-order link settled everything still unpaid: credit each remaining installment.
  IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN
   SELECT array_agg((v)::numeric ORDER BY i) INTO splits FROM jsonb_array_elements_text(doc->'pay_splits') WITH ORDINALITY t(v,i);
  ELSE each:=floor(100.0/n);splits:=array_fill(each,ARRAY[n]);splits[n]:=100-each*(n-1); END IF;
  remaining:=paid;
  FOR s IN SELECT g FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=o.id AND p.seq=g) ORDER BY g LOOP
   each:=CASE WHEN s=n THEN remaining ELSE round(o.amount*splits[s]/100,2) END;remaining:=remaining-each;
   INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at) VALUES(o.id,s,splits[s],each,'hitpay',now(),now());
  END LOOP;
 ELSE
  INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at) VALUES(o.id,s,(q->>'pct')::numeric,paid,'hitpay',now(),now());
 END IF;
 UPDATE order_payment_links SET status='paid',paid_amount=paid,paid_at=now() WHERE id=l.id;
 UPDATE order_payment_links SET status='superseded' WHERE order_id=o.id AND status='open' AND seq=l.seq AND id<>l.id;
 SELECT coalesce(sum(pct) FILTER(WHERE method<>'cash' OR verified_at IS NOT NULL),0) INTO counted FROM order_payments WHERE order_id=o.id;
 IF jsonb_typeof(doc->'pay_splits')='array' AND jsonb_array_length(doc->'pay_splits')>0 THEN first_pct:=(doc->'pay_splits'->>0)::numeric;
 ELSE first_pct:=CASE WHEN n=1 THEN 100 ELSE floor(100.0/n) END; END IF;
 fully:=NOT coalesce((_order_payment_quote(o.id)->>'payable')::boolean,false) OR (counted>=100 AND NOT _order_extra_due(o.id));
 -- Progress only moves forward: only an order still awaiting payment becomes paid.
 UPDATE orders SET payment_status=CASE WHEN fully THEN 'paid' ELSE 'partial' END,
  status=CASE WHEN status='pending_payment' AND counted>=first_pct THEN 'paid' ELSE status END,
  hitpay_status=CASE WHEN fully THEN 'completed' ELSE 'partial' END,
  hitpay_paid_at=CASE WHEN fully THEN now() ELSE hitpay_paid_at END,
  hitpay_amount=CASE WHEN fully THEN amount ELSE hitpay_amount END
 WHERE id=o.id;
 PERFORM _hitpay_log(o.id,o.status,'HitPay 收款 '||paid::text||(CASE WHEN n>1 THEN '（第'||coalesce(l.seq::text,'余下各')||'期）' ELSE '' END));
 RETURN jsonb_build_object('result','recorded','order_id',o.id,'fully_paid',fully);
END $function$;

CREATE OR REPLACE FUNCTION public._pay_stage_unpaid_seq(o orders, p_gate integer)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s numeric[]; i integer; need numeric:=0; paid numeric; k integer;
BEGIN
 IF o.pay_stages IS NULL THEN RETURN NULL; END IF;
 s:=_order_splits(to_jsonb(o)->'pay_splits',o.installments);
 SELECT coalesce(sum(pct),0) INTO paid FROM order_payments
  WHERE order_id=o.id AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL);
 FOR i IN 1..array_length(s,1) LOOP
  need:=need+s[i];
  k:=CASE o.pay_stages->>(i-1) WHEN 'before_ship' THEN 1 WHEN 'on_arrival' THEN 2 WHEN 'on_completion' THEN 3 ELSE 0 END;
  IF k BETWEEN 1 AND p_gate
   AND (paid<need OR (s[i]=0 AND NOT EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND seq=i AND (method IS DISTINCT FROM 'cash' OR verified_at IS NOT NULL))))
   AND NOT coalesce(o.pay_stage_waivers,'{}'::jsonb) ? (o.pay_stages->>(i-1)) THEN RETURN i; END IF;
 END LOOP;
 RETURN NULL;
END $function$;
NOTIFY pgrst,'reload schema';
COMMIT;
