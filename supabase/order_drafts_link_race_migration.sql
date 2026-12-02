-- A HitPay request can finish creating after the order was sent to draft.
-- Save that request as superseded so the link closer can retire it, and never hand it to a customer.
BEGIN;
CREATE OR REPLACE FUNCTION public.hitpay_link_save(
 p_order uuid,p_seq integer,p_pct numeric,p_amount numeric,p_request text,p_url text,p_source text,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_payment_links%ROWTYPE;q jsonb;blocked boolean;
BEGIN
 PERFORM 1 FROM orders WHERE id=p_order FOR UPDATE;
 q:=_order_payment_quote(p_order);
 blocked:=NOT coalesce((q->>'payable')::boolean,false)
  OR p_seq IS DISTINCT FROM (q->>'seq')::integer
  OR p_amount IS DISTINCT FROM (q->>'amount')::numeric;
 SELECT * INTO l FROM order_payment_links WHERE payment_request_id=p_request;
 IF l.id IS NULL THEN
  IF NOT blocked THEN
   UPDATE order_payment_links SET status='superseded' WHERE order_id=p_order AND status='open';
  END IF;
  INSERT INTO order_payment_links(order_id,seq,pct,amount,payment_request_id,payment_url,source,created_by,status)
   VALUES(p_order,p_seq,p_pct,p_amount,p_request,p_url,p_source,p_actor,
    CASE WHEN blocked THEN 'superseded' ELSE 'open' END) RETURNING * INTO l;
  IF NOT blocked THEN
   UPDATE order_payment_links SET expires_at=_order_hold_deadline(p_order) WHERE id=l.id
    AND EXISTS(SELECT 1 FROM orders o WHERE o.id=p_order AND o.status='pending_payment' AND o.payment_status='unpaid'
      AND NOT EXISTS(SELECT 1 FROM order_payments x WHERE x.order_id=o.id));
   UPDATE orders SET hitpay_payment_id=p_request,hitpay_payment_url=p_url,hitpay_reference=order_no,
    hitpay_status='pending',hitpay_amount=p_amount,hitpay_currency='MYR' WHERE id=p_order;
  END IF;
 END IF;
 RETURN jsonb_build_object('payment_url',l.payment_url,'payment_request_id',l.payment_request_id,
  'blocked',blocked OR l.status<>'open',
  'reason',CASE WHEN NOT coalesce((q->>'payable')::boolean,false) THEN q->>'reason' ELSE 'changed_amount' END);
END $$;
REVOKE ALL ON FUNCTION public.hitpay_link_save(uuid,integer,numeric,numeric,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hitpay_link_save(uuid,integer,numeric,numeric,text,text,text,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
