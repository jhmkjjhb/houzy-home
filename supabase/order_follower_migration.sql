-- 订单转给别人跟（2026-12-23，用户确认：业绩和提成仍算原开单人，只转跟单；店员也能转自己的单）
-- 订单加「跟单店员」follower_id：对方看得到、能跟进。staff_id 不动，所以业绩、提成不变。
-- 店员：只能转自己开的单，给同店同事。店长：本店的单。总经理 / 管理员：全部，可跨店。跟单的人可以交回，不能再转给第三个人。
-- 依赖：order_visibility_migration.sql、notifications（_push_send）。可重复运行。
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS follower_id uuid;
COMMENT ON COLUMN public.orders.follower_id IS '跟单店员；不影响业绩提成。只能用 order_set_follower 改。不加外键，避免 profiles 关联查询出现歧义';
CREATE INDEX IF NOT EXISTS orders_follower_idx ON public.orders(follower_id) WHERE follower_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public._guard_order_follower() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF current_setting('houzy.follower_rpc',true) IS DISTINCT FROM 'on' AND
    ((TG_OP='INSERT' AND NEW.follower_id IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.follower_id IS DISTINCT FROM OLD.follower_id)) THEN
  RAISE EXCEPTION '跟单店员只能用「转给别人跟」修改';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_order_follower ON public.orders;
CREATE TRIGGER trg_guard_order_follower BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public._guard_order_follower();

CREATE OR REPLACE FUNCTION public._order_row_visible(p_order uuid, p_store uuid, p_staff uuid, p_supplier uuid, p_status text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM profiles p LEFT JOIN stores s ON s.id=p_store
  WHERE p.id=auth.uid() AND p.active=true AND (
   p.role IN ('general_manager','admin','superadmin')
   OR (p.role='regional_manager' AND p.region=s.region)
   OR (p.role='store_manager' AND p.store_id=p_store)
   OR ((p.role='staff' OR 'staff'=ANY(p.extra_roles)) AND p_staff=p.id)
   OR ((p.role IN ('staff','store_manager') OR 'staff'=ANY(p.extra_roles)) AND EXISTS(SELECT 1 FROM orders f WHERE f.id=p_order AND f.follower_id=p.id))
   OR (p.role='logistics' AND p_status IN ('shipped','in_transit','arrived'))
   OR (p.role='supplier' AND p_status<>'draft' AND NOT EXISTS(SELECT 1 FROM orders od WHERE od.id=p_order AND od.draft_pending)
    AND EXISTS(SELECT 1 FROM suppliers sup WHERE sup.user_id=p.id AND (
      sup.id=p_supplier OR EXISTS(SELECT 1 FROM order_items oi WHERE oi.order_id=p_order AND oi.supplier_id=sup.id))))
  ));
$$;

CREATE OR REPLACE FUNCTION public._payment_hold_access(p_order_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM orders o JOIN profiles p ON p.id=auth.uid()
 LEFT JOIN stores s ON s.id=o.store_id
 WHERE o.id=p_order_id AND p.active=true AND (
 p.role IN ('general_manager','admin','superadmin') OR
 (p.role IN ('staff','store_manager') AND p.store_id=o.store_id) OR
 ((p.role IN ('staff','store_manager') OR 'staff'=ANY(p.extra_roles)) AND o.follower_id=p.id) OR
 (p.role='regional_manager' AND p.region=s.region)));
$$;

-- 能不能转：总经理以上全部；区域、店长管得到的；开单人自己的。已结束的单不能转
CREATE OR REPLACE FUNCTION public._order_follow_can(p_order uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM orders o JOIN profiles me ON me.id=auth.uid() AND me.active LEFT JOIN stores s ON s.id=o.store_id
  WHERE o.id=p_order AND o.status NOT IN ('completed','closed','cancelled') AND (
   me.role IN ('general_manager','admin','superadmin')
   OR (me.role='regional_manager' AND me.region=s.region)
   OR (me.role='store_manager' AND me.store_id=o.store_id)
   OR ((me.role='staff' OR 'staff'=ANY(me.extra_roles)) AND o.staff_id=me.id)));
