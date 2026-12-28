-- 紧急修复：订单打不开。今天新加的「图纸签名链接」表让系统分不清订单和工厂的对应关系。
-- 只改这张表的主键写法，不动订单资料，也不影响已发出的链接。可以重复执行。
BEGIN;
ALTER TABLE public.order_drawing_links ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.order_drawing_links DROP CONSTRAINT IF EXISTS order_drawing_links_pkey;
ALTER TABLE public.order_drawing_links ADD CONSTRAINT order_drawing_links_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX IF NOT EXISTS order_drawing_links_one ON public.order_drawing_links(order_id, supplier_id);
COMMIT;
NOTIFY pgrst, 'reload schema';
