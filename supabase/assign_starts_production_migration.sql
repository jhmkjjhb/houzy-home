-- assign_starts_production_migration.sql  (2026-12-21, user confirmed)
-- 店长选好工厂并保存 → 这些商品直接「生产中」，不用等工厂按接单。全部商品都派好后，订单自动变「生产中」。
-- 还没付款就先选工厂的：先记着，首期一到再开始。现货没出库的，订单照旧等出库。
-- 草稿、待付款、已取消、已完成、已关闭的单不触发。工厂拒单（清掉厂家）仍退回待派。
-- 依赖：recompute_and_reject_migration.sql、paid_resume_progress_migration.sql（本文件替换其中的 _resume_after_payment）。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
CREATE OR REPLACE FUNCTION public._assign_starts_production()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.supplier_id IS NOT NULL AND NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    AND coalesce(NEW.item_status,'pending')='pending'
    AND EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND status NOT IN ('draft','pending_payment','cancelled','completed','closed')) THEN
  NEW.item_status:='in_production';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._assign_starts_production() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_assign_starts_production ON public.order_items;
CREATE TRIGGER trg_assign_starts_production BEFORE UPDATE OF supplier_id ON public.order_items
 FOR EACH ROW EXECUTE FUNCTION public._assign_starts_production();

-- 首期到账：先前选好工厂的商品开始生产，再按商品进度推进订单。失败不影响收款。
CREATE OR REPLACE FUNCTION public._resume_after_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 BEGIN
  UPDATE order_items SET item_status='in_production'
   WHERE order_id=NEW.id AND supplier_id IS NOT NULL AND coalesce(item_status,'pending')='pending';
  PERFORM recompute_order_status(NEW.id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING '付款后推进进度失败 %: %',NEW.order_no,SQLERRM;
 END;
 RETURN NULL;
END $$;

-- 现在停在「已付款」、已经选好工厂的，直接开始生产
UPDATE order_items i SET item_status='in_production' FROM orders o
 WHERE o.id=i.order_id AND o.status='paid' AND i.supplier_id IS NOT NULL AND coalesce(i.item_status,'pending')='pending';
COMMIT;

SELECT o.order_no AS 订单, o.status AS 状态, count(i.id) AS 商品数, count(i.supplier_id) AS 已选工厂
FROM orders o LEFT JOIN order_items i ON i.order_id=o.id
WHERE o.status='paid' OR o.order_no IN ('JBN-20261219-0001','JBN-20261221-0001') GROUP BY o.id ORDER BY o.created_at DESC LIMIT 30;
