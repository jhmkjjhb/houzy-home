-- order_currency_method_migration.sql  (2026-12-21)
-- 订单表一直少了「货币」和「付款方式」两栏（schema.sql 里只有注释，没有真正跑过）。
-- 开单时分期、收款阶段、付款方式、交付方式是一起存的，少一栏就整包存不进去。
-- 旧订单一律当马币（系统之前也是这样显示的）。只加栏位，不改任何现有资料。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'MYR';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method text;
NOTIFY pgrst,'reload schema';
COMMIT;
