-- 员工后台首页「今天要处理」+ 新订单提醒点开直接到那张单（2026-12-04）
-- staff_today()：一次拿齐今天要我处理的事（只数笔数，按我的角色和管的门店）：
--   店长及以上：待批请款、现金待核对、工地问题已处理待确认、延误 / 停工待确认、收款对账有问题、逾期订单
--   导购：自己的逾期订单、自己被退回的请款（近 14 天）
-- _push_on_order：新订单提醒的链接带上订单号（原来只到员工后台，点开看到的是上次那单）。
-- 依赖 notification_detail_text_migration.sql、renovation_expenses_migration.sql、site_issue_confirm_migration.sql、renovation_payment_reconcile_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._push_on_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 PERFORM _push_send(_push_managers(NEW.store_id), '🛒 新订单 ' || NEW.order_no || ' · ' || _push_money(NEW.amount, to_jsonb(NEW)->>'currency'),
  concat_ws(' · ', (SELECT name FROM customers WHERE id = NEW.customer_id), (SELECT name FROM stores WHERE id = NEW.store_id), nullif('开单：' || _push_who(NEW.staff_id), '开单：'), nullif(left(coalesce(NEW.description, ''), 60), '')),
  '/portal/staff.html?order=' || NEW.id, 'order-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.staff_today()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me profiles; mgr boolean; admin boolean;
BEGIN
 SELECT * INTO me FROM profiles WHERE id = auth.uid();
 IF me.id IS NULL OR me.active = false THEN RETURN '{}'::jsonb; END IF;
 mgr := me.role IN ('store_manager', 'regional_manager', 'general_manager', 'admin', 'superadmin');
 admin := me.role IN ('admin', 'superadmin');
 RETURN jsonb_build_object(
  'role', me.role,
  'approve', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_expenses e WHERE e.status = 'pending' AND public._expense_manager(e.store_id) AND (admin OR e.created_by <> auth.uid())) ELSE 0 END,
  'cash', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_payments r JOIN renovation_projects p ON p.id = r.project_id
    WHERE r.voided_at IS NULL AND r.verified_at IS NULL AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'issue_confirm', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_site_entries s JOIN renovation_projects p ON p.id = s.project_id
    WHERE s.kind = 'issue' AND s.status = 'resolved' AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'delay_confirm', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_site_entries s JOIN renovation_projects p ON p.id = s.project_id
    WHERE s.kind IN ('delay', 'pause') AND s.status = 'open' AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'recon_problem', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_payments r JOIN renovation_projects p ON p.id = r.project_id
    WHERE r.voided_at IS NULL AND r.reconcile_status = 'problem' AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'overdue', (SELECT count(*) FROM orders o WHERE o.deadline_at < now() AND o.status NOT IN ('completed', 'closed', 'cancelled', 'after_sales', 'draft')
    AND (CASE WHEN mgr THEN admin OR me.role = 'general_manager' OR o.store_id = me.store_id OR (me.role = 'regional_manager' AND EXISTS (SELECT 1 FROM stores st WHERE st.id = o.store_id AND st.region = me.region)) ELSE o.staff_id = auth.uid() END)),
  'my_rejected', (SELECT count(*) FROM renovation_expenses e WHERE e.created_by = auth.uid() AND e.status = 'rejected' AND e.created_at > now() - interval '14 days'));
END $$;
REVOKE ALL ON FUNCTION public.staff_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_today() TO authenticated;
COMMIT;
