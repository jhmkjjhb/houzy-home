-- order_item_product_info_migration.sql
-- 2026-12-23 订单商品加两格：产品型号（官网门窗 HZ 编号）、给客户看的补充说明。生成报价链接时附给客户。
-- 只加两个空格子，现有数据不动；可以重复跑。
BEGIN;
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS product_model text;
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS customer_note text;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_product_info_check;
ALTER TABLE public.order_items ADD CONSTRAINT order_items_product_info_check
 CHECK ((product_model IS NULL OR product_model ~ '^HZ-[A-Z][0-9]{2}$') AND (customer_note IS NULL OR length(customer_note) <= 300));
NOTIFY pgrst,'reload schema';
COMMIT;
-- 检查：应看到 2 行（customer_note、product_model）
SELECT column_name FROM information_schema.columns
WHERE table_schema='public' AND table_name='order_items' AND column_name IN ('product_model','customer_note') ORDER BY 1;
