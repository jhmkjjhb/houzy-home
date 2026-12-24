-- 订单商品行也自动翻译（2026-12-24）：商品名称、规格、分类、单位、补充说明。可以重复执行。
-- 只改「还有哪些没翻」这一个函数；译文照旧存 ui_translations（kind='product'，只有在职员工能读）。
-- 不送去 AI：含 8 位以上连续数字（电话）、邮箱、任何客户姓名（纯数字的不算，会误伤尺寸）或地址的文字；订单备注、订单说明不在范围内。
BEGIN;
CREATE OR REPLACE FUNCTION public.ui_translation_pending_products(p_limit int DEFAULT 20)
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT s FROM (
  SELECT DISTINCT s FROM (SELECT regexp_replace(btrim(v), '\s+', ' ', 'g') s FROM products p,
    LATERAL (VALUES (p.name::text),(p.specs::text),(p.category::text),(p.unit::text)) x(v)) a
  UNION
  SELECT s FROM (SELECT DISTINCT regexp_replace(btrim(v), '\s+', ' ', 'g') s FROM order_items i,
    LATERAL (VALUES (i.product_name::text),(i.model_spec::text),(i.section::text),(i.unit::text),(i.uom::text),(i.customer_note::text)) x(v)) b
   WHERE s ~ '[一-龥]' AND s !~ '@' AND regexp_replace(s, '[\s().+-]', '', 'g') !~ '[0-9]{8,}'
     AND NOT EXISTS (SELECT 1 FROM customers c WHERE (length(btrim(c.name)) >= 2 AND c.name !~ '^[0-9\s]+$' AND strpos(lower(s), lower(btrim(c.name))) > 0)
       OR (length(btrim(c.address)) >= 4 AND strpos(lower(s), lower(btrim(c.address))) > 0))
 ) q
 WHERE s ~ '[一-龥]' AND length(s) <= 300 AND NOT EXISTS (SELECT 1 FROM ui_translations t WHERE t.source = s)
 ORDER BY random() LIMIT least(greatest(p_limit, 0), 100);   -- 随机取：翻不成的几条不会一直挡在最前面
$$;
REVOKE ALL ON FUNCTION public.ui_translation_pending_products(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_pending_products(int) TO service_role;
COMMIT;
