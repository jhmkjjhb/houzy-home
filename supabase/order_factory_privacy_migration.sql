-- order_factory_privacy_migration.sql  (2026-12-21, user confirmed)
-- 工厂链接防泄漏：① 4 位验证码，同一部手机只输一次，错 8 次锁住 ② 图纸和照片放不公开的文件夹
-- ③（水印在网页 /f/ 里做）④ 发货 30 天后链接自动失效。
-- 顺带收紧 drawing_get_for_order：原来谁都能查任何订单的图纸，工厂也看得到别家的图纸。
-- 依赖 order_factory_link_migration.sql（那份如果重跑，要再跑一次这份）。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

-- 1) 验证码与已验证的手机
CREATE OR REPLACE FUNCTION public._factory_code() RETURNS text LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT lpad(((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int)%10000)::text,4,'0');
$$;
REVOKE ALL ON FUNCTION public._factory_code() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.order_factory_links ADD COLUMN IF NOT EXISTS access_code text NOT NULL DEFAULT public._factory_code();
ALTER TABLE public.order_factory_links ADD COLUMN IF NOT EXISTS failed_checks int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS public.order_factory_devices(
 key_hash text PRIMARY KEY,
 link_id uuid NOT NULL REFERENCES public.order_factory_links(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS order_factory_devices_link_idx ON public.order_factory_devices(link_id);
ALTER TABLE public.order_factory_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_factory_devices FROM PUBLIC,anon,authenticated;

-- 发货满 30 天
CREATE OR REPLACE FUNCTION public._factory_expired(l public.order_factory_links)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT _factory_state(l)='shipped' AND coalesce(
  (SELECT ship_time FROM order_shipments WHERE order_id=l.order_id AND supplier_id=l.supplier_id),
  (SELECT max(created_at) FROM order_factory_events WHERE link_id=l.id AND kind='ship'),
  (SELECT updated_at FROM orders WHERE id=l.order_id))<now()-interval '30 days';
$$;

-- 每次打开都先问：NULL 链接无效或过期 / ok / code 要验证码 / locked 已锁
CREATE OR REPLACE FUNCTION public.factory_link_check(p_token text,p_device text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token;
 IF l.id IS NULL OR _factory_state(l)='gone' OR _factory_expired(l) THEN RETURN NULL; END IF;
 IF length(coalesce(p_device,''))=64 AND EXISTS(SELECT 1 FROM order_factory_devices WHERE link_id=l.id AND key_hash=encode(sha256(convert_to(p_device,'UTF8')),'hex')) THEN RETURN 'ok'; END IF;
 RETURN CASE WHEN l.failed_checks>=8 THEN 'locked' ELSE 'code' END;
END $$;

CREATE OR REPLACE FUNCTION public.factory_link_login(p_token text,p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l order_factory_links%ROWTYPE; k text; o_no text;
BEGIN
 SELECT * INTO l FROM order_factory_links WHERE token=p_token FOR UPDATE;
 IF l.id IS NULL OR _factory_state(l)='gone' OR _factory_expired(l) THEN RETURN NULL; END IF;
 IF l.failed_checks>=8 THEN RETURN jsonb_build_object('status','locked'); END IF;
 IF p_code IS DISTINCT FROM l.access_code THEN
  UPDATE order_factory_links SET failed_checks=failed_checks+1 WHERE id=l.id RETURNING * INTO l;
  IF l.failed_checks>=8 THEN PERFORM _factory_log(l,'🔒 验证码连续输错 8 次，链接已锁；要用请换新链接','工厂链接被锁'); RETURN jsonb_build_object('status','locked'); END IF;
  RETURN jsonb_build_object('status','wrong','remaining',8-l.failed_checks);
 END IF;
 k:=_factory_token()||_factory_token();
 UPDATE order_factory_links SET failed_checks=0 WHERE id=l.id;
 INSERT INTO order_factory_devices(key_hash,link_id) VALUES(encode(sha256(convert_to(k,'UTF8')),'hex'),l.id);
 RETURN jsonb_build_object('status','ok','device',k);
END $$;

-- 换新链接 = 新链接 + 新验证码 + 之前验证过的手机全部作废
CREATE OR REPLACE FUNCTION public._factory_link_renewed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 NEW.access_code:=_factory_code(); NEW.failed_checks:=0;
 DELETE FROM order_factory_devices WHERE link_id=NEW.id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_factory_link_renewed ON public.order_factory_links;
CREATE TRIGGER trg_factory_link_renewed BEFORE UPDATE OF token ON public.order_factory_links
 FOR EACH ROW WHEN (NEW.token IS DISTINCT FROM OLD.token) EXECUTE FUNCTION public._factory_link_renewed();

-- 2) 不公开的文件夹。工厂的文件由 Edge Function 存取；门店登录后可看自己看得到的订单
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('factory-files','factory-files',false,20971520,ARRAY['application/pdf','image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'])
 ON CONFLICT(id) DO UPDATE SET public=false;
CREATE OR REPLACE FUNCTION public._factory_file_access(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM (
   SELECT o.id order_id,split_part(p_name,'/',3) sup FROM orders o WHERE split_part(p_name,'/',1)='drawings' AND o.id::text=split_part(p_name,'/',2)
   UNION ALL
   SELECT l.order_id,l.supplier_id::text FROM order_factory_links l WHERE split_part(p_name,'/',1)='factory' AND l.id::text=split_part(p_name,'/',2)) x
  WHERE (auth_user_level()>=1 AND _order_visible(x.order_id)) OR EXISTS(SELECT 1 FROM suppliers s WHERE s.id::text=x.sup AND s.user_id=auth.uid()
   AND EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=x.order_id AND i.supplier_id=s.id)));
$$;
REVOKE ALL ON FUNCTION public._factory_file_access(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._factory_file_access(text) TO authenticated;
DROP POLICY IF EXISTS factory_files_read ON storage.objects;
CREATE POLICY factory_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='factory-files' AND public._factory_file_access(name));
DROP POLICY IF EXISTS factory_files_add ON storage.objects;
CREATE POLICY factory_files_add ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='factory-files' AND split_part(name,'/',1)='drawings' AND public._factory_file_access(name));

-- 图纸登记内部路径时，只能是这张单、这家工厂自己的文件
CREATE OR REPLACE FUNCTION public._drawing_path_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.drawing_url ~ '^(drawings|factory)/' AND (NEW.drawing_url LIKE '%..%' OR NOT (NEW.drawing_url LIKE 'drawings/'||NEW.order_id||'/'||NEW.supplier_id||'/%'
   OR EXISTS(SELECT 1 FROM order_factory_links l WHERE l.order_id=NEW.order_id AND l.supplier_id=NEW.supplier_id AND NEW.drawing_url LIKE 'factory/'||l.id||'/%'))) THEN
  RAISE EXCEPTION '图纸文件不属于这张订单';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_drawing_path_guard ON public.order_drawings;
CREATE TRIGGER trg_drawing_path_guard BEFORE INSERT OR UPDATE OF drawing_url ON public.order_drawings FOR EACH ROW EXECUTE FUNCTION public._drawing_path_guard();

CREATE OR REPLACE FUNCTION public.drawing_get_for_order(p_order_id UUID)
RETURNS SETOF order_drawings LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT * FROM order_drawings d WHERE d.order_id=p_order_id
  AND ((auth_user_level()>=1 AND _order_visible(p_order_id)) OR EXISTS(SELECT 1 FROM suppliers s WHERE s.id=d.supplier_id AND s.user_id=auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.drawing_get_for_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.drawing_get_for_order(uuid) TO authenticated;

-- 3) 三个旧函数里认文件的地方改成新文件夹（旧文件夹里已经传过的继续认）
CREATE OR REPLACE FUNCTION public._factory_file_exists(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id IN ('factory-files','order-attachments') AND name=p_name);
$$;
CREATE OR REPLACE FUNCTION public._factory_file_ref(p_name text,p_base text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='factory-files' AND name=p_name) THEN RETURN p_name; END IF;
 IF p_base IS NULL OR p_base !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/order-attachments/$' THEN RAISE EXCEPTION '图纸地址不正确'; END IF;
 RETURN p_base||p_name;
END $$;
DO $patch$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.factory_link_act(text,text,jsonb)'::regprocedure);
 IF position('_factory_file_exists' IN d)=0 THEN
  n:=replace(d,'NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id=''order-attachments'' AND name=f)','NOT _factory_file_exists(f)');
  IF n=d THEN RAISE EXCEPTION 'factory_link_act 和预期不同，没有改动'; END IF; EXECUTE n;
 END IF;
 d:=pg_get_functiondef('public.factory_link_folder(text)'::regprocedure);
 IF position('factory-files' IN d)=0 THEN
  n:=replace(d,'bucket_id=''order-attachments''','bucket_id IN (''factory-files'',''order-attachments'')');
  IF n=d THEN RAISE EXCEPTION 'factory_link_folder 和预期不同，没有改动'; END IF; EXECUTE n;
 END IF;
 d:=pg_get_functiondef('public.factory_link_review(uuid,boolean,text,text)'::regprocedure);
 IF position('_factory_file_ref' IN d)=0 THEN
  n:=replace(replace(d,'jsonb_agg(p_base||f ORDER BY i)','jsonb_agg(_factory_file_ref(f,p_base) ORDER BY i)'),
   'IF p_base !~ ''^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/order-attachments/$'' THEN RAISE EXCEPTION ''图纸地址不正确''; END IF;','');
  IF position('_factory_file_ref' IN n)=0 OR position('p_base !~' IN n)>0 THEN RAISE EXCEPTION 'factory_link_review 和预期不同，没有改动'; END IF; EXECUTE n;
 END IF;
 d:=pg_get_functiondef('public.factory_link_list(uuid)'::regprocedure);
 IF position('access_code' IN d)=0 THEN
  n:=replace(d,'''token'',CASE','''code'',CASE WHEN auth_user_level()>=2 THEN l.access_code END,''locked'',l.failed_checks>=8,''expired'',_factory_expired(l),''devices'',(SELECT count(*) FROM order_factory_devices v WHERE v.link_id=l.id),''token'',CASE');
  IF n=d THEN RAISE EXCEPTION 'factory_link_list 和预期不同，没有改动'; END IF; EXECUTE n;
 END IF;
END $patch$;

REVOKE ALL ON FUNCTION public._factory_expired(public.order_factory_links),public._factory_file_exists(text),public._factory_file_ref(text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.factory_link_check(text,text),public.factory_link_login(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.factory_link_check(text,text),public.factory_link_login(text,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

-- 结果：每条已发出的链接现在的验证码数量应等于链接数
SELECT (SELECT count(*) FROM order_factory_links) AS "工厂链接",(SELECT count(*) FROM order_factory_links WHERE access_code ~ '^[0-9]{4}$') AS "已有验证码",
 (SELECT NOT public FROM storage.buckets WHERE id='factory-files') AS "文件夹不公开";
