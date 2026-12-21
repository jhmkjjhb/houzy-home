-- order_factory_link_migration.sql  (2026-12-21, user confirmed)
-- 工厂免登录链接：一家工厂一张单一条链接，页面按进度显示当前一步。
--   签名接单 → 图纸（店里审核 + 客户确认）→ 进度照片 → 成品（店里审核）→ 发货（收款阶段照旧挡）
-- 工厂签名接单后才进「生产中」，取代 assign_starts_production_migration.sql 的「选好工厂就直接进」。
-- 工厂端只能通过 Edge Function factory-link（service_role）进来；这里的 factory_link_view/act/file 不给 anon。
-- 工厂看不到售价、客户资料、付款期数，也看不到其他工厂。换工厂、取消订单或换新链接，旧链接马上失效。
-- 依赖：order_drawings、supplier_per_stage、recompute_and_reject、order_visibility、order_pay_stages、paid_resume_progress、notification_inbox。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

-- 1) 选好工厂不再自动开工；付款后仍按商品实际进度推进
DROP TRIGGER IF EXISTS trg_assign_starts_production ON public.order_items;
DROP FUNCTION IF EXISTS public._assign_starts_production();
CREATE OR REPLACE FUNCTION public._resume_after_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 BEGIN
  PERFORM recompute_order_status(NEW.id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING '付款后推进进度失败 %: %',NEW.order_no,SQLERRM;
 END;
 RETURN NULL;
END $$;

-- 2) 表
CREATE OR REPLACE FUNCTION public._factory_token() RETURNS text LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT replace(gen_random_uuid()::text,'-','');
$$;
REVOKE ALL ON FUNCTION public._factory_token() FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS public.order_factory_links(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
 supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
 token text NOT NULL UNIQUE DEFAULT public._factory_token(),
 needs_drawing boolean NOT NULL DEFAULT true,
 due_on date, note text CHECK(length(note)<=500),
 skip_customer_version int,            -- 店长说明不用等客户确认的那一版图纸
 opened_at timestamptz, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(order_id,supplier_id));
CREATE TABLE IF NOT EXISTS public.order_factory_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 link_id uuid NOT NULL REFERENCES public.order_factory_links(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('accept','reject','drawing','drawing_ok','progress','finish','ship')),
 signer text, strokes jsonb, files jsonb NOT NULL DEFAULT '[]'::jsonb, note text, items jsonb, extra jsonb,
 review text CHECK(review IN ('pending','approved','returned')), review_note text, reviewed_by text, reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX IF NOT EXISTS order_factory_events_link_idx ON public.order_factory_events(link_id,created_at);
ALTER TABLE public.order_factory_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_factory_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_factory_links,public.order_factory_events FROM PUBLIC,anon,authenticated;
-- 图纸可以有几张；第一张等于 drawing_url，对不上就代表后来换过图纸，不再显示
ALTER TABLE public.order_drawings ADD COLUMN IF NOT EXISTS files jsonb;

-- 3) 现在到哪一步
CREATE OR REPLACE FUNCTION public._factory_state(l public.order_factory_links)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; n int; np int; ni int; nr int; e order_factory_events%ROWTYPE; d order_drawings%ROWTYPE; f text;
BEGIN
 SELECT * INTO o FROM orders WHERE id=l.order_id;
 SELECT count(*),count(*) FILTER(WHERE coalesce(item_status,'pending')='pending'),count(*) FILTER(WHERE item_status='in_production'),count(*) FILTER(WHERE item_status='ready')
  INTO n,np,ni,nr FROM order_items WHERE order_id=l.order_id AND supplier_id=l.supplier_id;
 IF n=0 OR o.status IN ('draft','cancelled','closed') THEN RETURN 'gone'; END IF;
 IF o.status='pending_payment' THEN RETURN 'hold'; END IF;
 IF np>0 THEN RETURN 'accept'; END IF;
 IF ni>0 THEN
  IF l.needs_drawing THEN
   SELECT * INTO d FROM order_drawings WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND drawing_url IS NOT NULL;
   SELECT * INTO e FROM order_factory_events WHERE link_id=l.id AND kind='drawing' ORDER BY created_at DESC LIMIT 1;
   IF d.id IS NOT NULL AND (e.id IS NULL OR d.uploaded_at>e.created_at) THEN
    IF d.sup_confirmed_at IS NULL THEN RETURN 'drawing_check'; END IF;
    IF d.staff_confirmed_at IS NULL THEN RETURN 'drawing_wait'; END IF;
    IF d.cust_confirmed_at IS NULL AND l.skip_customer_version IS DISTINCT FROM d.version THEN RETURN 'customer_wait'; END IF;
   ELSE
    RETURN CASE e.review WHEN 'pending' THEN 'drawing_wait' WHEN 'returned' THEN 'drawing_fix' ELSE 'drawing' END;
   END IF;
  END IF;
  SELECT review INTO f FROM order_factory_events WHERE link_id=l.id AND kind='finish' ORDER BY created_at DESC LIMIT 1;
  RETURN CASE f WHEN 'pending' THEN 'finish_wait' WHEN 'returned' THEN 'finish_fix' ELSE 'produce' END;
 END IF;
 IF nr>0 THEN RETURN CASE WHEN _pay_stage_unpaid_seq(o,1) IS NULL THEN 'ship' ELSE 'ship_blocked' END; END IF;
 RETURN 'shipped';
