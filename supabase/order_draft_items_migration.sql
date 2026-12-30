-- order_draft_items_migration.sql  (2026-12-30)
-- 为什么：店长在销售草稿里补录、改、删商品存不了。
--   1) 加商品时，自动推进进度的触发器想把草稿改成「已付款」，被草稿保护挡下，整笔退回（「草稿及订单优惠只能通过草稿操作办理」）；
--   2) 改、删商品后要重算草稿金额，也被同一条保护挡下，商品改了、金额没跟着变。
-- 做法：保护规则不放松。
--   · recompute_order_status：草稿不参与自动推进（多挡一种状态，别的不变；照线上现在的版本改，改不到会报错）；
--   · 新函数 order_draft_items：店长以上，在一次操作里加/改/删草稿商品并重算金额，留日志；任何一步不行就整笔不存。
-- 依赖：order_drafts_migration.sql、recompute_and_reject_migration.sql、order_item_product_info_migration.sql。可重复运行。
-- 之后如重跑 recompute_and_reject_migration.sql，要再跑一次本文件。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

DO $mig$
DECLARE def text := pg_get_functiondef('public.recompute_order_status(uuid)'::regprocedure); fixed text;
BEGIN
 IF def ~ $r$v_cur\s+IN\s*\(\s*'draft'$r$ THEN RETURN; END IF;
 fixed := regexp_replace(def, $r$(v_cur\s+IN\s*\()(\s*'cancelled')$r$, $r$\1'draft',\2$r$);
 IF fixed = def THEN RAISE EXCEPTION 'recompute_order_status 跟预期不同，没有改动，请先核对'; END IF;
 EXECUTE fixed;
END $mig$;

CREATE OR REPLACE FUNCTION public.order_draft_items(p_order uuid, p_add jsonb DEFAULT '[]', p_update jsonb DEFAULT '[]', p_delete uuid[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; me profiles%ROWTYPE; r jsonb; q numeric; p numeric; n integer; added integer:=0; changed integer:=0; removed integer:=0;
 before numeric; net numeric; inst numeric; disc numeric; keep numeric; mode text; next numeric; unsure boolean:=false;
BEGIN
 me:=_draft_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF o.status<>'draft' OR o.draft_pending THEN RAISE EXCEPTION '订单已不是草稿，请刷新后重试'; END IF;
 IF jsonb_typeof(p_add) IS DISTINCT FROM 'array' OR jsonb_typeof(p_update) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_add)>200 OR jsonb_array_length(p_update)>500 THEN RAISE EXCEPTION '商品资料格式不对'; END IF;
 inst:=coalesce(o.install_fee,0); disc:=coalesce(o.order_discount_amount,0); keep:=1-coalesce(o.designer_discount_pct,0)/100;

 -- 改之前的金额是怎么算出来的：外加 6% 税的单，改完要照样加税
 SELECT coalesce(sum(coalesce(total_price,quantity*unit_price)),0)*keep INTO before FROM order_items WHERE order_id=p_order;
 IF coalesce(o.tax_inclusive,false) THEN
  mode:=CASE WHEN abs(o.amount-(before+inst-disc))<=0.05 THEN 'plain'
             WHEN abs(o.amount-((before-disc)*1.06+inst))<=0.05 THEN 'tax_after_discount'
             WHEN abs(o.amount-(before*1.06+inst-disc))<=0.05 THEN 'tax_before_discount' END;
  unsure:=mode IS NULL;
 END IF;

 FOR r IN SELECT * FROM jsonb_array_elements(p_add) LOOP
  q:=(r->>'quantity')::numeric; p:=coalesce((r->>'unit_price')::numeric,0);
  IF nullif(trim(r->>'product_name'),'') IS NULL OR q IS NULL OR q<=0 THEN RAISE EXCEPTION '请检查货品名称和数量'; END IF;
  INSERT INTO order_items(order_id,product_name,model_spec,quantity,unit,uom,unit_price,total_price,sort_order,product_type,fulfillment_type,section,product_model,customer_note)
  VALUES(p_order,trim(r->>'product_name'),nullif(trim(r->>'model_spec'),''),q,coalesce(r->>'unit','套'),coalesce(r->>'uom',r->>'unit','套'),p,round(q*p,2),
   coalesce((r->>'sort_order')::integer,1000),nullif(r->>'product_type',''),CASE WHEN r->>'fulfillment_type'='stock' THEN 'stock' ELSE 'custom' END,
   nullif(r->>'section',''),nullif(r->>'product_model',''),nullif(trim(r->>'customer_note'),''));
  added:=added+1;
 END LOOP;

 -- 只改送来的格子；没送的照旧
 FOR r IN SELECT * FROM jsonb_array_elements(p_update) LOOP
  q:=(r->>'quantity')::numeric; p:=(r->>'unit_price')::numeric;
  IF nullif(trim(r->>'product_name'),'') IS NULL OR q IS NULL OR q<=0 OR p IS NULL THEN RAISE EXCEPTION '请检查货品名称、数量和单价'; END IF;
  UPDATE order_items SET product_name=trim(r->>'product_name'),model_spec=nullif(trim(r->>'model_spec'),''),quantity=q,unit=coalesce(r->>'unit',unit),
   uom=CASE WHEN r ? 'uom' THEN r->>'uom' ELSE uom END,unit_price=p,total_price=round(q*p,2),
   product_model=CASE WHEN r ? 'product_model' THEN nullif(r->>'product_model','') ELSE product_model END,
   customer_note=CASE WHEN r ? 'customer_note' THEN nullif(trim(r->>'customer_note'),'') ELSE customer_note END
  WHERE id=(r->>'id')::uuid AND order_id=p_order;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION '有一项商品已经不在这张单里，请刷新后重试'; END IF;
  changed:=changed+1;
 END LOOP;

 IF cardinality(coalesce(p_delete,'{}'))>0 THEN
  DELETE FROM order_items WHERE order_id=p_order AND id=ANY(p_delete);
  GET DIAGNOSTICS removed=ROW_COUNT;
 END IF;

 SELECT coalesce(sum(coalesce(total_price,quantity*unit_price)),0)*keep INTO net FROM order_items WHERE order_id=p_order;
 next:=greatest(0,round(CASE mode WHEN 'tax_after_discount' THEN (net-disc)*1.06+inst WHEN 'tax_before_discount' THEN net*1.06+inst-disc ELSE net+inst-disc END,2));
 IF next IS DISTINCT FROM o.amount THEN
  PERFORM set_config('houzy.order_draft_rpc','on',true);
  UPDATE orders SET amount=next,updated_at=now() WHERE id=p_order;
  PERFORM set_config('houzy.order_draft_rpc','off',true);
 END IF;
 IF added+removed>0 OR next IS DISTINCT FROM o.amount THEN
  INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes)
  VALUES(p_order,'draft',me.id,me.role,me.name,'草稿商品：'||concat_ws('、',CASE WHEN added>0 THEN '补录 '||added||' 项' END,
   CASE WHEN changed>0 THEN '修改' END,CASE WHEN removed>0 THEN '删除 '||removed||' 项' END)
   ||'；金额 '||to_char(o.amount,'FM999999990.00')||' → '||to_char(next,'FM999999990.00'));
 END IF;
 RETURN jsonb_build_object('amount',next,'was',o.amount,'added',added,'changed',changed,'removed',removed,'check_tax',unsure);
END $$;
REVOKE ALL ON FUNCTION public.order_draft_items(uuid,jsonb,jsonb,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.order_draft_items(uuid,jsonb,jsonb,uuid[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

-- 检查：两格都应该是 true
SELECT pg_get_functiondef('public.recompute_order_status(uuid)'::regprocedure) ~ $r$'draft'$r$ AS 草稿不自动推进,
 has_function_privilege('authenticated','public.order_draft_items(uuid,jsonb,jsonb,uuid[])','EXECUTE') AND NOT has_function_privilege('anon','public.order_draft_items(uuid,jsonb,jsonb,uuid[])','EXECUTE') AS 草稿商品可保存;
