-- 跟单员在「履约子订单」走完：工厂确认 → 下单 → 生产中 → 已出货 → 到货；店员在整装订单也能登记生产和出货。
-- 成交价、收款金额、合同照旧不给跟单员看；定制项仍要业主先签名才能下单。可以重复执行。
-- 重跑 renovation_follower_migration / renovation_follower_fulfil_migration 之后，要再跑这一份。
BEGIN;
ALTER TABLE public.renovation_purchase_batches
 ADD COLUMN IF NOT EXISTS production_on date,ADD COLUMN IF NOT EXISTS shipped_on date,ADD COLUMN IF NOT EXISTS ship_ref text NOT NULL DEFAULT '';

-- 一批货从下单到出货的登记。店员（有项目权限）和这个项目的跟单员都能用。
CREATE OR REPLACE FUNCTION public.renovation_batch_progress(p_project uuid,p_batch uuid,p_step text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE;b renovation_purchase_batches%ROWTYPE;old jsonb;d date;eta date;
BEGIN
 IF auth.uid() IS NULL OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION '请登录后重试'; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id=p_project FOR UPDATE;
 IF p.id IS NULL OR (_reno_access(p.store_id,p.created_by) OR _reno_is_follower(p.id)) IS NOT TRUE THEN RAISE EXCEPTION '无此项目权限'; END IF;
 IF p.state<>'executing' THEN RAISE EXCEPTION '项目当前不能登记'; END IF;
 SELECT * INTO b FROM renovation_purchase_batches WHERE id=p_batch AND project_id=p.id FOR UPDATE;
 IF b.id IS NULL THEN RAISE EXCEPTION '下单记录不存在，请刷新'; END IF;
 IF NOT EXISTS(SELECT 1 FROM renovation_work_items WHERE batch_id=b.id AND stage='ordered') THEN RAISE EXCEPTION '这批货已经到齐，不用再登记'; END IF;
 old:=to_jsonb(b);
 IF length(coalesce(p_data->>'ship_ref',''))>120 OR length(coalesce(p_data->>'order_no',''))>120 THEN RAISE EXCEPTION '单号太长，请控制在 120 字以内'; END IF;
 IF p_step='making' THEN
  IF b.shipped_on IS NOT NULL THEN RAISE EXCEPTION '这批货已登记出货'; END IF;
  d:=_reno_date_arg(p_data->>'on','开始生产日期');
  IF d<b.ordered_on THEN RAISE EXCEPTION '开始生产不能早于下单日期'; END IF;
  b.production_on:=d;
 ELSIF p_step='shipped' THEN
  d:=_reno_date_arg(p_data->>'on','出货日期');
  IF d<coalesce(b.production_on,b.ordered_on) THEN RAISE EXCEPTION '出货日期不能早于下单或开始生产的日期'; END IF;
  b.shipped_on:=d;b.ship_ref:=trim(coalesce(p_data->>'ship_ref',''));
  eta:=_reno_date_arg(p_data->>'expected_on','预计到货日',false);
  IF eta<d THEN RAISE EXCEPTION '预计到货日不能早于出货日期'; END IF;
  b.expected_on:=eta;
 ELSIF p_step='edit' THEN
  eta:=_reno_date_arg(p_data->>'expected_on','预计到货日',false);
  IF eta<coalesce(b.shipped_on,b.ordered_on) THEN RAISE EXCEPTION '预计到货日不能早于下单或出货日期'; END IF;
  IF eta<>b.expected_on AND trim(coalesce(p_data->>'reason',''))='' THEN RAISE EXCEPTION '改了到货日，请写明原因'; END IF;
  b.expected_on:=eta;b.supplier_order_no:=trim(coalesce(p_data->>'order_no',b.supplier_order_no));
 ELSIF p_step='undo' THEN
  IF b.shipped_on IS NOT NULL THEN b.shipped_on:=NULL;b.ship_ref:='';
  ELSIF b.production_on IS NOT NULL THEN b.production_on:=NULL;
  ELSE RAISE EXCEPTION '没有可以撤回的步骤'; END IF;
 ELSE RAISE EXCEPTION '不支持的操作'; END IF;
 UPDATE renovation_purchase_batches SET production_on=b.production_on,shipped_on=b.shipped_on,ship_ref=b.ship_ref,expected_on=b.expected_on,supplier_order_no=b.supplier_order_no WHERE id=b.id;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p.id,auth.uid(),'batch_'||p_step,jsonb_build_object('batch_id',b.id,'before',old,'after',to_jsonb(b),'reason',trim(coalesce(p_data->>'reason',''))));
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.renovation_batch_progress(uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_batch_progress(uuid,uuid,text,jsonb) TO authenticated;

-- 只给跟单员看的下单资料；不含备注（店员可能在备注写成本）
CREATE OR REPLACE FUNCTION public._reno_follow_flow(p_project uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object(
  'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'work_order_id',b.work_order_id,'supplier',b.supplier,'order_no',b.supplier_order_no,'ordered_on',b.ordered_on,'expected_on',b.expected_on,
    'production_on',b.production_on,'shipped_on',b.shipped_on,'ship_ref',b.ship_ref,
    'line_ids',(SELECT coalesce(jsonb_agg(i.line_id ORDER BY i.line_id),'[]'::jsonb) FROM renovation_work_items i WHERE i.batch_id=b.id AND i.stage<>'cancelled')) ORDER BY b.expected_on,b.created_at)
   FROM renovation_purchase_batches b WHERE b.project_id=p_project),'[]'::jsonb),
  'signoffs',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'work_order_id',s.work_order_id,'purpose',s.purpose,'party',s.party,'status',s.status,'line_ids',s.line_ids,
    'terms',jsonb_build_object('group_name',s.terms->>'group_name'),'locked',s.failed_checks>=8,
    'signing_token',CASE WHEN s.status='pending' THEN s.signing_token END,'sign_code',CASE WHEN s.status='pending' THEN to_jsonb(s)->>'sign_code' END,'access_code',CASE WHEN s.status='pending' THEN s.access_code END,
    'signer_company',s.signer_company,'factory_ref',s.factory_ref,'ship_on',s.ship_on,'signed_at',s.signed_at) ORDER BY s.created_at DESC)
   FROM renovation_party_signoffs s WHERE s.project_id=p_project AND s.purpose='order' AND s.status IN ('pending','signed')),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public._reno_follow_flow(uuid) FROM PUBLIC,anon,authenticated;

