-- 合并门店：001 Austin + 新山门店（JBN）→「新山AUSTIN门店」（2026-12-04，用户确认）
-- 保留 001 Austin（记录最多），改名；新山门店下的所有记录（所有 public 表里叫 store_id 的 uuid 字段，含没设外键的）移过来；
-- 新山门店停用并改名，不删除。同一合同号两家店都有整装单时停下，不改任何东西。一次性脚本，重复跑无害。
BEGIN;
DO $m$
DECLARE keep uuid; drop_id uuid; r record; n int; dup text;
BEGIN
 SELECT id INTO keep FROM public.stores WHERE code = '001' AND NOT is_entity;
 SELECT id INTO drop_id FROM public.stores WHERE code = 'JBN' AND NOT is_entity;
 IF keep IS NULL THEN RAISE EXCEPTION '找不到 001 Austin（代码 001）'; END IF;
 IF drop_id IS NULL THEN RAISE NOTICE '新山门店（JBN）不存在或已合并，只改名'; END IF;
 IF drop_id IS NOT NULL THEN
  SELECT string_agg(a.contract_no, '、') INTO dup FROM public.renovation_projects a JOIN public.renovation_projects b ON a.contract_no = b.contract_no
   WHERE a.store_id = keep AND b.store_id = drop_id;
  IF dup IS NOT NULL THEN RAISE EXCEPTION '两家店都有同一合同号的整装单：%，先处理再合并', dup; END IF;
  FOR r IN SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'store_id' AND c.data_type = 'uuid' AND t.table_type = 'BASE TABLE' AND c.table_name <> 'stores' LOOP
   EXECUTE format('UPDATE public.%I SET store_id = $1 WHERE store_id = $2', r.table_name) USING keep, drop_id;
   GET DIAGNOSTICS n = ROW_COUNT;
   IF n > 0 THEN RAISE NOTICE '%: 移过来 % 条', r.table_name, n; END IF;
  END LOOP;
  UPDATE public.stores SET active = false, name = '新山门店（已合并到新山AUSTIN门店）' WHERE id = drop_id;
 END IF;
 UPDATE public.stores SET name = '新山AUSTIN门店', active = true WHERE id = keep;
END $m$;
COMMIT;
-- 合并后：新店名下每张表有多少条
SELECT c.table_name AS 表, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I where store_id = %L', c.table_name, (SELECT id FROM public.stores WHERE code = '001')), false, true, '')))[1]::text::int AS 条数
FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.table_schema = 'public' AND c.column_name = 'store_id' AND c.data_type = 'uuid' AND t.table_type = 'BASE TABLE' AND c.table_name <> 'stores'
ORDER BY 2 DESC NULLS LAST;
