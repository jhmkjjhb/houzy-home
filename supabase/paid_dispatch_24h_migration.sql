-- paid_dispatch_24h_migration.sql  (2026-12-21, user confirmed)
-- 「已付款」后派给工厂的时间：定制单由 2 小时改成 24 小时（现货单本来就是 24 小时）。其他阶段不变。
-- 现在停在「已付款」的单，剩不到 24 小时的，从运行这一刻重新给 24 小时（所以只需跑一次）。
-- 替换 deadline_autoset_migration.sql 里的同名函数。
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

UPDATE orders SET deadline_at=now()+interval '24 hours'
 WHERE status='paid' AND (deadline_at IS NULL OR deadline_at<now()+interval '24 hours');
COMMIT;
