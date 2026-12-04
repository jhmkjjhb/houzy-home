-- 补提醒 + 不能自己批自己（2026-12-04）
-- 1. 请款被退回 / 已付款 → 请款人；财务退回已批准的请款 → 也告诉批准人
-- 2. 财务对账标了「有问题」→ 门店店长 + 记这笔收款的人
-- 3. 店员记了现金收款（要店长核对）→ 店长
-- 4. 监理改了施工计划 → 店长（店长自己改的不提醒）
-- 5. 请款不能自己批自己：要上级批；管理员例外
-- 依赖 notification_detail_text_migration.sql、renovation_expenses_migration.sql、renovation_payment_reconcile_migration.sql。可重复执行。
BEGIN;

CREATE OR REPLACE FUNCTION public.renovation_expense_act(p_id uuid,p_action text,p_data jsonb DEFAULT '{}'::jsonb)
RETURNS public.renovation_expenses LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE;v_reason text:=btrim(coalesce(p_data->>'reason',''));v_proof text:=nullif(btrim(coalesce(p_data->>'paid_proof','')),'');
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id=p_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这笔请款'; END IF;
 IF p_action='approve' THEN
  IF NOT public._expense_manager(e.store_id) THEN RAISE EXCEPTION '只有店长或上级能批准'; END IF;
  IF e.status<>'pending' THEN RAISE EXCEPTION '这笔请款已经处理过了'; END IF;
  -- 不能自己批自己：要由本店以外的上级（区域经理、总经理）批；只有管理员（最上级）例外
  IF e.created_by=auth.uid() AND NOT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN ('admin','superadmin')) THEN RAISE EXCEPTION '这是你自己提交的请款，要由区域经理或总经理批准'; END IF;
  UPDATE renovation_expenses SET status='approved',approved_by=auth.uid(),approved_at=now() WHERE id=e.id RETURNING * INTO e;
 ELSIF p_action='reject' THEN
  IF NOT (public._expense_manager(e.store_id) OR public._is_finance()) THEN RAISE EXCEPTION '只有店长、上级或财务能退回'; END IF;
  IF e.status NOT IN ('pending','approved') THEN RAISE EXCEPTION '已付款或已关闭的不能退回'; END IF;
  IF v_reason='' THEN RAISE EXCEPTION '请写退回原因'; END IF;
  UPDATE renovation_expenses SET status='rejected',closed_reason=left(v_reason,300) WHERE id=e.id RETURNING * INTO e;
 ELSIF p_action='pay' THEN
  IF NOT public._is_finance() THEN RAISE EXCEPTION '只有财务能标记付款'; END IF;
  IF e.status<>'approved' THEN RAISE EXCEPTION '要先批准才能付款'; END IF;
  IF v_proof IS NULL AND btrim(coalesce(p_data->>'paid_ref',''))='' THEN RAISE EXCEPTION '请上传转账截图或填写转账参考号'; END IF;
  IF v_proof IS NOT NULL AND (split_part(v_proof,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='renovation-expenses' AND name=v_proof)) THEN RAISE EXCEPTION '转账截图还没上传好'; END IF;
  UPDATE renovation_expenses SET status='paid',paid_by=auth.uid(),paid_at=now(),
   paid_on=coalesce(nullif(p_data->>'paid_on','')::date,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date),
   paid_ref=left(btrim(coalesce(p_data->>'paid_ref','')),120),paid_proof=v_proof WHERE id=e.id RETURNING * INTO e;
 ELSIF p_action='void' THEN
  IF NOT (e.created_by=auth.uid() OR public._expense_manager(e.store_id) OR public._is_finance()) THEN RAISE EXCEPTION '没有权限'; END IF;
  IF e.status NOT IN ('pending','approved') THEN RAISE EXCEPTION '已付款或已关闭的不能撤回'; END IF;
  UPDATE renovation_expenses SET status='void',closed_reason=left(coalesce(nullif(v_reason,''),'提交人撤回'),300) WHERE id=e.id RETURNING * INTO e;
 ELSE RAISE EXCEPTION '未知操作';
 END IF;
 RETURN e;
