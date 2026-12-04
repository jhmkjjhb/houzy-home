-- 请款被店长批准 → 也告诉请款人（2026-12-04）
-- 原来批准后只提醒财务去付款；现在请款人也知道「已批准，等财务付款」。依赖 finance_notify_gaps_migration.sql。可重复执行。
BEGIN;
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
  -- 店长批准了 → 也告诉请款人（自动批准的小额请款不发，请款人自己就是提交的人）
  IF TG_OP = 'UPDATE' THEN
   PERFORM _push_send(ARRAY[NEW.created_by], '👍 请款已批准，等财务付款 ' || amt,
    concat_ws(' · ', '付给 ' || NEW.payee, nullif('批准：' || _push_who(NEW.approved_by), '批准：'), '财务已收到付款提醒'),
    '/portal/finance.html?tab=mine', 'exp-' || NEW.id);
  END IF;
 -- 被退回 → 请款人；已经批过的被财务退回 → 也告诉批准的人
 ELSIF TG_OP = 'UPDATE' AND NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' THEN
  PERFORM _push_send(ARRAY[NEW.created_by] || CASE WHEN OLD.status = 'approved' THEN ARRAY[NEW.approved_by] ELSE '{}'::uuid[] END,
   '↩️ 请款被退回 ' || amt, concat_ws(' · ', what, '原因：' || left(coalesce(NEW.closed_reason, ''), 80), nullif('退回：' || _push_who(auth.uid()), '退回：'),
    CASE WHEN OLD.status = 'approved' THEN '（已批准后被财务退回）' END),
   '/portal/finance.html?tab=mine', 'exp-' || NEW.id);
 -- 已付款 → 请款人
 ELSIF TG_OP = 'UPDATE' AND NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
  PERFORM _push_send(ARRAY[NEW.created_by], '✅ 请款已付款 ' || amt,
   concat_ws(' · ', '付给 ' || NEW.payee, nullif(to_char(NEW.paid_on, 'MM/DD') || ' 付款', ' 付款'), nullif('参考号 ' || coalesce(NEW.paid_ref, ''), '参考号 '), nullif('财务：' || _push_who(NEW.paid_by), '财务：')),
   '/portal/finance.html?tab=mine', 'exp-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
COMMIT;
