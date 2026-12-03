-- 提醒文字写清楚（2026-12-03）
-- 手机弹出来的通知本身就写全：哪个单 / 工地、谁、什么事、多少钱、什么时候前要处理，不点开也知道。
-- 只改「提醒的文字」，什么时候发、发给谁都不变。依赖 push_notifications_migration.sql、site_entry_push_migration.sql、
-- site_issue_confirm_migration.sql、notification_inbox_migration.sql。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._push_money(n numeric, cur text DEFAULT 'MYR') RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE WHEN coalesce(cur, 'MYR') = 'MYR' THEN 'RM ' ELSE cur || ' ' END || to_char(coalesce(n, 0), 'FM999,999,990.00');
$$;
CREATE OR REPLACE FUNCTION public._push_who(p uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce((SELECT name FROM profiles WHERE id = p), '');
$$;
REVOKE ALL ON FUNCTION public._push_who(uuid) FROM PUBLIC, anon, authenticated;

-- 新商品订单：单号 · 金额 / 客户 · 门店 · 开单人 · 内容
CREATE OR REPLACE FUNCTION public._push_on_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 PERFORM _push_send(_push_managers(NEW.store_id), '🛒 新订单 ' || NEW.order_no || ' · ' || _push_money(NEW.amount, to_jsonb(NEW)->>'currency'),
  concat_ws(' · ', (SELECT name FROM customers WHERE id = NEW.customer_id), (SELECT name FROM stores WHERE id = NEW.store_id), nullif('开单：' || _push_who(NEW.staff_id), '开单：'), nullif(left(coalesce(NEW.description, ''), 60), '')),
  '/portal/staff.html', 'order-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 新整装订单：合同号 · 金额 / 业主 · 地址 · 门店 · 建单人
CREATE OR REPLACE FUNCTION public._push_on_project() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 PERFORM _push_send(_push_managers(NEW.store_id), '🏠 新整装订单 ' || NEW.contract_no || CASE WHEN (to_jsonb(NEW)->>'current_total') IS NOT NULL THEN ' · ' || _push_money((to_jsonb(NEW)->>'current_total')::numeric) ELSE '' END,
  concat_ws(' · ', NEW.customer_name, NEW.address, (SELECT name FROM stores WHERE id = NEW.store_id), nullif('建单：' || _push_who(NEW.created_by), '建单：')),
  '/portal/renovation.html#' || NEW.id, 'reno-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 新收款 / 退款待对账：金额 / 合同 · 业主 · 方式 · 日期 · 参考号 · 记录人
CREATE OR REPLACE FUNCTION public._push_on_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 PERFORM _push_send(_push_finance(), CASE WHEN NEW.kind = 'refund' THEN '↩️ 新退款待对账 ' ELSE '💰 新收款待对账 ' END || _push_money(NEW.amount),
  concat_ws(' · ', p.contract_no, p.customer_name, CASE NEW.method WHEN 'bank_transfer' THEN '银行转账' WHEN 'ewallet' THEN '电子钱包' WHEN 'card' THEN '刷卡' WHEN 'cash' THEN '现金' ELSE NEW.method END,
   to_char(NEW.paid_on, 'MM/DD'), '参考号 ' || NEW.reference, nullif('记录：' || _push_who(NEW.created_by), '记录：')),
  '/portal/finance.html?tab=recon', 'pay-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 请款：新提交 → 批准的人；批准了 → 财务。写清谁请、付给谁、什么费用、哪个工地 / 门店、备注
CREATE OR REPLACE FUNCTION public._push_on_expense() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE amt text := _push_money(NEW.amount, NEW.currency);
 what text := concat_ws(' · ', nullif('请款：' || _push_who(NEW.created_by), '请款：'), '付给 ' || NEW.payee,
  CASE NEW.category WHEN 'material' THEN '材料' WHEN 'labour' THEN '人工' WHEN 'subcontract' THEN '分包' WHEN 'transport' THEN '运输' WHEN 'misc' THEN '杂费' WHEN 'commission' THEN '佣金' WHEN 'overhead' THEN '门店开销' ELSE NEW.category END,
  coalesce((SELECT contract_no FROM renovation_projects WHERE id = NEW.project_id), (SELECT name FROM stores WHERE id = NEW.store_id)), nullif(left(NEW.note, 60), ''));
BEGIN
 IF NEW.status = 'pending' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'pending') THEN
  PERFORM _push_send(_push_managers(NEW.store_id), '🧾 新请款待批准 ' || amt, what, '/portal/finance.html?tab=approve', 'exp-' || NEW.id);
 ELSIF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
  PERFORM _push_send(_push_finance(), '💸 请款已批准，待付款 ' || amt, concat_ws(' · ', what, nullif('批准：' || _push_who(NEW.approved_by), '批准：')), '/portal/finance.html?tab=pay', 'exp-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 工地：问题（谁处理、几号前）/ 延误（几天、原因）/ 停工（从几号到几号）/ 验收不合格（哪个节点、哪几项不合格）
CREATE OR REPLACE FUNCTION public._push_on_site_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects; who text; t text; extra text;
BEGIN
 IF NEW.kind = 'inspection' AND coalesce((NEW.data->>'pass')::boolean, true) THEN RETURN NEW; END IF;
 IF NEW.kind NOT IN ('issue', 'delay', 'pause', 'inspection') THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 SELECT name INTO who FROM renovation_site_supervisors WHERE id = NEW.supervisor_id;
 t := CASE NEW.kind WHEN 'issue' THEN '⚠ 工地问题 ' WHEN 'delay' THEN '⏳ 报延误 ' || coalesce(NEW.data->>'days', '') || ' 天 · 待确认 '
  WHEN 'pause' THEN '⏸ 报停工 · 待确认 ' ELSE '❌ 验收不合格 ' END || coalesce(p.contract_no, '');
 extra := CASE NEW.kind
  WHEN 'issue' THEN concat_ws(' · ', nullif('处理人 ' || coalesce(NEW.data->>'responsible', ''), '处理人 '), nullif(to_char((NEW.data->>'due_on')::date, 'MM/DD') || ' 前处理', ' 前处理'))
  WHEN 'delay' THEN '原因：' || CASE NEW.data->>'reason' WHEN 'factory' THEN '工厂' WHEN 'owner' THEN '业主' WHEN 'weather' THEN '天气' WHEN 'crew' THEN '施工方' ELSE '其他' END
  WHEN 'pause' THEN to_char((NEW.data->>'from')::date, 'MM/DD') || ' 至 ' || to_char((NEW.data->>'to')::date, 'MM/DD')
  ELSE concat_ws(' · ', NEW.data->>'milestone', nullif('不合格：' || coalesce((SELECT string_agg(c->>'item', '、') FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.data->'checks') = 'array' THEN NEW.data->'checks' ELSE '[]'::jsonb END) c WHERE (c->>'ok')::boolean IS NOT TRUE), ''), '不合格：')) END;
 PERFORM _push_send(_push_managers(p.store_id), t,
  concat_ws(' · ', nullif(p.address, ''), coalesce(who, '监理') || CASE WHEN NEW.note <> '' THEN '：' || left(NEW.note, 80) ELSE '' END, nullif(extra, '')),
  '/portal/renovation.html#' || p.id, 'site-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 问题已处理 → 店长（带监理的处理说明）；店长退回 → 监理（带原因）
CREATE OR REPLACE FUNCTION public._push_on_issue_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects; s renovation_site_supervisors;
BEGIN
 IF NEW.kind <> 'issue' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 SELECT * INTO s FROM renovation_site_supervisors WHERE id = NEW.supervisor_id;
 IF NEW.status = 'resolved' THEN
  PERFORM _push_send(_push_managers(p.store_id), '✅ 问题已处理，请确认 ' || coalesce(p.contract_no, ''),
   concat_ws(' · ', nullif(p.address, ''), '问题：' || left(NEW.note, 60), coalesce(s.name, '监理') || '：' || coalesce(nullif(left(NEW.resolution->>'note', 80), ''), '（看处理照片）'),
    nullif(jsonb_array_length(coalesce(NEW.resolution->'photos', '[]'::jsonb))::text || ' 张处理后照片', '0 张处理后照片')),
   '/portal/site-feed.html', 'issue-' || NEW.id);
 ELSIF NEW.status = 'open' AND OLD.status = 'resolved' AND s.profile_id IS NOT NULL THEN
  PERFORM _push_send(ARRAY[s.profile_id], '↩️ 店长说问题没解决 ' || coalesce(p.contract_no, ''),
   concat_ws(' · ', nullif(p.address, ''), '问题：' || left(NEW.note, 60), '原因：' || left(coalesce(NEW.review_note, ''), 80), nullif('退回：' || _push_who(NEW.reviewed_by), '退回：')),
   '/portal/renovation-site.html', 'issue-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
COMMIT;