END $$;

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

CREATE OR REPLACE FUNCTION public._push_on_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 PERFORM _push_send(_push_finance(), CASE WHEN NEW.kind = 'refund' THEN '↩️ 新退款待对账 ' ELSE '💰 新收款待对账 ' END || _push_money(NEW.amount),
  concat_ws(' · ', p.contract_no, p.customer_name, CASE NEW.method WHEN 'bank_transfer' THEN '银行转账' WHEN 'ewallet' THEN '电子钱包' WHEN 'card' THEN '刷卡' WHEN 'cash' THEN '现金' ELSE NEW.method END,
   to_char(NEW.paid_on, 'MM/DD'), '参考号 ' || NEW.reference, nullif('记录：' || _push_who(NEW.created_by), '记录：')),
  '/portal/finance.html?tab=recon', 'pay-' || NEW.id);
 -- 现金（店员记的）要店长核对后才算数 → 提醒店长
 IF NEW.verified_at IS NULL THEN
  PERFORM _push_send(_push_managers(p.store_id), '💵 现金收款待你核对 ' || _push_money(NEW.amount),
   concat_ws(' · ', p.contract_no, p.customer_name, to_char(NEW.paid_on, 'MM/DD'), '收据 ' || NEW.reference, nullif('记录：' || _push_who(NEW.created_by), '记录：'), '核对后才算进已收款'),
   '/portal/renovation.html#' || p.id, 'pay-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;

-- 对账有问题 → 门店
CREATE OR REPLACE FUNCTION public._push_on_reconcile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects;
BEGIN
 IF NEW.reconcile_status IS DISTINCT FROM 'problem' OR (OLD.reconcile_status = 'problem' AND OLD.reconcile_note IS NOT DISTINCT FROM NEW.reconcile_note) THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 PERFORM _push_send(_push_managers(p.store_id) || ARRAY[NEW.created_by], '❗ 收款对账有问题 ' || coalesce(p.contract_no, '') || ' · ' || _push_money(NEW.amount),
  concat_ws(' · ', p.customer_name, to_char(NEW.paid_on, 'MM/DD'), '参考号 ' || NEW.reference, '财务说：' || left(coalesce(nullif(NEW.reconcile_note, ''), '（没写）'), 100), nullif('财务：' || _push_who(NEW.reconciled_by), '财务：')),
  '/portal/renovation.html#' || p.id, 'pay-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_reconcile ON public.renovation_payments;
CREATE TRIGGER push_on_reconcile AFTER UPDATE OF reconcile_status, reconcile_note ON public.renovation_payments FOR EACH ROW EXECUTE FUNCTION public._push_on_reconcile();

-- 施工计划被改 → 店长（改的人本身是店长 / 上级就不发）
CREATE OR REPLACE FUNCTION public._push_on_plan_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects; mg uuid[]; n int;
BEGIN
 IF NEW.action <> 'phase_plan_saved' THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 mg := _push_managers(p.store_id);
 IF NEW.actor = ANY(mg) THEN RETURN NEW; END IF;
 n := CASE WHEN jsonb_typeof(NEW.payload->'changes') = 'array' THEN jsonb_array_length(NEW.payload->'changes') ELSE 0 END;
 PERFORM _push_send(mg, '📅 施工计划改了 ' || coalesce(p.contract_no, ''),
  concat_ws(' · ', nullif(p.address, ''), coalesce(nullif(NEW.payload->>'by', ''), nullif(_push_who(NEW.actor), ''), '监理') || ' 改了 ' || n || ' 项',
   CASE WHEN jsonb_typeof(NEW.payload->'auto_delay') = 'array' AND jsonb_array_length(NEW.payload->'auto_delay') > 0 THEN '有工序因此延后' END),
  '/portal/renovation.html#' || p.id, 'reno-' || p.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_plan_change ON public.renovation_audit;
CREATE TRIGGER push_on_plan_change AFTER INSERT ON public.renovation_audit FOR EACH ROW EXECUTE FUNCTION public._push_on_plan_change();
COMMIT;