$$;
-- 可以转给谁：在职的店员 / 店长 / 兼任店员；总经理以上可跨店，其他人只能选本店
CREATE OR REPLACE FUNCTION public._order_follow_people(p_order uuid) RETURNS TABLE(id uuid,name text,store text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT p.id,p.name,s.name FROM orders o JOIN profiles me ON me.id=auth.uid() AND me.active
  JOIN profiles p ON p.active AND (p.role IN ('staff','store_manager') OR 'staff'=ANY(p.extra_roles)) AND p.id IS DISTINCT FROM o.staff_id
  LEFT JOIN stores s ON s.id=p.store_id
 WHERE o.id=p_order AND (me.role IN ('general_manager','admin','superadmin') OR p.store_id=o.store_id);
$$;

CREATE OR REPLACE FUNCTION public.order_follow_info(p_order uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN _order_visible(p_order) AND auth_user_level()>=1 THEN jsonb_build_object(
  'follower_id',o.follower_id,'follower_name',(SELECT name FROM profiles WHERE id=o.follower_id),
  'can_set',_order_follow_can(p_order),'can_return',o.follower_id=auth.uid() AND o.status NOT IN ('completed','closed','cancelled'),
  'people',CASE WHEN _order_follow_can(p_order) THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'store',x.store) ORDER BY x.store,x.name),'[]') FROM _order_follow_people(p_order) x) ELSE '[]'::jsonb END) END
 FROM orders o WHERE o.id=p_order;
$$;

CREATE OR REPLACE FUNCTION public.order_set_follower(p_order uuid,p_to uuid,p_note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders;me profiles;v_to text;v_old text;v_note text:=nullif(left(btrim(coalesce(p_note,'')),300),'');
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active;
 SELECT * INTO o FROM orders WHERE id=p_order FOR UPDATE;
 IF me.id IS NULL OR o.id IS NULL THEN RAISE EXCEPTION '找不到这张订单或没有权限'; END IF;
 IF NOT (_order_follow_can(p_order) OR (p_to IS NULL AND o.follower_id=me.id AND o.status NOT IN ('completed','closed','cancelled'))) THEN
  RAISE EXCEPTION '你不能转这张订单，请找开单人或店长'; END IF;
 IF p_to IS NOT DISTINCT FROM o.follower_id THEN RETURN order_follow_info(p_order); END IF;
 IF p_to IS NOT NULL THEN
  SELECT name INTO v_to FROM _order_follow_people(p_order) x WHERE x.id=p_to;
  IF NOT FOUND THEN RAISE EXCEPTION '不能转给这位同事：可能已离职、不同店，或就是开单人'; END IF;
 END IF;
 SELECT name INTO v_old FROM profiles WHERE id=o.follower_id;
 PERFORM set_config('houzy.follower_rpc','on',true);
 UPDATE orders SET follower_id=p_to WHERE id=p_order;
 PERFORM set_config('houzy.follower_rpc','off',true);
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(p_order,o.status,me.id,me.role,me.name,
  CASE WHEN p_to IS NULL THEN '跟单交回开单人'||coalesce('（原跟单：'||v_old||'）','') ELSE '跟单转给 '||v_to||'，业绩提成不变' END||coalesce('。交代：'||v_note,''));
 PERFORM _push_send(ARRAY[p_to],'📋 有一张订单转给你跟：'||o.order_no,concat_ws(' · ',(SELECT name FROM customers WHERE id=o.customer_id),me.name||' 转来',v_note),'/portal/staff.html?order='||o.id,'follow-'||o.id);
 IF o.follower_id IS NOT NULL THEN
  PERFORM _push_send(ARRAY[o.follower_id],'订单 '||o.order_no||' 不用你跟了',CASE WHEN p_to IS NULL THEN '已交回开单人' ELSE '已改由 '||v_to||' 跟' END,'/portal/staff.html','follow-'||o.id); END IF;
 IF p_to IS NULL AND o.follower_id=me.id THEN
  PERFORM _push_send(ARRAY[o.staff_id],'订单 '||o.order_no||' 交回给你跟',concat_ws(' · ',me.name||' 交回',v_note),'/portal/staff.html?order='||o.id,'follow-'||o.id); END IF;
 RETURN jsonb_build_object('ok',true,'follower_id',p_to,'follower_name',v_to);
END $$;
-- 店员首页「逾期」数字也算上转给我跟的单（只替换这一个条件，其余照线上版本）
DO $do$ DECLARE d text;BEGIN
 IF to_regprocedure('public.staff_today()') IS NULL THEN RETURN; END IF;
 d:=pg_get_functiondef('public.staff_today()'::regprocedure);
 IF position('o.follower_id' IN d)=0 THEN
  IF position('ELSE o.staff_id = auth.uid() END' IN d)=0 THEN RAISE EXCEPTION 'staff_today 和预期不同，先停下核对'; END IF;
  EXECUTE replace(d,'ELSE o.staff_id = auth.uid() END','ELSE (o.staff_id = auth.uid() OR o.follower_id = auth.uid()) END');
 END IF;
END $do$;
REVOKE ALL ON FUNCTION public._guard_order_follower(),public._order_follow_can(uuid),public._order_follow_people(uuid),public.order_follow_info(uuid),public.order_set_follower(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_follow_info(uuid),public.order_set_follower(uuid,uuid,text) TO authenticated;
COMMIT;
SELECT count(*) FILTER (WHERE follower_id IS NOT NULL) AS 已转跟单, count(*) AS 全部订单 FROM public.orders;
