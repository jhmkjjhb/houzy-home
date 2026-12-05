-- 付款回单（2026-12-05）
-- 1. 财务点「已付」必须上传回单（银行转账截图或 PDF），只填参考号不行了
-- 2. 请款人能打开财务上传的回单（原来只有财务和店长能看），用它告诉收款方钱已经转了
-- 3. 已付款提醒里写明回单已上传
-- 依赖 finance_notify_gaps_migration.sql、expense_approved_notify_migration.sql。可重复执行。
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
  -- 回单必传：请款人要拿它告诉收款方钱已经转了
  IF v_proof IS NULL THEN RAISE EXCEPTION '请上传付款回单（银行转账截图或 PDF）'; END IF;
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

-- 回单：请款人自己也能看（文件是财务上传的，原规则只认上传人、财务、店长）
CREATE OR REPLACE FUNCTION public._expense_doc_readable(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT split_part(p_name,'/',1)=auth.uid()::text OR public._is_finance()
  OR EXISTS(SELECT 1 FROM renovation_expenses e WHERE (e.docs ? p_name OR e.paid_proof=p_name) AND public._expense_manager(e.store_id))
  OR EXISTS(SELECT 1 FROM renovation_expenses e WHERE e.paid_proof=p_name AND e.created_by=auth.uid() AND e.status='paid');
$$;
REVOKE ALL ON FUNCTION public._expense_doc_readable(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._expense_doc_readable(text) TO authenticated;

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
   concat_ws(' · ', '付给 ' || NEW.payee, nullif(to_char(NEW.paid_on, 'MM/DD') || ' 付款', ' 付款'), nullif('参考号 ' || coalesce(NEW.paid_ref, ''), '参考号 '), nullif('财务：' || _push_who(NEW.paid_by), '财务：'), '回单已上传，可转给收款方'),
   '/portal/finance.html?tab=mine', 'exp-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
COMMIT;
