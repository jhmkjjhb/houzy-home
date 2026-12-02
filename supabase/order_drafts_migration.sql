-- Ordinary sales orders: unpaid -> draft -> discounted -> pending payment.
-- Apply after order_payment_hold_links_migration.sql, order_billing_migration.sql,
-- and dashboard_kpis_renovation_migration.sql.
BEGIN;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS draft_pending boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS order_discount_amount numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS order_discount_reason text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_window_started_at timestamptz;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check CHECK (status IN
 ('draft','pending_payment','paid','assigned','accepted','in_production','production_complete',
  'shipped','in_transit','arrived','installing','pending_confirm','completed','after_sales','closed','cancelled'));
ALTER TABLE public.orders ADD CONSTRAINT orders_discount_amount_check CHECK (order_discount_amount >= 0);

CREATE OR REPLACE FUNCTION public._guard_order_draft_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF ((OLD.status IS DISTINCT FROM NEW.status AND (OLD.status='draft' OR NEW.status='draft'))
     OR (OLD.status='draft' AND OLD.amount IS DISTINCT FROM NEW.amount)
     OR OLD.draft_pending IS DISTINCT FROM NEW.draft_pending
     OR OLD.order_discount_amount IS DISTINCT FROM NEW.order_discount_amount
     OR OLD.order_discount_reason IS DISTINCT FROM NEW.order_discount_reason)
    AND current_setting('houzy.order_draft_rpc',true) IS DISTINCT FROM 'on' THEN
   RAISE EXCEPTION '草稿及订单优惠只能通过草稿操作办理';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_order_draft_fields ON public.orders;
CREATE TRIGGER guard_order_draft_fields BEFORE UPDATE ON public.orders
 FOR EACH ROW EXECUTE FUNCTION public._guard_order_draft_fields();

CREATE OR REPLACE FUNCTION public._draft_actor(p_order uuid)
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE;
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active=true;
 IF me.id IS NULL OR auth_user_level()<2 OR NOT _order_visible(p_order) THEN
  RAISE EXCEPTION '只有有订单权限的店长或以上人员可操作草稿与优惠';
 END IF;
 RETURN me;
END $$;
REVOKE ALL ON FUNCTION public._draft_actor(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.order_request_draft(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;me profiles%ROWTYPE;
BEGIN
 me:=_draft_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status='draft' THEN RETURN jsonb_build_object('status','draft'); END IF;
 IF o.status<>'pending_payment' OR o.payment_status<>'unpaid'
    OR o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success','review')
    OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order) THEN
  RAISE EXCEPTION '仅无任何收款记录的待付款订单可转草稿';
 END IF;
 PERFORM set_config('houzy.order_draft_rpc','on',true);
 UPDATE orders SET draft_pending=true,deadline_at=NULL,updated_at=now() WHERE id=p_order;
 UPDATE order_payment_links SET status='superseded' WHERE order_id=p_order AND status='open';
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,o.status,me.id,me.role,me.name,'申请转草稿，暂停新付款链接并关闭旧链接');
 RETURN jsonb_build_object('status','closing_links');
END $$;

CREATE OR REPLACE FUNCTION public.order_finalize_draft(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;me profiles%ROWTYPE;
BEGIN
 me:=_draft_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status='draft' THEN RETURN jsonb_build_object('status','draft'); END IF;
 IF o.status<>'pending_payment' OR NOT o.draft_pending OR o.payment_status<>'unpaid'
    OR o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success','review')
    OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order) THEN
  RAISE EXCEPTION '付款状态已变化，不能转草稿；请先核对收款';
 END IF;
 IF EXISTS(SELECT 1 FROM order_payment_links WHERE order_id=p_order AND closed_at IS NULL AND status IN ('open','superseded'))
    OR (o.hitpay_payment_id IS NOT NULL AND lower(coalesce(o.hitpay_status,'')) NOT IN ('closed','superseded')
      AND NOT EXISTS(SELECT 1 FROM order_payment_links WHERE payment_request_id=o.hitpay_payment_id AND closed_at IS NOT NULL)) THEN
  RAISE EXCEPTION '旧付款链接尚未关闭，请稍后重试';
 END IF;
 PERFORM set_config('houzy.order_draft_rpc','on',true);
 UPDATE orders SET status='draft',draft_pending=false,deadline_at=NULL,updated_at=now() WHERE id=p_order;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'draft',me.id,me.role,me.name,'旧付款链接已关闭；订单转为草稿');
 RETURN jsonb_build_object('status','draft');