END $$;

CREATE OR REPLACE FUNCTION public._factory_items(l public.order_factory_links)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('name',product_name,'spec',model_spec,'qty',quantity,'unit',coalesce(unit,uom),'section',section) ORDER BY sort_order,id),'[]'::jsonb)
 FROM order_items WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND coalesce(unit_price,0)>=0;  -- 优惠行不给工厂看
$$;
CREATE OR REPLACE FUNCTION public._factory_hash(l public.order_factory_links)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(_factory_items(l)::text||coalesce(l.due_on::text,'')||coalesce(l.note,''),'UTF8')),'hex');
$$;
CREATE OR REPLACE FUNCTION public._factory_log(l public.order_factory_links,p_text text,p_push text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; s text;
BEGIN
 SELECT * INTO o FROM orders WHERE id=l.order_id; SELECT name INTO s FROM suppliers WHERE id=l.supplier_id;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(o.id,o.status,NULL,'supplier',coalesce(s,'厂家'),p_text);
 IF p_push IS NOT NULL THEN
  BEGIN PERFORM _push_send(_push_managers(o.store_id),p_push||' '||o.order_no,coalesce(s,'厂家')||' · '||p_text,'/portal/staff.html','fac-'||l.id);
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END IF;
END $$;

-- 4) 工厂端（只给 service_role）
CREATE OR REPLACE FUNCTION public.factory_link_view(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE; o orders%ROWTYPE; st text; d order_drawings%ROWTYPE;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token;
 IF l.id IS NULL THEN RETURN NULL; END IF;
 st:=_factory_state(l);
 IF st='gone' THEN RETURN jsonb_build_object('state','gone'); END IF;
 UPDATE order_factory_links SET opened_at=coalesce(opened_at,now()) WHERE id=l.id;
 SELECT * INTO o FROM orders WHERE id=l.order_id;
 SELECT * INTO d FROM order_drawings WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND drawing_url IS NOT NULL;
 RETURN jsonb_build_object('state',st,'order_no',o.order_no,'factory',(SELECT name FROM suppliers WHERE id=l.supplier_id),
  'items',_factory_items(l),'hash',_factory_hash(l),'due_on',l.due_on,'note',l.note,'needs_drawing',l.needs_drawing,
  'drawing',CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('version',d.version,'files',CASE WHEN d.files->>0=d.drawing_url THEN d.files ELSE jsonb_build_array(d.drawing_url) END) END,
  'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind,'signer',signer,'files',files,'note',note,'review',review,'review_note',review_note,'extra',extra,'at',created_at) ORDER BY created_at),'[]'::jsonb) FROM order_factory_events WHERE link_id=l.id));
END $$;

-- 上传前问：可以传到哪个文件夹（每条链接最多 200 个文件）
CREATE OR REPLACE FUNCTION public.factory_link_folder(p_token text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token;
 IF l.id IS NULL OR _factory_state(l) IN ('gone','hold','accept','shipped') THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='order-attachments' AND name LIKE 'factory/'||l.id||'/%')>=200 THEN RETURN NULL; END IF;
 RETURN 'factory/'||l.id||'/';
END $$;

-- 工厂能不能看这个文件：自己传的，或店里给这家工厂的图纸
CREATE OR REPLACE FUNCTION public.factory_link_file(p_token text,p_path text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token;
 IF l.id IS NULL OR _factory_state(l)='gone' OR p_path LIKE '%..%' THEN RETURN false; END IF;
 RETURN p_path LIKE 'factory/'||l.id||'/%' OR p_path LIKE 'drawings/'||l.order_id||'/'||l.supplier_id||'/%';
END $$;

CREATE OR REPLACE FUNCTION public.factory_link_act(p_token text,p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE; st text; v_name text:=left(btrim(coalesce(p_data->>'name','')),80); v_note text:=nullif(left(btrim(coalesce(p_data->>'note','')),500),'');
 v_files jsonb:=coalesce(p_data->'files','[]'::jsonb); v_strokes jsonb:=p_data->'strokes'; n int; pts int; need int; cnt int; v_ship text; v_track text;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token FOR UPDATE;
 IF l.id IS NULL THEN RAISE EXCEPTION 'LINK_INVALID'; END IF;
 PERFORM 1 FROM orders WHERE id=l.order_id FOR UPDATE;
 st:=_factory_state(l);
 IF NOT (CASE p_action WHEN 'accept' THEN st='accept' WHEN 'reject' THEN st='accept'
   WHEN 'drawing' THEN st IN ('drawing','drawing_fix','drawing_check') WHEN 'drawing_ok' THEN st='drawing_check'
   WHEN 'progress' THEN st IN ('produce','finish_fix') WHEN 'finish' THEN st IN ('produce','finish_fix') WHEN 'ship' THEN st='ship' ELSE false END) THEN
  RAISE EXCEPTION '%',CASE WHEN st='ship_blocked' THEN 'SHIP_BLOCKED' ELSE 'STEP_CHANGED' END;
 END IF;
 -- 签名
 IF p_action IN ('accept','finish') THEN
  IF v_name='' THEN RAISE EXCEPTION 'NAME_REQUIRED'; END IF;
  IF jsonb_typeof(v_strokes) IS DISTINCT FROM 'array' OR length(v_strokes::text)>120000 OR EXISTS(SELECT 1 FROM jsonb_array_elements(v_strokes) s WHERE jsonb_typeof(s)<>'array') THEN RAISE EXCEPTION 'SIGN_REQUIRED'; END IF;
  SELECT coalesce(sum(jsonb_array_length(s)),0) INTO pts FROM jsonb_array_elements(v_strokes) s;
  IF pts<8 OR EXISTS(SELECT 1 FROM jsonb_array_elements(v_strokes) s,jsonb_array_elements(s) p WHERE jsonb_typeof(p)<>'array' OR jsonb_array_length(p)<>2 OR jsonb_typeof(p->0)<>'number' OR jsonb_typeof(p->1)<>'number') THEN RAISE EXCEPTION 'SIGN_REQUIRED'; END IF;
 ELSE v_strokes:=NULL; END IF;
 -- 文件：只认自己文件夹里真的存在的
 need:=CASE p_action WHEN 'drawing' THEN 1 WHEN 'progress' THEN 1 WHEN 'finish' THEN 3 WHEN 'ship' THEN 1 ELSE 0 END;
 IF jsonb_typeof(v_files)<>'array' THEN RAISE EXCEPTION 'FILES_REQUIRED'; END IF;
 IF need=0 THEN v_files:='[]'::jsonb; END IF;
 n:=jsonb_array_length(v_files);
 IF n<need THEN RAISE EXCEPTION 'FILES_REQUIRED'; END IF;
 IF n>12 OR (SELECT count(DISTINCT f) FROM jsonb_array_elements_text(v_files) f)<>n OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(v_files) f WHERE f NOT LIKE 'factory/'||l.id||'/%'
   OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='order-attachments' AND name=f)) THEN RAISE EXCEPTION 'FILES_REQUIRED'; END IF;

 IF p_action='accept' THEN
  IF p_data->>'hash' IS DISTINCT FROM _factory_hash(l) THEN RAISE EXCEPTION 'STEP_CHANGED'; END IF;
  INSERT INTO order_factory_events(link_id,kind,signer,strokes,items,extra) VALUES(l.id,'accept',v_name,v_strokes,_factory_items(l),jsonb_build_object('due_on',l.due_on,'note',l.note));
  UPDATE order_items SET item_status='in_production' WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND coalesce(item_status,'pending')='pending';
  GET DIAGNOSTICS cnt=ROW_COUNT;
  PERFORM _factory_log(l,'✍️ '||v_name||' 签名接单（'||cnt||' 项）','工厂已接单');
 ELSIF p_action='reject' THEN
  IF v_note IS NULL THEN RAISE EXCEPTION 'NOTE_REQUIRED'; END IF;
  INSERT INTO order_factory_events(link_id,kind,signer,note,items) VALUES(l.id,'reject',nullif(v_name,''),v_note,_factory_items(l));
  UPDATE order_items SET supplier_id=NULL,item_status='pending' WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND coalesce(item_status,'pending')='pending';
  PERFORM _factory_log(l,'❌ 不接单，原因：'||v_note||'（请重新选工厂）','工厂不接单');
 ELSIF p_action='drawing' THEN
  INSERT INTO order_factory_events(link_id,kind,files,note,review) VALUES(l.id,'drawing',v_files,v_note,'pending');
  PERFORM _factory_log(l,'📐 上传图纸，等门店审核'||coalesce('：'||v_note,''),'图纸待审核');
 ELSIF p_action='drawing_ok' THEN
  UPDATE order_drawings SET sup_confirmed_at=now(),updated_at=now() WHERE order_id=l.order_id AND supplier_id=l.supplier_id;
  INSERT INTO order_factory_events(link_id,kind) VALUES(l.id,'drawing_ok');
  PERFORM _factory_log(l,'✅ 工厂确认门店给的图纸',NULL);
 ELSIF p_action='progress' THEN
  INSERT INTO order_factory_events(link_id,kind,files,note) VALUES(l.id,'progress',v_files,v_note);
  PERFORM _factory_log(l,'📷 上传进度照片 '||n||' 张'||coalesce('：'||v_note,''),NULL);
 ELSIF p_action='finish' THEN
  INSERT INTO order_factory_events(link_id,kind,signer,strokes,files,note,review) VALUES(l.id,'finish',v_name,v_strokes,v_files,v_note,'pending');
  PERFORM _factory_log(l,'🛠 '||v_name||' 提交成品照片 '||n||' 张，等门店审核','成品待审核');
 ELSE
  v_ship:=nullif(left(btrim(coalesce(p_data->>'carrier','')),80),''); v_track:=nullif(left(btrim(coalesce(p_data->>'tracking','')),80),'');
  IF v_ship IS NULL THEN RAISE EXCEPTION 'CARRIER_REQUIRED'; END IF;
  UPDATE order_items SET item_status='shipped' WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND item_status='ready';
  GET DIAGNOSTICS cnt=ROW_COUNT;
  INSERT INTO order_shipments(order_id,supplier_id,carrier,tracking_no,ship_time,notes,updated_at) VALUES(l.order_id,l.supplier_id,v_ship,v_track,now(),v_note,now())
   ON CONFLICT(order_id,supplier_id) DO UPDATE SET carrier=EXCLUDED.carrier,tracking_no=EXCLUDED.tracking_no,ship_time=now(),notes=coalesce(EXCLUDED.notes,order_shipments.notes),updated_at=now();
  INSERT INTO order_factory_events(link_id,kind,files,note,extra) VALUES(l.id,'ship',v_files,v_note,jsonb_build_object('carrier',v_ship,'tracking',v_track));
  PERFORM _factory_log(l,'📦 已发货 '||cnt||' 项；物流：'||v_ship||coalesce('；单号 '||v_track,''),'工厂已发货');
 END IF;
 RETURN factory_link_view(p_token);
END $$;

-- 5) 门店端
CREATE OR REPLACE FUNCTION public.factory_link_list(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF coalesce(auth_user_level(),0)<1 OR NOT _order_visible(p_order) THEN RAISE EXCEPTION '没有权限'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'supplier_id',l.supplier_id,'state',_factory_state(l),'needs_drawing',l.needs_drawing,'due_on',l.due_on,'note',l.note,'opened_at',l.opened_at,'created_at',l.created_at,
   'token',CASE WHEN auth_user_level()>=2 THEN l.token END,'phone',CASE WHEN auth_user_level()>=2 THEN s.phone END,
   'events',(SELECT coalesce(jsonb_agg(to_jsonb(e)-'link_id'-'items' ORDER BY e.created_at),'[]'::jsonb) FROM order_factory_events e WHERE e.link_id=l.id))),'[]'::jsonb)
  FROM order_factory_links l JOIN suppliers s ON s.id=l.supplier_id WHERE l.order_id=p_order);
