-- 图纸客户签名：店里把「审核过的图纸」发一条链接给客户，客户输手机尾 4 位就能看图、签名，不用登录。
-- 顺序固定：工厂确认 → 店面审核 → 客户签名。没审核好的图纸客户看不到，也签不了。可以重复执行。
-- 依赖：order_drawings、order_factory_link、order_factory_privacy 都已运行。
BEGIN;
ALTER TABLE public.order_drawings ADD COLUMN IF NOT EXISTS cust_signed_name text;

CREATE TABLE IF NOT EXISTS public.order_drawing_links (
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
 supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
 token text NOT NULL UNIQUE CHECK (token ~ '^[0-9a-f]{32}$'),
 failed_checks int NOT NULL DEFAULT 0,
 opened_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (order_id, supplier_id)
);
ALTER TABLE public.order_drawing_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_drawing_links FROM PUBLIC, anon, authenticated;

-- 审核过 = 这一版工厂和店面都确认了
CREATE OR REPLACE FUNCTION public._drawing_reviewed(d order_drawings)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT d.drawing_url IS NOT NULL AND d.sup_confirmed_at IS NOT NULL AND d.staff_confirmed_at IS NOT NULL;
$$;
-- 签名只收图片数据，别的一律不要（会显示在后台页面上）
CREATE OR REPLACE FUNCTION public._drawing_sign_ok(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT coalesce(length(p) BETWEEN 200 AND 400000 AND p ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$', false);
$$;

-- 店员：拿这张图纸的客户签名链接；同一条一直可用，p_renew 换新的（旧的马上失效）
CREATE OR REPLACE FUNCTION public.drawing_sign_link(p_order uuid, p_supplier uuid, p_renew boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d order_drawings; o orders; v_phone text; l order_drawing_links;
BEGIN
 IF auth_user_level() < 1 OR NOT _order_visible(p_order) THEN RAISE EXCEPTION '没有这张订单的权限' USING ERRCODE = '42501'; END IF;
 SELECT * INTO o FROM orders WHERE id = p_order;
 IF o.status IN ('draft','pending_payment','cancelled','closed') THEN RAISE EXCEPTION '这张订单现在不能请客户签图纸'; END IF;
 SELECT * INTO d FROM order_drawings WHERE order_id = p_order AND supplier_id = p_supplier;
 IF NOT coalesce(_drawing_reviewed(d), false) THEN RAISE EXCEPTION '图纸还没审核好，要工厂和店面都确认后才能给客户签'; END IF;
 SELECT regexp_replace(coalesce(phone::text,''), '\D', '', 'g') INTO v_phone FROM customers WHERE id = o.customer_id;
 IF coalesce(length(v_phone), 0) < 8 THEN RAISE EXCEPTION '客户资料没有正确的手机号码，请先补上'; END IF;
 INSERT INTO order_drawing_links(order_id, supplier_id, token, created_by) VALUES (p_order, p_supplier, _factory_token(), auth.uid()) ON CONFLICT DO NOTHING;
 IF p_renew THEN UPDATE order_drawing_links SET token = _factory_token(), failed_checks = 0, opened_at = NULL WHERE order_id = p_order AND supplier_id = p_supplier; END IF;
 SELECT * INTO l FROM order_drawing_links WHERE order_id = p_order AND supplier_id = p_supplier;
 RETURN jsonb_build_object('token', l.token, 'phone', v_phone, 'opened_at', l.opened_at, 'locked', l.failed_checks >= 8);
END;$$;

-- 核对链接和手机尾号；连续错 8 次就锁。只给云端函数用
CREATE OR REPLACE FUNCTION public._drawing_sign_check(p_token text, p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l order_drawing_links; o orders; v_phone text;
BEGIN
 SELECT * INTO l FROM order_drawing_links WHERE token = p_token FOR UPDATE;
 IF l.token IS NULL THEN RETURN jsonb_build_object('status', 'invalid'); END IF;
 SELECT * INTO o FROM orders WHERE id = l.order_id;
 IF o.status IN ('draft','pending_payment','cancelled','closed') THEN RETURN jsonb_build_object('status', 'invalid'); END IF;
 IF l.failed_checks >= 8 THEN RETURN jsonb_build_object('status', 'locked'); END IF;
 SELECT regexp_replace(coalesce(phone::text,''), '\D', '', 'g') INTO v_phone FROM customers WHERE id = o.customer_id;
 IF coalesce(length(v_phone), 0) < 8 OR p_code IS DISTINCT FROM right(v_phone, 4) THEN
  UPDATE order_drawing_links SET failed_checks = failed_checks + 1 WHERE token = p_token RETURNING * INTO l;
  RETURN CASE WHEN l.failed_checks >= 8 THEN jsonb_build_object('status', 'locked') ELSE jsonb_build_object('status', 'wrong', 'remaining', 8 - l.failed_checks) END;
 END IF;
 UPDATE order_drawing_links SET failed_checks = 0, opened_at = coalesce(opened_at, now()) WHERE token = p_token;
 RETURN jsonb_build_object('status', 'ok', 'order_id', l.order_id, 'supplier_id', l.supplier_id);
END;$$;

-- 客户打开：只给审核过的那一版；正在改图时只说「更新中」。不给工厂名字、价钱和电话
CREATE OR REPLACE FUNCTION public.drawing_sign_open(p_token text, p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c jsonb := _drawing_sign_check(p_token, p_code); d order_drawings; v_no text;
BEGIN
 IF c->>'status' <> 'ok' THEN RETURN c; END IF;
 SELECT * INTO d FROM order_drawings WHERE order_id = (c->>'order_id')::uuid AND supplier_id = (c->>'supplier_id')::uuid;
 SELECT order_no INTO v_no FROM orders WHERE id = d.order_id;
 IF NOT coalesce(_drawing_reviewed(d), false) THEN RETURN jsonb_build_object('status', 'updating', 'order_no', v_no); END IF;
 RETURN jsonb_build_object('status', CASE WHEN d.cust_confirmed_at IS NULL THEN 'sign' ELSE 'signed' END, 'order_no', v_no, 'version', d.version,
  'files', CASE WHEN d.files->>0 = d.drawing_url THEN d.files ELSE jsonb_build_array(d.drawing_url) END,
  'signed_at', d.cust_confirmed_at, 'signer', d.cust_signed_name,
  'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'spec', i.model_spec, 'qty', i.quantity, 'unit', coalesce(i.unit, i.uom)) ORDER BY i.sort_order, i.id), '[]'::jsonb)
            FROM order_items i WHERE i.order_id = d.order_id AND i.supplier_id = d.supplier_id AND coalesce(i.unit_price, 0) >= 0));
END;$$;

-- 客户签名：签的一定是他看到的那一版
CREATE OR REPLACE FUNCTION public.drawing_sign_submit(p_token text, p_code text, p_version int, p_name text, p_sign text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c jsonb := _drawing_sign_check(p_token, p_code); d order_drawings; v_name text := left(btrim(coalesce(p_name, '')), 80);
BEGIN
 IF c->>'status' <> 'ok' THEN RETURN c; END IF;
 IF v_name = '' OR NOT _drawing_sign_ok(p_sign) THEN RETURN jsonb_build_object('status', 'incomplete'); END IF;
 SELECT * INTO d FROM order_drawings WHERE order_id = (c->>'order_id')::uuid AND supplier_id = (c->>'supplier_id')::uuid FOR UPDATE;
 IF NOT coalesce(_drawing_reviewed(d), false) OR d.version IS DISTINCT FROM p_version THEN RETURN jsonb_build_object('status', 'changed'); END IF;
 IF d.cust_confirmed_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'signed'); END IF;
 UPDATE order_drawings SET cust_confirmed_at = now(), cust_confirmed_by = 'customer', cust_signed_name = v_name, cust_sign_image = p_sign, updated_at = now() WHERE id = d.id;
 INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes)
  VALUES (d.order_id, (SELECT status FROM orders WHERE id = d.order_id), NULL, 'customer', v_name, '✍️ 客户已签名确认图纸 v' || d.version);
 PERFORM _push_send(ARRAY[(SELECT staff_id FROM orders WHERE id = d.order_id), (SELECT follower_id FROM orders WHERE id = d.order_id)], '客户已签名确认图纸', (SELECT order_no FROM orders WHERE id = d.order_id), '/portal/staff.html?order=' || d.order_id, 'drawing-' || d.order_id);
 RETURN jsonb_build_object('status', 'signed');
END;$$;

-- 查单页：同样只给审核过的图纸
CREATE OR REPLACE FUNCTION public.drawing_customer_list(p_order_id uuid, p_phone text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('supplier_id',d.supplier_id,'supplier_name',s.name,'drawing_url',d.drawing_url,
   'files',CASE WHEN d.files->>0=d.drawing_url THEN d.files ELSE jsonb_build_array(d.drawing_url) END,'version',d.version,
   'cust_confirmed_at',d.cust_confirmed_at,'cust_sign_image',d.cust_sign_image,'staff_confirmed_at',d.staff_confirmed_at,'sup_confirmed_at',d.sup_confirmed_at) ORDER BY s.name),'[]'::jsonb)
 FROM order_drawings d LEFT JOIN suppliers s ON s.id=d.supplier_id
 WHERE d.order_id=p_order_id AND (_drawing_reviewed(d) OR (d.drawing_url IS NOT NULL AND d.cust_confirmed_at IS NOT NULL))
  AND EXISTS(SELECT 1 FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=p_order_id AND c.phone=p_phone);
$$;
CREATE OR REPLACE FUNCTION public.drawing_customer_confirm(p_order_id uuid, p_phone text, p_supplier_id uuid, p_sign_image text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d order_drawings;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = p_order_id AND c.phone = p_phone) THEN
  RETURN jsonb_build_object('ok', false, 'message', 'order verify failed');
 END IF;
 SELECT * INTO d FROM order_drawings WHERE order_id = p_order_id AND supplier_id = p_supplier_id FOR UPDATE;
 IF NOT coalesce(_drawing_reviewed(d), false) THEN RETURN jsonb_build_object('ok', false, 'message', '图纸还在审核，请稍后再签 / Drawing is still being reviewed'); END IF;
 IF d.cust_confirmed_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'message', 'already confirmed this version'); END IF;
 IF NOT _drawing_sign_ok(p_sign_image) THEN RETURN jsonb_build_object('ok', false, 'message', 'signature required'); END IF;
 UPDATE order_drawings SET cust_confirmed_at = now(), cust_confirmed_by = 'customer', cust_signed_name = NULL, cust_sign_image = p_sign_image, updated_at = now() WHERE id = d.id;
 INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes)
  VALUES (p_order_id, (SELECT status FROM orders WHERE id = p_order_id), NULL, 'customer', 'customer', '✍️ 客户已签名确认图纸 v' || d.version);
 PERFORM _push_send(ARRAY[(SELECT staff_id FROM orders WHERE id = d.order_id), (SELECT follower_id FROM orders WHERE id = d.order_id)], '客户已签名确认图纸', (SELECT order_no FROM orders WHERE id = d.order_id), '/portal/staff.html?order=' || d.order_id, 'drawing-' || d.order_id);
 RETURN jsonb_build_object('ok', true);
END;$$;

-- 换了新图纸，旧签名（图和名字）一起拿掉，不会挂在新图上
CREATE OR REPLACE FUNCTION public._drawing_clear_sign()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.version IS DISTINCT FROM OLD.version THEN NEW.cust_confirmed_at := NULL; NEW.cust_confirmed_by := NULL; NEW.cust_sign_image := NULL; NEW.cust_signed_name := NULL; END IF;
 RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS drawing_clear_sign ON public.order_drawings;
CREATE TRIGGER drawing_clear_sign BEFORE UPDATE ON public.order_drawings FOR EACH ROW EXECUTE FUNCTION public._drawing_clear_sign();

REVOKE ALL ON FUNCTION public._drawing_reviewed(order_drawings), public._drawing_sign_ok(text), public._drawing_sign_check(text,text), public._drawing_clear_sign(),
 public.drawing_sign_open(text,text), public.drawing_sign_submit(text,text,int,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.drawing_sign_open(text,text), public.drawing_sign_submit(text,text,int,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.drawing_sign_link(uuid,uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.drawing_sign_link(uuid,uuid,boolean) TO authenticated;
COMMIT;