END $$;

CREATE OR REPLACE FUNCTION public.order_set_draft_discount(p_order uuid,p_amount numeric,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;me profiles%ROWTYPE;base numeric;v_amount numeric;
BEGIN
 me:=_draft_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status<>'draft' OR o.draft_pending THEN RAISE EXCEPTION '只能在草稿中修改订单优惠'; END IF;
 IF p_amount IS NULL OR p_amount<0 OR p_amount<>round(p_amount,2) THEN RAISE EXCEPTION '优惠金额须为非负数，最多两位小数'; END IF;
 v_amount:=p_amount;
 base:=o.amount+o.order_discount_amount;
 IF v_amount>=base THEN RAISE EXCEPTION '优惠后订单金额必须大于零'; END IF;
 IF v_amount>0 AND (nullif(trim(coalesce(p_reason,'')),'') IS NULL OR length(trim(p_reason))>300) THEN
  RAISE EXCEPTION '优惠原因须填写且不超过300字';
 END IF;
 IF v_amount=o.order_discount_amount
    AND (v_amount=0 OR trim(p_reason)=coalesce(o.order_discount_reason,'')) THEN
  RETURN jsonb_build_object('status','draft','amount',o.amount,'discount',v_amount);
 END IF;
 PERFORM set_config('houzy.order_draft_rpc','on',true);
 UPDATE orders SET amount=base-v_amount,order_discount_amount=v_amount,
  order_discount_reason=CASE WHEN v_amount=0 THEN NULL ELSE trim(p_reason) END,updated_at=now()
 WHERE id=p_order;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'draft',me.id,me.role,me.name,
  '草稿优惠：RM '||o.order_discount_amount||' → RM '||v_amount||'；原因：'||coalesce(nullif(trim(p_reason),''),'撤销优惠'));
 RETURN jsonb_build_object('status','draft','amount',base-v_amount,'discount',v_amount);
END $$;

CREATE OR REPLACE FUNCTION public.order_confirm_draft(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;me profiles%ROWTYPE;expires timestamptz;
BEGIN
 me:=_draft_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status<>'draft' OR o.draft_pending OR o.payment_status<>'unpaid' OR o.amount<=0
    OR o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success','review')
    OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=p_order) THEN
  RAISE EXCEPTION '草稿的金额或付款状态异常，不能确认';
 END IF;
 IF EXISTS(SELECT 1 FROM order_payment_links WHERE order_id=p_order AND closed_at IS NULL AND status IN ('open','superseded')) THEN
  RAISE EXCEPTION '旧付款链接尚未关闭';
 END IF;
 expires:=now()+interval '24 hours';
 UPDATE order_payment_holds SET expires_at=expires,extend_count=0,expired_at=NULL,updated_at=now() WHERE order_id=p_order;
 IF NOT FOUND THEN INSERT INTO order_payment_holds(order_id,expires_at) VALUES(p_order,expires); END IF;
 PERFORM set_config('houzy.order_draft_rpc','on',true);
 UPDATE orders SET status='pending_payment',payment_window_started_at=now(),deadline_at=expires,
  hitpay_payment_id=NULL,hitpay_payment_url=NULL,hitpay_status=NULL,hitpay_amount=NULL,updated_at=now()
 WHERE id=p_order;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(p_order,'pending_payment',me.id,me.role,me.name,
  '草稿确认成正式待付款订单；优惠 RM '||o.order_discount_amount||'；最终金额 RM '||o.amount);
 RETURN jsonb_build_object('status','pending_payment','amount',o.amount,'expires_at',expires);
