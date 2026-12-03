-- Structured multi-item material bundles for renovation additions.
-- Run after renovation_prorate_installments_migration.sql and
-- renovation_addition_list_rate_migration.sql. This keeps one signature and
-- one payment adjustment per material bundle while preserving each item.
BEGIN;

ALTER TABLE public.renovation_additions
 ADD COLUMN IF NOT EXISTS line_items jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='renovation_additions_line_items_array'
   AND conrelid='public.renovation_additions'::regclass) THEN
  ALTER TABLE public.renovation_additions ADD CONSTRAINT renovation_additions_line_items_array
   CHECK(jsonb_typeof(line_items)='array');
 END IF;
END$$;

-- Store bundle lines only after the existing command has enforced project access,
-- revision checks, installment allocation and the ordinary addition constraints.
CREATE OR REPLACE FUNCTION public.renovation_addition_items_set(p_addition uuid,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a renovation_additions%ROWTYPE;p renovation_projects%ROWTYPE;v jsonb;total numeric:=0;
BEGIN
 IF auth.uid() IS NULL OR p_items IS NULL OR jsonb_typeof(p_items)<>'array'
   OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 30 THEN
  RAISE EXCEPTION '材料明细无效，请添加1至30项材料';
 END IF;
 SELECT * INTO a FROM renovation_additions WHERE id=p_addition FOR UPDATE;
 SELECT * INTO p FROM renovation_projects WHERE id=a.project_id;
 IF a.id IS NULL OR a.category<>'material' OR a.voided_at IS NOT NULL
   OR a.signature_status<>'pending' OR NOT _reno_access(p.store_id,p.created_by) THEN
  RAISE EXCEPTION '无权修改此待签材料增项';
 END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(v)<>'object' OR coalesce(length(trim(v->>'name')),0) NOT BETWEEN 1 AND 200
    OR length(coalesce(v->>'spec',''))>500 OR coalesce(length(trim(v->>'unit')),0) NOT BETWEEN 1 AND 50
    OR coalesce((v->>'qty')::numeric,0)<=0 OR coalesce((v->>'qty')::numeric,0)>100000000
    OR (v->>'qty')::numeric<>round((v->>'qty')::numeric,3)
    OR coalesce((v->>'rate')::numeric,0)<=0 OR coalesce((v->>'rate')::numeric,0)>100000000
    OR (v->>'rate')::numeric<>round((v->>'rate')::numeric,2) THEN
   RAISE EXCEPTION '材料明细名称、规格、数量、单位或单价无效';
  END IF;
  total:=total+round((v->>'qty')::numeric*(v->>'rate')::numeric,2);
 END LOOP;
 IF round(total,2)<>a.amount THEN RAISE EXCEPTION '材料明细合计与新增单金额不一致，请刷新重试'; END IF;
 UPDATE public.renovation_additions SET line_items=p_items WHERE id=p_addition RETURNING * INTO a;
 INSERT INTO public.renovation_audit(project_id,actor,action,payload)
  VALUES(a.project_id,auth.uid(),'addition_material_items_set',jsonb_build_object('addition_id',a.id,'line_items',p_items));
 RETURN to_jsonb(a);
END;$$;
REVOKE ALL ON FUNCTION public.renovation_addition_items_set(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- Atomic create: if either the addition or its structured lines fails, neither is saved.
CREATE OR REPLACE FUNCTION public.renovation_addition_bundle_command(p_id uuid,p_revision integer,p_entry uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v jsonb;items jsonb;payload jsonb;total numeric:=0;summary text:='';line text;result jsonb;
BEGIN
 items:=p_data->'items';
 IF p_data->>'category'<>'material' OR items IS NULL OR jsonb_typeof(items)<>'array'
   OR jsonb_array_length(items) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '材料明细无效，请添加1至30项材料'; END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(items) LOOP
  IF jsonb_typeof(v)<>'object' OR coalesce(length(trim(v->>'name')),0) NOT BETWEEN 1 AND 200
    OR length(coalesce(v->>'spec',''))>500 OR coalesce(length(trim(v->>'unit')),0) NOT BETWEEN 1 AND 50
    OR coalesce((v->>'qty')::numeric,0)<=0 OR coalesce((v->>'qty')::numeric,0)>100000000
    OR (v->>'qty')::numeric<>round((v->>'qty')::numeric,3)
    OR coalesce((v->>'rate')::numeric,0)<=0 OR coalesce((v->>'rate')::numeric,0)>100000000
    OR (v->>'rate')::numeric<>round((v->>'rate')::numeric,2) THEN RAISE EXCEPTION '材料明细名称、规格、数量、单位或单价无效'; END IF;
  total:=total+round((v->>'qty')::numeric*(v->>'rate')::numeric,2);
  line:=trim(v->>'name')||CASE WHEN coalesce(v->>'spec','')<>'' THEN '（'||trim(v->>'spec')||'）' ELSE '' END||' '||trim(v->>'qty')||trim(v->>'unit')||' × RM '||to_char((v->>'rate')::numeric,'FM999999999999990.00')||' = RM '||to_char(round((v->>'qty')::numeric*(v->>'rate')::numeric,2),'FM999999999999990.00');
  summary:=summary||CASE WHEN summary='' THEN '' ELSE E'\n' END||line;
 END LOOP;
 IF length(summary)>2000 THEN RAISE EXCEPTION '材料明细过长，请精简规格或分成两张增项单'; END IF;
 IF total<0.01 OR total>100000000 THEN RAISE EXCEPTION '材料合计金额超出范围'; END IF;
 payload:=jsonb_build_object('category','material','name','材料包（'||jsonb_array_length(items)||'项）','spec',summary,
   'qty',1,'unit','批','rate',round(total,2),'group_name',p_data->>'group_name','payment_node',p_data->>'payment_node');
 result:=public.renovation_addition_command(p_id,p_revision,'add',p_entry,payload);
 PERFORM public.renovation_addition_items_set(p_entry,items);
 SELECT to_jsonb(a) INTO result FROM public.renovation_additions a WHERE a.id=p_entry;
 RETURN result;
END;$$;
REVOKE ALL ON FUNCTION public.renovation_addition_bundle_command(uuid,integer,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_addition_bundle_command(uuid,integer,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public._reno_addition_terms(p_addition uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('addition_id',a.id,'contract_no',p.contract_no,'address',p.address,'category',a.category,'name',a.name,
 'spec',a.spec,'qty',a.qty,'unit',a.unit,'rate',a.rate,'amount',a.amount,'line_items',a.line_items,
 'payment_node',CASE WHEN a.signature_status='pending' AND a.voided_at IS NULL AND _reno_prorate_preview(p.id,a.amount) IS NOT NULL THEN '按合同比例并入未付清的各期' ELSE a.payment_node END,
 'payment_plan',CASE WHEN a.signature_status='pending' AND a.voided_at IS NULL THEN _reno_prorate_preview(p.id,a.amount) END,
 'original_total',coalesce((p.snapshot->>'net')::numeric,0),'current_total',p.current_total,'after_sign_total',p.current_total+a.amount,
 'warranty_note','新增项目质保范围及期限待双方补充确认，不自动沿用其他产品质保')
 ||CASE WHEN a.list_rate IS NOT NULL THEN jsonb_build_object('list_rate',a.list_rate,'list_amount',round(a.qty*a.list_rate,2)) ELSE '{}'::jsonb END
 FROM renovation_additions a JOIN renovation_projects p ON p.id=a.project_id WHERE a.id=p_addition;
$$;
REVOKE ALL ON FUNCTION public._reno_addition_terms(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.renovation_customer_additions(p_token uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'category',a.category,'name',a.name,'spec',a.spec,'qty',a.qty,'unit',a.unit,'rate',a.rate,
 'amount',a.amount,'list_rate',a.list_rate,'line_items',a.line_items,'payment_node',a.payment_node,'signature_status',a.signature_status,'signed_at',a.signed_at,'signer_name',a.signer_name,
 'signature_hash',a.signature_hash,'voided',a.voided_at IS NOT NULL) ORDER BY a.created_at,a.id),'[]'::jsonb)
 FROM renovation_projects p JOIN renovation_additions a ON a.project_id=p.id WHERE p.customer_token=p_token AND p.state<>'draft';
$$;
REVOKE ALL ON FUNCTION public.renovation_customer_additions(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.renovation_customer_additions(uuid) TO anon,authenticated;
COMMIT;
