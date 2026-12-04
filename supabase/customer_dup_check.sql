-- 客户重复检查（只读，不改任何数据）2026-12-04 重做
-- 电话统一：去掉非数字，0 开头换成 60（马来西亚）。同一号码多条 = 重复。
WITH c AS (
  SELECT id, name, phone, created_at,
         CASE WHEN regexp_replace(coalesce(phone,''),'\D','','g') ~ '^0' THEN '60' || substr(regexp_replace(phone,'\D','','g'),2)
              ELSE regexp_replace(coalesce(phone,''),'\D','','g') END AS p
  FROM public.customers
), d AS (SELECT p FROM c WHERE p <> '' GROUP BY p HAVING count(*) > 1),
o AS (SELECT customer_id, count(*) n FROM public.orders GROUP BY customer_id)
SELECT '1 汇总' AS 类型, '客户总数 ' || (SELECT count(*) FROM c) AS 号码,
       '重复号码 ' || (SELECT count(*) FROM d) AS 姓名,
       '多出的记录 ' || ((SELECT count(*) FROM c JOIN d USING (p)) - (SELECT count(*) FROM d)) AS 原电话,
       NULL::timestamptz AS 建档时间, NULL::bigint AS 订单数, NULL::text AS 客户id
UNION ALL
SELECT '2 重复客户', c.p, c.name, c.phone, c.created_at, coalesce(o.n,0), c.id::text
FROM c JOIN d USING (p) LEFT JOIN o ON o.customer_id = c.id
UNION ALL
SELECT '3 号码格式不对', c.p, c.name, c.phone, c.created_at, coalesce(o.n,0), c.id::text
FROM c LEFT JOIN o ON o.customer_id = c.id
WHERE NOT (c.p ~ '^60\d{9,10}$' OR c.p ~ '^65\d{8}$' OR c.p ~ '^86\d{11}$')
UNION ALL
SELECT '4 挂着客户的表', cl.relname, a.attname, '合并时要一起搬', NULL, NULL, NULL
FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid
JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
WHERE k.contype = 'f' AND k.confrelid = 'public.customers'::regclass
ORDER BY 1, 2, 5;