END $$;

REVOKE ALL ON FUNCTION public.order_request_draft(uuid),public.order_finalize_draft(uuid),
 public.order_set_draft_discount(uuid,numeric,text),public.order_confirm_draft(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.order_request_draft(uuid),public.order_finalize_draft(uuid),
 public.order_set_draft_discount(uuid,numeric,text),public.order_confirm_draft(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public._reject_draft_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND (status='draft' OR draft_pending)) THEN
  RAISE EXCEPTION '订单正在转草稿或已是草稿，不能收款';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reject_draft_payment ON public.order_payments;
CREATE TRIGGER reject_draft_payment BEFORE INSERT ON public.order_payments
 FOR EACH ROW EXECUTE FUNCTION public._reject_draft_payment();

-- The gateway quote is the common check for staff links, customer links and webhook recording.
CREATE OR REPLACE FUNCTION public._order_payment_quote(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;doc jsonb;currency text;n integer;splits numeric[];s integer;total numeric;recorded numeric;due numeric;
 stop_with text;each numeric;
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
 SELECT min(g) INTO s FROM generate_series(1,n) g WHERE NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=p_order AND p.seq=g);
 IF s IS NULL THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 SELECT coalesce(sum(p.amount),0) INTO recorded FROM order_payments p WHERE p.order_id=p_order;
 due:=CASE WHEN s=n THEN total-recorded ELSE round(total*splits[s]/100,2) END;
 IF due<=0 THEN RETURN jsonb_build_object('payable',false,'reason','paid'); END IF;
 RETURN jsonb_build_object('payable',true,'seq',s,'installments',n,'pct',splits[s],'amount',due,'currency',currency,'order_no',o.order_no);
END $$;
REVOKE ALL ON FUNCTION public._order_payment_quote(uuid) FROM PUBLIC,anon,authenticated;

-- Include legacy one-link orders while their move to draft is in progress.
CREATE OR REPLACE FUNCTION public.hitpay_links_to_close(p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(t.id),'[]'::jsonb) FROM (
  SELECT l.payment_request_id AS id FROM order_payment_links l JOIN orders o ON o.id=l.order_id
   WHERE l.closed_at IS NULL AND (l.status='superseded' OR (l.status='open' AND
    (lower(coalesce(o.status,'')) IN ('draft','cancelled','canceled','closed','void','refunded')
     OR (_order_payment_quote(o.id)->>'reason') IN ('draft','expired','paid'))))
  UNION
  SELECT o.hitpay_payment_id FROM orders o
   WHERE o.hitpay_payment_id IS NOT NULL AND (o.draft_pending OR o.status='draft'
      OR lower(coalesce(o.status,'')) IN ('cancelled','canceled','closed','void','refunded'))
    AND lower(coalesce(o.hitpay_status,'')) NOT IN ('completed','paid','succeeded','success','review','closed')
    AND NOT EXISTS(SELECT 1 FROM order_payment_links x WHERE x.payment_request_id=o.hitpay_payment_id)
  LIMIT p_limit) t;
$$;
REVOKE ALL ON FUNCTION public.hitpay_links_to_close(integer) FROM PUBLIC,anon,authenticated;

-- Re-confirming a draft starts a fresh 24-hour payment window and 60-day extension cap.
CREATE OR REPLACE FUNCTION public.get_payment_hold(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE h order_payment_holds%ROWTYPE;p payment_hold_policy%ROWTYPE;
BEGIN
 IF NOT _payment_hold_access(p_order_id) THEN RAISE EXCEPTION '无此门店订单操作权限'; END IF;
 SELECT * INTO h FROM order_payment_holds WHERE order_id=p_order_id;
 SELECT * INTO p FROM payment_hold_policy WHERE singleton=true;
 IF h.order_id IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('expires_at',h.expires_at,'extend_count',h.extend_count,
  'expired_at',h.expired_at,'max_hold_days',p.max_hold_days,
  'max_expires_at',(SELECT coalesce(payment_window_started_at,created_at)+make_interval(days=>p.max_hold_days) FROM orders WHERE id=p_order_id),
  'enabled',p.enabled);
END $$;
REVOKE ALL ON FUNCTION public.get_payment_hold(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_hold(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.extend_payment_hold(p_order_id uuid,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE;h order_payment_holds%ROWTYPE;p payment_hold_policy%ROWTYPE;actor profiles%ROWTYPE;
BEGIN
 IF NOT _payment_hold_access(p_order_id) THEN RAISE EXCEPTION '无此门店订单操作权限'; END IF;
 IF length(trim(coalesce(p_reason,'')))=0 OR length(p_reason)>500 THEN RAISE EXCEPTION '请填写500字以内延期原因'; END IF;
 SELECT * INTO p FROM payment_hold_policy WHERE singleton=true;
 IF NOT p.enabled THEN RAISE EXCEPTION '挂单延期规则尚未启用'; END IF;
 IF p_days IS NULL OR p_days<1 OR p_days>60 THEN RAISE EXCEPTION '延长天数须为1至60的整数天'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 SELECT * INTO h FROM order_payment_holds WHERE order_id=p_order_id FOR UPDATE;
 IF h.order_id IS NULL OR o.status<>'pending_payment' OR o.draft_pending OR o.payment_status<>'unpaid' THEN RAISE EXCEPTION '仅未付款的待付款订单可延期'; END IF;
 IF o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success','review')
  OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND pct>0) THEN RAISE EXCEPTION '已有付款或收款记录，请先核对付款状态'; END IF;
 IF h.expired_at IS NOT NULL OR h.expires_at<=now() THEN RAISE EXCEPTION '挂单已过期，不能通过延期恢复'; END IF;
 IF h.extend_count>=2 THEN RAISE EXCEPTION '延期次数已用完（2/2）'; END IF;
 IF h.expires_at+make_interval(days=>p_days)>coalesce(o.payment_window_started_at,o.created_at)+make_interval(days=>p.max_hold_days)
  THEN RAISE EXCEPTION '超过挂单上限：付款窗口起最长60天，请减少延长天数'; END IF;
 UPDATE order_payment_holds SET expires_at=expires_at+make_interval(days=>p_days),
  extend_count=extend_count+1,updated_at=now() WHERE order_id=p_order_id RETURNING * INTO h;
 UPDATE orders SET deadline_at=h.expires_at,updated_at=now() WHERE id=p_order_id;
 SELECT * INTO actor FROM profiles WHERE id=auth.uid();
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(o.id,o.status,actor.id,actor.role,actor.name,'待付款挂单延期第'||h.extend_count||'/2次，延长'||p_days||'天；原因：'||trim(p_reason));
 RETURN jsonb_build_object('expires_at',h.expires_at,'extend_count',h.extend_count);
END $$;
REVOKE ALL ON FUNCTION public.extend_payment_hold(uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.extend_payment_hold(uuid,integer,text) TO authenticated;

-- A draft conversion can outlast the existing five-minute expiry tick while links close.
CREATE OR REPLACE FUNCTION public.auto_expire_unpaid_orders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE item record;o orders%ROWTYPE;h order_payment_holds%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM payment_hold_policy WHERE singleton AND enabled) THEN RETURN; END IF;
 FOR item IN SELECT ord.id FROM orders ord JOIN order_payment_holds hold ON hold.order_id=ord.id
  WHERE ord.status='pending_payment' AND NOT ord.draft_pending AND ord.payment_status='unpaid' AND hold.expires_at<=now()
  ORDER BY ord.id LIMIT 500 FOR UPDATE OF ord SKIP LOCKED LOOP
  SELECT * INTO o FROM orders WHERE id=item.id;
  SELECT * INTO h FROM order_payment_holds WHERE order_id=item.id FOR UPDATE;
  IF o.status<>'pending_payment' OR o.draft_pending OR o.payment_status<>'unpaid' OR h.expires_at>now()
   OR o.hitpay_paid_at IS NOT NULL OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success')
   OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND pct>0) THEN CONTINUE; END IF;
  UPDATE orders SET status='cancelled',updated_at=now() WHERE id=o.id;
  UPDATE order_payment_holds SET expired_at=now(),updated_at=now() WHERE order_id=o.id;
  INSERT INTO order_logs(order_id,status,operator_role,operator_name,notes)
  VALUES(o.id,'cancelled','system','系统自动','待付款挂单到期作废；已延期'||h.extend_count||'/2次。保留订单及日志。');
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.auto_expire_unpaid_orders() FROM PUBLIC,anon,authenticated;

-- Supplier access starts only after a draft has been confirmed again.
CREATE OR REPLACE FUNCTION public._order_row_visible(p_order uuid,p_store uuid,p_staff uuid,p_supplier uuid,p_status text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM profiles p LEFT JOIN stores s ON s.id=p_store
  WHERE p.id=auth.uid() AND p.active=true AND (
   p.role IN ('general_manager','admin','superadmin')
   OR (p.role='regional_manager' AND p.region=s.region)
   OR (p.role='store_manager' AND p.store_id=p_store)
   OR (p.role='staff' AND p_staff=p.id)
   OR (p.role='logistics' AND p_status IN ('shipped','in_transit','arrived'))
   OR (p.role='supplier' AND p_status<>'draft' AND NOT EXISTS(SELECT 1 FROM orders od WHERE od.id=p_order AND od.draft_pending)
    AND EXISTS(SELECT 1 FROM suppliers sup WHERE sup.user_id=p.id AND (
      sup.id=p_supplier OR EXISTS(SELECT 1 FROM order_items oi WHERE oi.order_id=p_order AND oi.supplier_id=sup.id))))
  ));
$$;
REVOKE ALL ON FUNCTION public._order_row_visible(uuid,uuid,uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._order_row_visible(uuid,uuid,uuid,uuid,text) TO authenticated;

-- Customer phone lookup must never expose an internal draft or its revised amount.
CREATE OR REPLACE FUNCTION public.get_orders_by_phone(p_phone text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(t ORDER BY t.created_at DESC),'[]'::jsonb) FROM (
  SELECT o.id,o.order_no,o.amount,o.payment_status,o.status,o.description,o.created_at,o.completed_at,
   s.name AS store_name,c.name AS customer_name
  FROM orders o JOIN customers c ON c.id=o.customer_id JOIN stores s ON s.id=o.store_id
  WHERE c.phone=p_phone AND o.status<>'draft' AND NOT o.draft_pending
 ) t;
$$;
CREATE OR REPLACE FUNCTION public.get_order_detail_by_phone(p_order_id uuid,p_phone text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT to_jsonb(t) FROM (
  SELECT o.status,o.sign_image,o.signed_at,o.signed_by,o.warranty_info,o.needs_install,
   o.designer_discount_pct,o.order_discount_amount,o.amount
  FROM orders o JOIN customers c ON c.id=o.customer_id
  WHERE o.id=p_order_id AND c.phone=p_phone AND o.status<>'draft' AND NOT o.draft_pending
 ) t;
$$;
CREATE OR REPLACE FUNCTION public.get_order_items_by_phone(p_order_id uuid,p_phone text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('fulfillment_mode',coalesce(o.fulfillment_mode,'all_together'),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('product_name',i.product_name,
   'fulfillment_type',coalesce(i.fulfillment_type,'custom'),'item_status',coalesce(i.item_status,'pending'),
   'quantity',i.quantity,'unit',i.unit) ORDER BY i.sort_order)
   FROM order_items i WHERE i.order_id=o.id),'[]'::jsonb))
 FROM orders o JOIN customers c ON c.id=o.customer_id
 WHERE o.id=p_order_id AND c.phone=p_phone AND o.status<>'draft' AND NOT o.draft_pending;
$$;
CREATE OR REPLACE FUNCTION public.get_order_timeline(p_order_id uuid,p_phone text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT jsonb_agg(row_to_json(l)::jsonb ORDER BY l.created_at ASC) FROM order_logs l WHERE l.order_id=o.id),'[]'::jsonb)
 FROM orders o JOIN customers c ON c.id=o.customer_id
 WHERE o.id=p_order_id AND c.phone=p_phone AND o.status<>'draft' AND NOT o.draft_pending;
$$;

-- Preserve company billing on customer statement while excluding drafts.
CREATE OR REPLACE FUNCTION public.get_order_statement_by_phone(p_order_id uuid,p_phone text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object(
  'order',jsonb_build_object('id',o.id,'order_no',o.order_no,'amount',o.amount,
   'order_discount_amount',o.order_discount_amount,'currency',coalesce(to_jsonb(o)->>'currency','MYR'),
   'payment_method',to_jsonb(o)->>'payment_method','payment_status',o.payment_status,'status',o.status,
   'description',o.description,'created_at',o.created_at,'hitpay_status',o.hitpay_status,
   'hitpay_amount',o.hitpay_amount,'hitpay_paid_at',o.hitpay_paid_at,
   'stores',jsonb_build_object('name',s.name),
   'customers',jsonb_build_object('name',c.name,'phone',c.phone,'address',c.address),
   'order_billing',CASE WHEN b.order_id IS NULL THEN NULL ELSE jsonb_build_object('company_name',b.company_name,
    'registration_no',b.registration_no,'address',b.address,'phone',b.phone,'tax_id',b.tax_id) END),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('product_name',i.product_name,'model_spec',i.model_spec,
   'quantity',i.quantity,'uom',coalesce(i.uom,i.unit),'unit_price',i.unit_price,'total_price',i.total_price)
   ORDER BY i.sort_order NULLS LAST,i.created_at,i.id) FROM order_items i WHERE i.order_id=o.id),'[]'::jsonb),
  'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',p.amount,'method',p.method,
   'paid_at',p.paid_at,'verified_at',p.verified_at) ORDER BY p.seq,p.paid_at,p.id)
   FROM order_payments p WHERE p.order_id=o.id),'[]'::jsonb))
 FROM orders o JOIN customers c ON c.id=o.customer_id JOIN stores s ON s.id=o.store_id
 LEFT JOIN order_billing b ON b.order_id=o.id
 WHERE o.id=p_order_id AND c.phone=p_phone AND p_phone IS NOT NULL AND length(p_phone)<=50
  AND o.status<>'draft' AND NOT o.draft_pending;
$$;

REVOKE ALL ON FUNCTION public.get_orders_by_phone(text),public.get_order_detail_by_phone(uuid,text),
 public.get_order_items_by_phone(uuid,text),public.get_order_timeline(uuid,text),
 public.get_order_statement_by_phone(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_orders_by_phone(text),public.get_order_detail_by_phone(uuid,text),
 public.get_order_items_by_phone(uuid,text),public.get_order_timeline(uuid,text),
 public.get_order_statement_by_phone(uuid,text) TO anon,authenticated;

-- Existing KPI function counts all non-cancelled sales orders. Exclude internal drafts there too.
DO $kpi$
DECLARE definition text;old_filter text:='AND o.status NOT IN (''cancelled'', ''closed'')';
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname='_dash_kpi_period';
 IF definition IS NULL OR position(old_filter IN definition)=0 THEN
  RAISE EXCEPTION 'Cannot update dashboard KPI filter safely; inspect _dash_kpi_period first';
 END IF;
 definition:=replace(definition,old_filter,
  'AND o.status NOT IN (''cancelled'', ''closed'', ''draft'') AND NOT o.draft_pending');
 EXECUTE definition;
END $kpi$;

NOTIFY pgrst,'reload schema';
COMMIT;
