-- 工厂通知也发给跟单店员（2026-12-23，用户要求：转跟单就连通知一起转）
-- 覆盖：签名接单、不接单、图纸待审核、成品待审核、已发货、链接被锁。店长和管理层照旧收到。
-- 依赖：order_factory_link_migration.sql、order_follower_migration.sql。前者若重跑，要再跑一次本文件。可重复运行。
CREATE OR REPLACE FUNCTION public._factory_log(l order_factory_links,p_text text,p_push text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o orders%ROWTYPE; s text;
BEGIN
 SELECT * INTO o FROM orders WHERE id=l.order_id; SELECT name INTO s FROM suppliers WHERE id=l.supplier_id;
 INSERT INTO order_logs(order_id,status,operator_id,operator_role,operator_name,notes) VALUES(o.id,o.status,NULL,'supplier',coalesce(s,'厂家'),p_text);
 IF p_push IS NOT NULL THEN
  BEGIN PERFORM _push_send(_push_managers(o.store_id)||(SELECT id FROM profiles WHERE id=o.follower_id AND active),p_push||' '||o.order_no,coalesce(s,'厂家')||' · '||p_text,'/portal/staff.html','fac-'||l.id);
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END IF;
END $$;
SELECT proname, prosrc LIKE '%follower_id%' AS 已通知跟单店员 FROM pg_proc WHERE oid=to_regprocedure('public._factory_log(order_factory_links,text,text)');