-- 照线上现版改三个函数，只换认得出的那几句；对不上就停，不硬改
DO $patch$
DECLARE d text;a text;
BEGIN
 d:=pg_get_functiondef('public._reno_site_payload(uuid,uuid)'::regprocedure);
 IF position('_reno_follow_flow' IN d)=0 THEN
  a:=$a$'payments',_reno_follow_payments(p.id)$a$;
  IF position(a IN d)=0 THEN RAISE EXCEPTION '工地资料函数跟预期不同，请先核对'; END IF;
  EXECUTE replace(d,a,a||$b$,'flow',_reno_follow_flow(p.id)$b$);
 END IF;
 d:=pg_get_functiondef('public.renovation_fulfillment_command(uuid,integer,text,jsonb)'::regprocedure);
 IF position($a$'schedule','flag_issue','resolve_issue') AND _reno_is_follower$a$ IN d)=0 THEN
  a:=$a$p_action IN ('place_order','schedule') AND _reno_is_follower$a$;
  IF position(a IN d)=0 THEN RAISE EXCEPTION '履约登记函数跟预期不同，请先核对'; END IF;
  EXECUTE replace(d,a,$a$p_action IN ('place_order','schedule','flag_issue','resolve_issue') AND _reno_is_follower$a$);
 END IF;
 d:=pg_get_functiondef('public.renovation_signoff_command(uuid,text,jsonb)'::regprocedure);
 IF position('_reno_is_follower' IN d)=0 THEN
  a:=$a$IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN$a$;
  IF position(a IN d)=0 THEN RAISE EXCEPTION '签字函数跟预期不同，请先核对'; END IF;
  -- 跟单员只能发 / 撤「工厂确认下单」，不能附别的文件
  EXECUTE replace(d,a,$a$IF p.id IS NULL OR (_reno_access(p.store_id,p.created_by) OR (_reno_is_follower(p.id) AND
   ((p_action='create' AND p_data->>'purpose'='order' AND coalesce(p_data->>'document_path','')='') OR
    (p_action='void' AND EXISTS(SELECT 1 FROM renovation_party_signoffs x WHERE x.id::text=p_data->>'signoff_id' AND x.project_id=p.id AND x.purpose='order'))))) IS NOT TRUE THEN$a$);
 END IF;
END $patch$;

CREATE OR REPLACE FUNCTION public.renovation_follow_fulfil(p_project uuid,p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_rev integer;v_sup uuid;r jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT _reno_is_follower(p_project) THEN RAISE EXCEPTION '你不是这个项目的跟单员'; END IF;
 IF p_action IN ('place_order','schedule','flag_issue','resolve_issue') THEN
  SELECT revision INTO v_rev FROM renovation_projects WHERE id=p_project FOR UPDATE;
  PERFORM renovation_fulfillment_command(p_project,v_rev,p_action,p_data);
 ELSIF p_action='factory_send' THEN r:=renovation_signoff_command(p_project,'create',(p_data-'document_path')||'{"purpose":"order"}');
 ELSIF p_action='factory_void' THEN PERFORM renovation_signoff_command(p_project,'void',p_data);
 ELSIF p_action IN ('making','shipped','edit','undo') THEN PERFORM renovation_batch_progress(p_project,(p_data->>'batch_id')::uuid,p_action,p_data);
 ELSE RAISE EXCEPTION '不支持的操作'; END IF;
 SELECT id INTO v_sup FROM renovation_site_supervisors WHERE project_id=p_project AND profile_id=auth.uid() AND active AND duty='follow';
 RETURN jsonb_build_object('ok',true,'result',r,'site',_reno_site_payload(p_project,v_sup));
END $$;
REVOKE ALL ON FUNCTION public.renovation_follow_fulfil(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_follow_fulfil(uuid,text,jsonb) TO authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
