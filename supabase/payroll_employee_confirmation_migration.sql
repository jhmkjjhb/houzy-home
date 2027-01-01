-- Employee confirmation gate for monthly payroll.
-- Apply after payroll_migration.sql and refund_approval_migration.sql.
BEGIN;

CREATE TABLE IF NOT EXISTS public.payroll_confirmations (
 run_id uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
 profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 confirmed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (run_id, profile_id)
);
ALTER TABLE public.payroll_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_confirmations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._payroll_confirmed(p_run uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run)
  AND (SELECT count(*) FROM payroll_confirmations WHERE run_id = p_run)
      = (SELECT count(*) FROM payroll_lines WHERE run_id = p_run);
$$;

-- Finance sees the count; employees can only retrieve their own statement.
CREATE OR REPLACE FUNCTION public.payroll_confirmation_status(p_run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer; c integer;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能看工资确认进度'; END IF;
 SELECT count(*) INTO n FROM payroll_lines WHERE run_id = p_run;
 SELECT count(*) INTO c FROM payroll_confirmations WHERE run_id = p_run;
 RETURN jsonb_build_object('people', n, 'confirmed', c, 'all_confirmed', n > 0 AND n = c);
END $$;

CREATE OR REPLACE FUNCTION public.my_payroll_confirmations() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(
   (to_jsonb(l) - 'profile_id' - 'store_id' || jsonb_build_object(
    'month', r.month, 'store_name', coalesce(s.name, ''),
    'ic_no', coalesce(ps.ic_no, ''), 'epf_no', coalesce(ps.epf_no, ''),
    'socso_no', coalesce(ps.socso_no, ''), 'tax_no', coalesce(ps.tax_no, ''),
    'bank_name', coalesce(ps.bank_name, ''), 'bank_account', coalesce(ps.bank_account, ''),
    'confirmed_at', pc.confirmed_at)) ORDER BY r.month DESC), '[]'::jsonb)
 FROM payroll_lines l
 JOIN payroll_runs r ON r.id = l.run_id AND r.status = 'draft' AND r.submitted_at IS NOT NULL
 LEFT JOIN payroll_confirmations pc ON pc.run_id = r.id AND pc.profile_id = auth.uid()
 LEFT JOIN stores s ON s.id = l.store_id
 LEFT JOIN payroll_staff ps ON ps.profile_id = l.profile_id
 WHERE auth.uid() IS NOT NULL AND l.profile_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.payroll_employee_confirm(p_run uuid, p_net numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE; v_net numeric; v_all boolean; inserted integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录'; END IF;
 SELECT * INTO r FROM payroll_runs WHERE id = p_run FOR UPDATE;
 IF r.id IS NULL OR r.status <> 'draft' OR r.submitted_at IS NULL THEN RAISE EXCEPTION '这张工资确认单已关闭，请联系财务'; END IF;
 IF NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run AND profile_id = auth.uid()) THEN RAISE EXCEPTION '这不是你的工资确认单'; END IF;
 SELECT net INTO v_net FROM payroll_lines WHERE run_id = p_run AND profile_id = auth.uid();
 IF p_net IS NULL OR p_net IS DISTINCT FROM v_net THEN RAISE EXCEPTION '工资单已更新，请刷新后重新核对'; END IF;
 INSERT INTO payroll_confirmations(run_id, profile_id, confirmed_at) VALUES (p_run, auth.uid(), now())
 ON CONFLICT (run_id, profile_id) DO NOTHING;
 GET DIAGNOSTICS inserted = ROW_COUNT;
 v_all := _payroll_confirmed(p_run);
 IF inserted = 1 AND v_all AND r.approved_at IS NULL THEN
  PERFORM _push_send(_push_owners(), '👥 ' || r.month || ' 工资员工已确认，待你批准',
   '全员已核对 · ' || (SELECT count(*) FROM payroll_lines WHERE run_id = p_run) || ' 人',
   '/portal/finance.html?tab=approve', 'payroll-' || p_run);
 END IF;
END $$;