END $$;

CREATE OR REPLACE FUNCTION public.factory_link_save(p_order uuid,p_supplier uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; l order_factory_links%ROWTYPE; sup text; o orders%ROWTYPE;
BEGIN
 me:=_pay_plan_actor(p_order);
 SELECT * INTO o FROM orders WHERE id=p_order;
 IF o.status IN ('draft','pending_payment','cancelled','closed','completed') THEN RAISE EXCEPTION '首期款到账后才能发链接给工厂'; END IF;
 IF NOT EXISTS(SELECT 1 FROM order_items WHERE order_id=p_order AND supplier_id=p_supplier) THEN RAISE EXCEPTION '这家工厂没有分到商品，请先选工厂并保存'; END IF;
 INSERT INTO order_factory_links(order_id,supplier_id,needs_drawing,due_on,note,created_by)
  VALUES(p_order,p_supplier,coalesce((p_data->>'needs_drawing')::boolean,true),nullif(p_data->>'due_on','')::date,nullif(btrim(coalesce(p_data->>'note','')),''),me.id)
  ON CONFLICT(order_id,supplier_id) DO UPDATE SET needs_drawing=EXCLUDED.needs_drawing,due_on=EXCLUDED.due_on,note=EXCLUDED.note
  RETURNING * INTO l;
 SELECT name INTO sup FROM suppliers WHERE id=p_supplier;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(p_order,o.status,me.id,me.role,me.name,
  '🔗 工厂链接「'||coalesce(sup,'')||'」：'||CASE WHEN l.needs_drawing THEN '要图纸' ELSE '不用图纸' END||coalesce('，交货 '||l.due_on,''));
 RETURN jsonb_build_object('ok',true,'token',l.token);
END $$;

CREATE OR REPLACE FUNCTION public.factory_link_review(p_event uuid,p_ok boolean,p_note text,p_base text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; e order_factory_events%ROWTYPE; l order_factory_links%ROWTYPE; st text; v_note text:=nullif(left(btrim(coalesce(p_note,'')),500),''); urls jsonb; sup text; cnt int; what text;
BEGIN
 SELECT * INTO e FROM order_factory_events WHERE id=p_event;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这份提交'; END IF;
 SELECT * INTO l FROM order_factory_links WHERE id=e.link_id FOR UPDATE;
 me:=_pay_plan_actor(l.order_id);
 PERFORM 1 FROM orders WHERE id=l.order_id FOR UPDATE;
 SELECT * INTO e FROM order_factory_events WHERE id=p_event;
 st:=_factory_state(l);
 IF e.review IS DISTINCT FROM 'pending' OR NOT ((e.kind='drawing' AND st='drawing_wait') OR (e.kind='finish' AND st='finish_wait'))
   OR EXISTS(SELECT 1 FROM order_factory_events x WHERE x.link_id=l.id AND x.kind=e.kind AND x.created_at>e.created_at) THEN RAISE EXCEPTION '这份已经处理过了，请刷新页面'; END IF;
 IF p_ok IS NULL THEN RAISE EXCEPTION '请选择通过或退回'; END IF;
 IF NOT p_ok AND v_note IS NULL THEN RAISE EXCEPTION '退回要写原因，工厂才知道改哪里'; END IF;
 UPDATE order_factory_events SET review=CASE WHEN p_ok THEN 'approved' ELSE 'returned' END,review_note=v_note,reviewed_by=me.name,reviewed_at=now() WHERE id=e.id;
 what:=CASE e.kind WHEN 'drawing' THEN '图纸' ELSE '成品' END;
 IF p_ok AND e.kind='drawing' THEN
  IF p_base !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/order-attachments/$' THEN RAISE EXCEPTION '图纸地址不正确'; END IF;
  SELECT jsonb_agg(p_base||f ORDER BY i) INTO urls FROM jsonb_array_elements_text(e.files) WITH ORDINALITY t(f,i);
  INSERT INTO order_drawings(order_id,supplier_id,drawing_url,files,version,uploaded_role,uploaded_at,staff_confirmed_at,staff_confirmed_by,staff_confirmed_name,sup_confirmed_at,updated_at)
   VALUES(l.order_id,l.supplier_id,urls->>0,urls,1,'supplier',clock_timestamp(),now(),me.id,me.name,now(),now())
   ON CONFLICT(order_id,supplier_id) DO UPDATE SET drawing_url=EXCLUDED.drawing_url,files=EXCLUDED.files,version=order_drawings.version+1,uploaded_by=NULL,uploaded_role='supplier',uploaded_at=EXCLUDED.uploaded_at,
    cust_confirmed_at=NULL,cust_confirmed_by=NULL,cust_sign_image=NULL,staff_confirmed_at=now(),staff_confirmed_by=me.id,staff_confirmed_name=me.name,sup_confirmed_at=now(),sup_confirmed_by=NULL,updated_at=now();
 ELSIF p_ok THEN
  UPDATE order_items SET item_status='ready' WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND item_status='in_production';
 END IF;
 SELECT name INTO sup FROM suppliers WHERE id=l.supplier_id;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(l.order_id,(SELECT status FROM orders WHERE id=l.order_id),me.id,me.role,me.name,
  CASE WHEN p_ok THEN '✅ 审核通过：' ELSE '↩️ 退回：' END||coalesce(sup,'')||' 的'||what||coalesce('；'||v_note,''));
 RETURN jsonb_build_object('ok',true,'state',_factory_state(l));
END $$;

-- 店长处理：skip_customer 不等客户确认图纸 / start 工厂已口头接单 / renew 换新链接（旧的失效）
CREATE OR REPLACE FUNCTION public.factory_link_manage(p_link uuid,p_action text,p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; l order_factory_links%ROWTYPE; st text; v_note text:=nullif(left(btrim(coalesce(p_note,'')),300),''); sup text; txt text;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE id=p_link FOR UPDATE;
 IF l.id IS NULL THEN RAISE EXCEPTION '找不到这条链接'; END IF;
 me:=_pay_plan_actor(l.order_id); st:=_factory_state(l);
 IF p_action='renew' THEN
  UPDATE order_factory_links SET token=_factory_token(),opened_at=NULL WHERE id=l.id RETURNING * INTO l; txt:='🔗 换了新链接，旧链接已失效';
 ELSIF v_note IS NULL THEN RAISE EXCEPTION '请填写原因';
 ELSIF p_action='skip_customer' AND st='customer_wait' THEN
  UPDATE order_factory_links SET skip_customer_version=(SELECT version FROM order_drawings WHERE order_id=l.order_id AND supplier_id=l.supplier_id) WHERE id=l.id;
  txt:='⚠ 不等客户在系统确认图纸，直接生产；原因：'||v_note;
 ELSIF p_action='start' AND st='accept' THEN
  UPDATE order_items SET item_status='in_production' WHERE order_id=l.order_id AND supplier_id=l.supplier_id AND coalesce(item_status,'pending')='pending';
  txt:='⚠ 工厂没有签名，由店长代为开始生产；原因：'||v_note;
 ELSE RAISE EXCEPTION '现在不能这样操作，请刷新页面'; END IF;
 SELECT name INTO sup FROM suppliers WHERE id=l.supplier_id;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(l.order_id,(SELECT status FROM orders WHERE id=l.order_id),me.id,me.role,me.name,coalesce(sup,'')||'：'||txt);
 RETURN jsonb_build_object('ok',true,'token',l.token);
END $$;

-- 客户看图纸：同一版有几张就给几张
CREATE OR REPLACE FUNCTION public.drawing_customer_list(p_order_id UUID, p_phone TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('supplier_id',d.supplier_id,'supplier_name',s.name,'drawing_url',d.drawing_url,
   'files',CASE WHEN d.files->>0=d.drawing_url THEN d.files ELSE jsonb_build_array(d.drawing_url) END,'version',d.version,
   'cust_confirmed_at',d.cust_confirmed_at,'cust_sign_image',d.cust_sign_image,'staff_confirmed_at',d.staff_confirmed_at,'sup_confirmed_at',d.sup_confirmed_at) ORDER BY s.name),'[]'::jsonb)
 FROM order_drawings d LEFT JOIN suppliers s ON s.id=d.supplier_id
 WHERE d.order_id=p_order_id AND d.drawing_url IS NOT NULL
  AND EXISTS(SELECT 1 FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=p_order_id AND c.phone=p_phone);
$$;

REVOKE ALL ON FUNCTION public._factory_state(public.order_factory_links),public._factory_items(public.order_factory_links),public._factory_hash(public.order_factory_links),public._factory_log(public.order_factory_links,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.factory_link_view(text),public.factory_link_folder(text),public.factory_link_file(text,text),public.factory_link_act(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.factory_link_view(text),public.factory_link_folder(text),public.factory_link_file(text,text),public.factory_link_act(text,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.factory_link_list(uuid),public.factory_link_save(uuid,uuid,jsonb),public.factory_link_review(uuid,boolean,text,text),public.factory_link_manage(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.factory_link_list(uuid),public.factory_link_save(uuid,uuid,jsonb),public.factory_link_review(uuid,boolean,text,text),public.factory_link_manage(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.drawing_customer_list(uuid,text) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
