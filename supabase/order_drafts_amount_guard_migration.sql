-- Follow-up for installations that already applied order_drafts_migration.sql.
-- Lock draft amounts to the approved discount RPC and hide the old countdown while closing links.
BEGIN;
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
REVOKE ALL ON FUNCTION public.order_request_draft(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.order_request_draft(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
