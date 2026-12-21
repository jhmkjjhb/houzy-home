-- order_reactivate_migration.sql  (2026-12-21, user confirmed)
-- 已取消、未收过钱的订单可以「重新启用」：回到待付款，付款期限从启用那一刻重新给 24 小时。
-- 店员/店长/区域/总经理都可以（与「挂单延期」同一套门店权限 _payment_hold_access）。
-- 挂单表 order_payment_holds 前端无写权限，所以走 SECURITY DEFINER 函数。
-- Run after payment_hold_extensions_migration.sql. Safe to re-run.
BEGIN;
CREATE OR REPLACE FUNCTION public.reactivate_cancelled_order(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; actor profiles%ROWTYPE; v_exp timestamptz := now() + interval '24 hours';
BEGIN
 IF NOT _payment_hold_access(p_order_id) THEN RAISE EXCEPTION '无此门店订单操作权限'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.status<>'cancelled' THEN RAISE EXCEPTION '只有「已取消」的订单可以重新启用'; END IF;
 IF o.payment_status<>'unpaid' OR o.hitpay_paid_at IS NOT NULL
  OR lower(coalesce(o.hitpay_status,'')) IN ('completed','paid','succeeded','success')
  OR EXISTS(SELECT 1 FROM order_payments WHERE order_id=o.id AND pct>0)
  THEN RAISE EXCEPTION '这张单收过钱，不能直接启用，请用「管理员强制改状态」处理'; END IF;
 -- 先重设挂单期限，再改状态：状态触发器会把 deadline_at 同步成这个期限
 INSERT INTO order_payment_holds(order_id,expires_at) VALUES(o.id,v_exp)
 ON CONFLICT (order_id) DO UPDATE SET expires_at=v_exp, expired_at=NULL, updated_at=now();
 UPDATE orders SET status='pending_payment', completed_at=NULL, deadline_at=v_exp, updated_at=now() WHERE id=o.id;
 SELECT * INTO actor FROM profiles WHERE id=auth.uid();
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
 VALUES(o.id,'pending_payment',actor.id,actor.role,actor.name,'重新启用已取消订单，付款期限重新计 24 小时（至 '||to_char(v_exp AT TIME ZONE 'Asia/Kuala_Lumpur','MM-DD HH24:MI')||'）');
 RETURN jsonb_build_object('expires_at',v_exp);
END $$;
REVOKE ALL ON FUNCTION public.reactivate_cancelled_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reactivate_cancelled_order(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
