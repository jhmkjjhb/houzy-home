-- paid_resume_progress_migration.sql  (2026-12-21)
-- 1) 「已付款」后派工厂 24 小时（和 paid_dispatch_24h_migration.sql 相同，再跑一次确保生效）。
-- 2) 工厂可以在客户付款前先接单；付款进来时按商品实际进度继续往前（例如直接到「生产中」），不再停在「已付款」。
--    只在「待付款 → 已付款」时做；店长手动改回「已付款」不受影响。推进失败不影响收款，订单留在「已付款」。
-- 3) 把现在卡住的单推进，仍在「已付款」且已超时的重新给 24 小时。最后列出结果。
-- 依赖：recompute_and_reject_migration.sql。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
CREATE OR REPLACE FUNCTION _set_order_deadline()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_h NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.deadline_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('completed','cancelled','closed') THEN
    NEW.deadline_at := NULL;
    RETURN NEW;
  END IF;
  v_h := CASE NEW.status
    WHEN 'pending_payment'     THEN 0.25
    WHEN 'paid'                THEN 24
    WHEN 'in_production'       THEN 600
    WHEN 'production_complete' THEN 24
    WHEN 'shipped'             THEN 480
    WHEN 'arrived'             THEN 24
    WHEN 'installing'          THEN 120
    WHEN 'after_sales'         THEN 8760
    ELSE NULL
  END;
  IF v_h IS NOT NULL THEN
    NEW.deadline_at := NOW() + (v_h || ' hours')::interval;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_order_deadline ON orders;
CREATE TRIGGER trg_set_order_deadline
  BEFORE INSERT OR UPDATE OF status ON orders
  FOR EACH ROW EXECUTE FUNCTION _set_order_deadline();

CREATE OR REPLACE FUNCTION public._resume_after_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 BEGIN
  PERFORM recompute_order_status(NEW.id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING '付款后推进进度失败 %: %',NEW.order_no,SQLERRM;
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._resume_after_payment() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_resume_after_payment ON public.orders;
CREATE TRIGGER trg_resume_after_payment AFTER UPDATE OF status ON public.orders
 FOR EACH ROW WHEN (OLD.status='pending_payment' AND NEW.status='paid') EXECUTE FUNCTION public._resume_after_payment();

CREATE TEMP TABLE _fix ON COMMIT DROP AS SELECT id FROM orders WHERE status='paid';
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT id FROM _fix LOOP
  BEGIN PERFORM recompute_order_status(r.id);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING '% 没有推进: %',r.id,SQLERRM; END;
 END LOOP;
END $$;
UPDATE orders SET deadline_at=now()+interval '24 hours' WHERE status='paid' AND (deadline_at IS NULL OR deadline_at<now());
COMMIT;

SELECT o.order_no AS 订单, o.status AS 现在状态, o.payment_status AS 付款,
 to_char(o.deadline_at AT TIME ZONE 'Asia/Kuala_Lumpur','MM-DD HH24:MI') AS 截止时间,
 (SELECT string_agg(coalesce(i.item_status,'pending')||'×'||i.n,'，') FROM (SELECT item_status,count(*) n FROM order_items WHERE order_id=o.id GROUP BY 1) i) AS 商品进度
FROM orders o WHERE o.status='paid' OR o.order_no='JBN-20261219-0001' ORDER BY o.created_at DESC LIMIT 30;