-- Any material change invalidates employee confirmations and the existing owner approval.
CREATE OR REPLACE FUNCTION public._payroll_unapprove() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME = 'payroll_runs' THEN
  NEW.submitted_at := NULL; NEW.submitted_by := NULL; NEW.approved_at := NULL; NEW.approved_by := NULL;
  RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' AND to_jsonb(OLD) - 'updated_at' = to_jsonb(NEW) - 'updated_at' THEN RETURN NULL; END IF;
 DELETE FROM payroll_confirmations WHERE run_id = coalesce(NEW.run_id, OLD.run_id);
 UPDATE payroll_runs SET submitted_at = NULL, submitted_by = NULL, approved_at = NULL, approved_by = NULL
  WHERE id = coalesce(NEW.run_id, OLD.run_id) AND status = 'draft'
   AND (submitted_at IS NOT NULL OR approved_at IS NOT NULL);
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.payroll_submit(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE; v_net numeric; people integer;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务能提交工资表'; END IF;
 SELECT sum(net), count(*) INTO v_net, people FROM payroll_lines WHERE run_id = p_run;
 IF v_net IS NULL OR people = 0 THEN RAISE EXCEPTION '工资表是空的'; END IF;
 UPDATE payroll_runs SET submitted_at = now(), submitted_by = auth.uid(), approved_at = NULL, approved_by = NULL
  WHERE id = p_run AND status = 'draft' AND approved_at IS NULL RETURNING * INTO r;
 IF r.id IS NULL THEN RAISE EXCEPTION '这个月的工资已经批准或已发，请刷新'; END IF;
 DELETE FROM payroll_confirmations WHERE run_id = p_run;
 PERFORM _push_send(ARRAY(SELECT profile_id FROM payroll_lines WHERE run_id = p_run),
  '📄 ' || r.month || ' 工资确认单待核对', '请打开「我的资料」核对本月工资单并确认。',
  '/portal/me.html', 'payroll-confirm-' || p_run);
END $$;

CREATE OR REPLACE FUNCTION public.payroll_approve(p_run uuid, p_net numeric, p_ok boolean, p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE;
BEGIN
 IF NOT _is_owner() THEN RAISE EXCEPTION '工资要总经理或管理员批准'; END IF;
 SELECT * INTO r FROM payroll_runs WHERE id = p_run FOR UPDATE;
 IF r.id IS NULL OR r.status <> 'draft' OR r.submitted_at IS NULL OR r.approved_at IS NOT NULL THEN RAISE EXCEPTION '这张工资表已经处理过或改过了，请刷新'; END IF;
 IF NOT _payroll_confirmed(p_run) THEN RAISE EXCEPTION '员工还没有全部确认，暂时不能批准'; END IF;
 IF p_net IS DISTINCT FROM (SELECT sum(net) FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表刚刚改过，请刷新再批'; END IF;
 IF p_ok THEN UPDATE payroll_runs SET approved_at = now(), approved_by = auth.uid() WHERE id = p_run;
 ELSE
  IF btrim(coalesce(p_note,'')) = '' THEN RAISE EXCEPTION '请写退回原因'; END IF;
  DELETE FROM payroll_confirmations WHERE run_id = p_run;
  UPDATE payroll_runs SET submitted_at = NULL, submitted_by = NULL WHERE id = p_run;
 END IF;
 PERFORM _push_send(ARRAY[r.submitted_by], CASE WHEN p_ok THEN '👍 ' || r.month || ' 工资已批准，可以付款' ELSE '↩️ ' || r.month || ' 工资表被退回' END,
  left(btrim(coalesce(p_note,'')),200), '/portal/payroll.html', 'payroll-' || r.id);
END $$;

CREATE OR REPLACE FUNCTION public.payroll_set_paid(p_run uuid, p_paid boolean, p_paid_on date DEFAULT NULL::date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能发工资' USING ERRCODE = '42501'; END IF;
 IF p_paid AND NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表是空的'; END IF;
 IF p_paid AND EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run AND net < 0) THEN RAISE EXCEPTION '有人实发是负数，请先核对扣款'; END IF;
 IF p_paid AND NOT _payroll_confirmed(p_run) THEN RAISE EXCEPTION '员工还没有全部确认，不能付款'; END IF;
 IF p_paid AND NOT _is_owner() AND NOT EXISTS (SELECT 1 FROM payroll_runs WHERE id = p_run AND approved_at IS NOT NULL) THEN RAISE EXCEPTION '工资表还没批准，不能付款。请先提交，等总经理或管理员批准'; END IF;
 UPDATE payroll_runs SET approved_at = CASE WHEN p_paid THEN coalesce(approved_at, now()) END,
  approved_by = CASE WHEN p_paid THEN coalesce(approved_by, auth.uid()) END,
  submitted_at = CASE WHEN p_paid THEN submitted_at END,
  status = CASE WHEN p_paid THEN 'paid' ELSE 'draft' END,
  paid_on = CASE WHEN p_paid THEN coalesce(p_paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) END,
  paid_by = CASE WHEN p_paid THEN auth.uid() END WHERE id = p_run;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这个月的工资表'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.approval_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录'; END IF;
 RETURN jsonb_build_object('limit', (SELECT refund_owner_over FROM finance_rules WHERE id = 1), 'owner', _is_owner(),
  'refunds', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'project_id',r.project_id,'order_no',r.order_no,'customer_name',r.customer_name,'store',s.name,'currency',r.currency,'reason',r.reason,'due',r.due,
    'payee',r.payee,'returned_note',r.returned_note,'created_by',_push_who(r.created_by),'created_at',r.created_at,'order_amount',o.amount,'received',(SELECT sum(amount) FROM order_payments WHERE order_id = r.order_id),
    'why',CASE WHEN r.reason = 'reno' THEN r.note WHEN r.reason = 'cancelled' THEN (SELECT l.notes FROM order_logs l WHERE l.order_id = r.order_id AND l.status = 'cancelled' ORDER BY l.created_at DESC LIMIT 1) END) ORDER BY r.created_at)
   FROM order_finance_refunds r LEFT JOIN stores s ON s.id = r.store_id LEFT JOIN orders o ON o.id = r.order_id WHERE r.status = 'open' AND r.approved_at IS NULL AND _expense_manager(r.store_id)),'[]'),
  'late', coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'payee',e.payee,'amount',e.amount,'currency',e.currency,'paid_on',e.paid_on,'note',e.note,'where',_expense_where(e.project_id,e.work_order_id,e.order_id,e.store_id),'created_by',_push_who(e.created_by)) ORDER BY e.paid_on)
   FROM renovation_expenses e WHERE e.late_review = 'wait' AND e.status = 'paid' AND _expense_manager(e.store_id) AND (_is_owner() OR e.created_by <> auth.uid())),'[]'),
  'payroll', CASE WHEN _is_owner() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'month',r.month,'people',(SELECT count(*) FROM payroll_lines WHERE run_id = r.id),'net',(SELECT sum(net) FROM payroll_lines WHERE run_id = r.id),
    'submitted_by',_push_who(r.submitted_by),'submitted_at',r.submitted_at) ORDER BY r.month) FROM payroll_runs r WHERE r.status = 'draft' AND r.submitted_at IS NOT NULL AND r.approved_at IS NULL AND _payroll_confirmed(r.id)),'[]') ELSE '[]'::jsonb END);
END $$;

CREATE OR REPLACE FUNCTION public._approvals_waiting() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT ((SELECT count(*) FROM order_finance_refunds r WHERE r.status = 'open' AND r.approved_at IS NULL AND _expense_manager(r.store_id))
  + (SELECT count(*) FROM renovation_expenses e WHERE e.late_review = 'wait' AND e.status = 'paid' AND _expense_manager(e.store_id) AND (_is_owner() OR e.created_by <> auth.uid()))
  + CASE WHEN _is_owner() THEN (SELECT count(*) FROM payroll_runs r WHERE r.status = 'draft' AND r.submitted_at IS NOT NULL AND r.approved_at IS NULL AND _payroll_confirmed(r.id)) ELSE 0 END)::int;
$$;

REVOKE ALL ON FUNCTION public._payroll_confirmed(uuid), public.payroll_confirmation_status(uuid), public.my_payroll_confirmations(), public.payroll_employee_confirm(uuid,numeric), public._payroll_unapprove() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payroll_confirmation_status(uuid), public.my_payroll_confirmations(), public.payroll_employee_confirm(uuid,numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
