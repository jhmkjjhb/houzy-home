-- 请款：加「国内公司开销（合屋整装）」（2026-12-01）
-- 国内公司放成一个「隐藏门店」：stores.is_entity=true、active=false。
--  · 下单、注册、选门店的地方都看不到它（那些地方只列 active 门店；员工后台另外过滤 is_entity）。
--  · 请款「不属于任何订单」里能选到它；只有总经理 / 管理员（和财务）能记、能批，财务付款。
--  · 币种固定人民币 CNY；门店月账、看板里单独一行，不混进马来西亚门店。
-- 可重复执行。
BEGIN;

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS is_entity boolean NOT NULL DEFAULT false;
INSERT INTO public.stores(name, code, address, region, active, is_entity)
VALUES ('合屋整装（国内公司）', 'CN-HQ', '中国', NULL, false, true)
ON CONFLICT (code) DO UPDATE SET is_entity = true, active = false;

-- 请款可选的「门店」里加上国内公司（原函数只改这一处条件）
CREATE OR REPLACE FUNCTION public.renovation_expense_targets()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object(
  'role',(SELECT role FROM profiles WHERE id=auth.uid()),
  'finance',public._is_finance(),
  -- 我负责的工地 + 最近 10 张我请过款的单
  'projects',coalesce((SELECT jsonb_agg(t ORDER BY ord) FROM (
    SELECT public._expense_target_json('project',s.project_id) t,0 ord FROM renovation_site_supervisors s
     WHERE s.profile_id=auth.uid() AND s.active AND s.kind='internal' AND public._expense_project_ok(s.project_id)
    UNION ALL
    SELECT public._expense_target_json(k,id),1 FROM (
     SELECT CASE WHEN project_id IS NOT NULL THEN 'project' ELSE 'order' END k,coalesce(project_id,order_id) id,max(created_at) last
     FROM renovation_expenses WHERE created_by=auth.uid() AND coalesce(project_id,order_id) IS NOT NULL GROUP BY 1,2 ORDER BY 3 DESC LIMIT 10) r
     WHERE (k='project' AND public._expense_project_ok(id) AND NOT EXISTS(SELECT 1 FROM renovation_site_supervisors s WHERE s.project_id=r.id AND s.profile_id=auth.uid() AND s.active AND s.kind='internal'))
      OR (k='order' AND public._expense_order_ok(id))) q),'[]'::jsonb),
  'stores',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name) FROM stores s WHERE (s.active OR s.is_entity) AND (public._is_finance() OR public._expense_manager(s.id))),'[]'::jsonb),
  'all_stores',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name) FROM stores s),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.renovation_expense_targets() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_expense_targets() TO authenticated;

-- 国内公司的请款一律记人民币
CREATE OR REPLACE FUNCTION public._expense_entity_currency() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM stores WHERE id = NEW.store_id AND is_entity) THEN NEW.currency := 'CNY'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_entity_currency ON public.renovation_expenses;
CREATE TRIGGER expense_entity_currency BEFORE INSERT ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_entity_currency();

COMMIT;
