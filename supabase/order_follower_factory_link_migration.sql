-- 跟单店员也能发工厂链接（2026-12-29，用户要求：单转给跟单了，要能发链接给厂家）
-- 只限转给自己跟的单：生成 / 改交货日和说明 / 换新链接 / 看链接和验证码。
-- 选工厂、审核图纸、审核成品、代工厂开工、不等客户直接生产，仍然只有店长及以上。
-- 依赖：order_factory_link_migration.sql、order_factory_privacy_migration.sql、order_follower_migration.sql。前两份若重跑，要再跑一次本文件。可重复运行。
BEGIN;
CREATE OR REPLACE FUNCTION public._factory_follower(p_order uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(auth_user_level(),0)>=1 AND _order_visible(p_order)
  AND EXISTS(SELECT 1 FROM orders o JOIN profiles p ON p.id=o.follower_id WHERE o.id=p_order AND p.id=auth.uid() AND p.active);
$$;
CREATE OR REPLACE FUNCTION public._factory_send_actor(p_order uuid) RETURNS profiles
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE;
BEGIN
 IF NOT _factory_follower(p_order) THEN RETURN _pay_plan_actor(p_order); END IF;
 SELECT * INTO me FROM profiles WHERE id=auth.uid();
 RETURN me;
END $$;
REVOKE ALL ON FUNCTION public._factory_follower(uuid),public._factory_send_actor(uuid) FROM PUBLIC,anon,authenticated;
-- 只换权限这一句，其余照线上版本
DO $do$
DECLARE r record; d text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.factory_link_save(uuid,uuid,jsonb)','me:=_pay_plan_actor(p_order);','me:=_factory_send_actor(p_order);'),
  ('public.factory_link_manage(uuid,text,text)','me:=_pay_plan_actor(l.order_id);','IF p_action=''renew'' THEN me:=_factory_send_actor(l.order_id); ELSE me:=_pay_plan_actor(l.order_id); END IF;'),
  ('public.factory_link_list(uuid)','CASE WHEN auth_user_level()>=2 THEN','CASE WHEN auth_user_level()>=2 OR _factory_follower(p_order) THEN')) v(fn,a,b)
 LOOP
  d:=pg_get_functiondef(r.fn::regprocedure);
  CONTINUE WHEN position(r.b IN d)>0;
  IF position(r.a IN d)=0 THEN RAISE EXCEPTION '% 和预期不同，先停下核对',r.fn; END IF;
  EXECUTE replace(d,r.a,r.b);
 END LOOP;
END $do$;
COMMIT;
SELECT proname AS 功能, prosrc ~ '_factory_(send_actor|follower)' AS 跟单员可用 FROM pg_proc WHERE proname IN ('factory_link_save','factory_link_manage','factory_link_list') ORDER BY 1;
NOTIFY pgrst, 'reload schema';
