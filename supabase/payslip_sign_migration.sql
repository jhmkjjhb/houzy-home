-- 工资条：店长或以上批准 → 员工自己签收 → 财务付款（2027-01-02，用户要求）
-- 1. 以前整个月一张表一起批、只有总经理 / 管理员能批；现在一人一张分开走，谁先签好谁先付，一个人没签不会卡住全公司
-- 2. 谁能批：店长批本店的店员、监理、仓库；区域经理批本区的（含店长）；总经理 / 管理员都能批。
--    店长看不到别店的、也看不到上级和财务的工资；自己的工资条一定要别人批；提交的人不能自己批（总经理 / 管理员除外）
-- 3. 员工签的是当时看到的数字：批准或签了之后数字一改，批准和签名都作废，要从头走；旧签名留底，不删
-- 4. 员工觉得不对：写原因退给财务，财务改数字（重新批、重新签）或写明解释再请他签
-- 5. 没批准、没签的，数据库不让标记已付；已付的那一行锁住，改错要先「改错重发」
-- 6. 已经标记「已发」的旧月份一行都不动，员工照旧看得到
-- 7. 「真正能动用的钱」改成按每个人算已批、已付，不然分开付会算错
-- 只记录付款，不会真的转钱。依赖 payroll_migration.sql、refund_approval_migration.sql。可重复执行。
-- 以后重跑了 payroll / refund_approval / finance_usable_cash / store_cost_pct / staff_today 那几份，这一份也要再跑。
BEGIN;

ALTER TABLE public.payroll_lines
 ADD COLUMN IF NOT EXISTS submitted_at timestamptz, ADD COLUMN IF NOT EXISTS submitted_by uuid,
 ADD COLUMN IF NOT EXISTS approved_at timestamptz, ADD COLUMN IF NOT EXISTS approved_by uuid,
 ADD COLUMN IF NOT EXISTS return_note text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS disputed_at timestamptz, ADD COLUMN IF NOT EXISTS dispute_note text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS dispute_reply text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS signed_at timestamptz, ADD COLUMN IF NOT EXISTS signature_id uuid,
 ADD COLUMN IF NOT EXISTS paid_on date, ADD COLUMN IF NOT EXISTS paid_at timestamptz, ADD COLUMN IF NOT EXISTS paid_by uuid;

-- 签名留底：签的时候看到的数字 + 手写签名。数字改了就标作废，不删
CREATE TABLE IF NOT EXISTS public.payroll_signatures (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 line_id uuid REFERENCES public.payroll_lines(id) ON DELETE SET NULL,
 profile_id uuid NOT NULL REFERENCES public.profiles(id), month text NOT NULL,
 fp text NOT NULL, snapshot jsonb NOT NULL,
 signature text NOT NULL CHECK (signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+=*$' AND length(signature) BETWEEN 200 AND 300000),
 signed_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz, void_reason text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS payroll_signatures_line ON public.payroll_signatures(line_id);
-- 每一步谁做的、什么时候
CREATE TABLE IF NOT EXISTS public.payroll_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 run_id uuid, line_id uuid, profile_id uuid, month text NOT NULL DEFAULT '', staff_name text NOT NULL DEFAULT '', net numeric(12,2),
 actor uuid, actor_name text NOT NULL DEFAULT '', action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payroll_events_line ON public.payroll_events(line_id, id);
ALTER TABLE public.payroll_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_signatures, public.payroll_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payroll_signatures, public.payroll_events TO authenticated;
DROP POLICY IF EXISTS payroll_signatures_read ON public.payroll_signatures;
CREATE POLICY payroll_signatures_read ON public.payroll_signatures FOR SELECT TO authenticated USING (public._is_finance());
DROP POLICY IF EXISTS payroll_events_read ON public.payroll_events;
CREATE POLICY payroll_events_read ON public.payroll_events FOR SELECT TO authenticated USING (public._is_finance());

-- 财务只能直接改数字；批准、签名、付款这几栏只能走下面的函数，塞不进去
REVOKE INSERT, UPDATE ON public.payroll_lines FROM authenticated;
GRANT INSERT (id, run_id, profile_id, staff_name, store_id, category, base, allowance, commission, ot, bonus, other_add, deduction, deduction_note, epf_ee, epf_er, socso_ee, socso_er, eis_ee, eis_er, pcb, note),
 UPDATE (id, run_id, profile_id, staff_name, store_id, category, base, allowance, commission, ot, bonus, other_add, deduction, deduction_note, epf_ee, epf_er, socso_ee, socso_er, eis_ee, eis_er, pcb, note) ON public.payroll_lines TO authenticated;
REVOKE INSERT, UPDATE ON public.payroll_runs FROM authenticated;
GRANT INSERT (month) ON public.payroll_runs TO authenticated;
-- 已付的那一行锁住（整月已发的本来就锁）
DROP POLICY IF EXISTS payroll_lines_update ON public.payroll_lines;
CREATE POLICY payroll_lines_update ON public.payroll_lines FOR UPDATE TO authenticated
 USING (public._is_finance() AND paid_on IS NULL AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'))
 WITH CHECK (public._is_finance() AND paid_on IS NULL AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'));
DROP POLICY IF EXISTS payroll_lines_delete ON public.payroll_lines;
CREATE POLICY payroll_lines_delete ON public.payroll_lines FOR DELETE TO authenticated
 USING (public._is_finance() AND paid_on IS NULL AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'draft'));

-- 工资条的「指纹」：任何一个会影响工资的数字变了，指纹就变
CREATE OR REPLACE FUNCTION public._payroll_fp(l public.payroll_lines) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
 SELECT md5(jsonb_build_array(l.id, l.run_id, l.profile_id, l.staff_name, l.store_id, l.category, l.base, l.allowance, l.commission, l.ot, l.bonus, l.other_add,
  l.deduction, l.deduction_note, l.epf_ee, l.epf_er, l.socso_ee, l.socso_er, l.eis_ee, l.eis_er, l.pcb)::text);
$$;
CREATE OR REPLACE FUNCTION public._payroll_log(l public.payroll_lines, p_action text, p_note text DEFAULT '') RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 INSERT INTO payroll_events(run_id, line_id, profile_id, month, staff_name, net, actor, actor_name, action, note)
 VALUES (l.run_id, l.id, l.profile_id, coalesce((SELECT month FROM payroll_runs WHERE id = l.run_id), ''), l.staff_name,
  l.base + l.allowance + l.commission + l.ot + l.bonus + l.other_add - l.deduction - l.epf_ee - l.socso_ee - l.eis_ee - l.pcb, auth.uid(), _push_who(auth.uid()), p_action, left(btrim(coalesce(p_note, '')), 300));
$$;

-- 谁能批这张工资条（按人查，所以也用来找该通知谁）
CREATE OR REPLACE FUNCTION public._payroll_approver(p_user uuid, l public.payroll_lines) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT p_user IS NOT NULL AND p_user <> l.profile_id AND EXISTS (SELECT 1 FROM profiles m JOIN profiles e ON e.id = l.profile_id LEFT JOIN stores s ON s.id = l.store_id
  WHERE m.id = p_user AND m.active AND (m.role IN ('general_manager','admin','superadmin')
   OR (p_user IS DISTINCT FROM l.submitted_by AND (
    (m.role = 'regional_manager' AND btrim(coalesce(m.region, '')) <> '' AND m.region = s.region AND e.role IN ('staff','supervisor','warehouse','store_manager'))
    OR (m.role = 'store_manager' AND m.store_id = l.store_id AND e.role IN ('staff','supervisor','warehouse'))))));
$$;

-- 数字一改：批准、签名作废，要重新提交；已付的不能改
CREATE OR REPLACE FUNCTION public._payroll_line_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE why text;
BEGIN
 IF TG_OP = 'UPDATE' AND _payroll_fp(OLD) = _payroll_fp(NEW) THEN RETURN NEW; END IF;
 IF OLD.paid_on IS NOT NULL THEN RAISE EXCEPTION '% 的工资已经付了，请先点「改错重发」', OLD.staff_name; END IF;
 why := CASE WHEN TG_OP = 'DELETE' THEN '移出工资表' ELSE '数字改了' END;
 UPDATE payroll_signatures SET voided_at = now(), void_reason = why WHERE line_id = OLD.id AND voided_at IS NULL;
 IF TG_OP = 'DELETE' THEN PERFORM _payroll_log(OLD, 'removed'); RETURN OLD; END IF;
 IF OLD.submitted_at IS NOT NULL OR OLD.disputed_at IS NOT NULL THEN
  PERFORM _payroll_log(NEW, 'changed', CASE WHEN OLD.signed_at IS NOT NULL THEN '批准和签名作废，要重新批、重新签' WHEN OLD.approved_at IS NOT NULL THEN '批准作废，要重新批' ELSE '要重新提交' END);
 END IF;
 NEW.submitted_at := NULL; NEW.submitted_by := NULL; NEW.approved_at := NULL; NEW.approved_by := NULL; NEW.return_note := '';
 NEW.disputed_at := NULL; NEW.dispute_note := ''; NEW.dispute_reply := ''; NEW.signed_at := NULL; NEW.signature_id := NULL;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payroll_line_unapprove ON public.payroll_lines;
DROP TRIGGER IF EXISTS payroll_line_guard ON public.payroll_lines;
CREATE TRIGGER payroll_line_guard BEFORE UPDATE OR DELETE ON public.payroll_lines FOR EACH ROW EXECUTE FUNCTION public._payroll_line_guard();

-- 还没发的月份：之前老板整张批过的，批准搬到每个人身上（老板自己那张除外）；已发的月份不碰
UPDATE public.payroll_lines l SET submitted_at = coalesce(r.submitted_at, r.approved_at), submitted_by = r.submitted_by,
  approved_at = CASE WHEN l.profile_id IS DISTINCT FROM r.approved_by THEN r.approved_at END, approved_by = CASE WHEN l.profile_id IS DISTINCT FROM r.approved_by THEN r.approved_by END
 FROM public.payroll_runs r WHERE r.id = l.run_id AND r.status = 'draft' AND (r.submitted_at IS NOT NULL OR r.approved_at IS NOT NULL) AND l.submitted_at IS NULL AND l.paid_on IS NULL;
UPDATE public.payroll_runs SET submitted_at = NULL, submitted_by = NULL, approved_at = NULL, approved_by = NULL WHERE status = 'draft' AND (submitted_at IS NOT NULL OR approved_at IS NOT NULL);

-- 1) 财务提交：还没提交的都送去批，通知能批的人（通知里不写金额，免得锁屏被看到）
CREATE OR REPLACE FUNCTION public.payroll_submit(p_run uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE; bad text; x record; l payroll_lines%ROWTYPE; n int := 0;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务能提交工资条' USING ERRCODE = '42501'; END IF;
 SELECT * INTO r FROM payroll_runs WHERE id = p_run FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION '找不到这个月的工资表'; END IF;
 IF r.status <> 'draft' THEN RAISE EXCEPTION '这个月已经发完了'; END IF;
 SELECT string_agg(staff_name, '、') INTO bad FROM payroll_lines WHERE run_id = p_run AND paid_on IS NULL AND net < 0;
 IF bad IS NOT NULL THEN RAISE EXCEPTION '% 实发是负数，请先核对扣款', bad; END IF;
 FOR l IN SELECT * FROM payroll_lines WHERE run_id = p_run AND submitted_at IS NULL AND paid_on IS NULL ORDER BY id FOR UPDATE LOOP
  UPDATE payroll_lines SET submitted_at = now(), submitted_by = auth.uid(), return_note = '' WHERE id = l.id;
  PERFORM _payroll_log(l, 'submitted'); n := n + 1;
 END LOOP;
 IF n = 0 THEN RAISE EXCEPTION '没有要提交的工资条'; END IF;
 FOR x IN SELECT m.id, count(*) c FROM profiles m JOIN payroll_lines pl ON pl.run_id = p_run AND pl.submitted_at IS NOT NULL AND pl.approved_at IS NULL AND pl.paid_on IS NULL
   WHERE m.active AND m.role IN ('store_manager','regional_manager','general_manager','admin','superadmin') AND _payroll_approver(m.id, pl) GROUP BY m.id LOOP
  PERFORM _push_send(ARRAY[x.id], '👥 ' || r.month || ' 工资条待你批准 · ' || x.c || ' 人', '批准后员工才能签收，签好财务才能付款', '/portal/finance.html?tab=approve', 'payroll-' || r.id);
 END LOOP;
END $$;

-- 等我批的工资条：只给批准要看的数字，不给身份证、银行户口
CREATE OR REPLACE FUNCTION public._payslips_waiting() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'fp', _payroll_fp(l), 'run_id', l.run_id, 'month', r.month, 'store', coalesce(s.name, ''), 'staff_name', l.staff_name, 'role', e.role,
   'base', l.base, 'allowance', l.allowance, 'commission', l.commission, 'ot', l.ot, 'bonus', l.bonus, 'other_add', l.other_add, 'deduction', l.deduction, 'deduction_note', l.deduction_note,
   'epf_ee', l.epf_ee, 'socso_ee', l.socso_ee, 'eis_ee', l.eis_ee, 'pcb', l.pcb, 'gross', l.gross, 'net', l.net, 'submitted_by', _push_who(l.submitted_by), 'submitted_at', l.submitted_at)
   ORDER BY r.month, s.name NULLS LAST, l.staff_name), '[]'::jsonb)
 FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id AND r.status = 'draft' JOIN profiles e ON e.id = l.profile_id LEFT JOIN stores s ON s.id = l.store_id
 WHERE l.submitted_at IS NOT NULL AND l.approved_at IS NULL AND l.paid_on IS NULL AND _payroll_approver(auth.uid(), l);
$$;

-- 2) 批准 / 退回。p_items = [{"id":…, "fp":…}]；看到的数字和现在不一样就不给批
CREATE OR REPLACE FUNCTION public.payroll_review(p_items jsonb, p_ok boolean, p_note text DEFAULT '') RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i record; l payroll_lines%ROWTYPE; m text; n int := 0; why text := left(btrim(coalesce(p_note, '')), 300); back uuid[] := '{}'; names text := ''; ms text := '';
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录' USING ERRCODE = '42501'; END IF;
 IF p_ok IS NULL OR p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION '没有选工资条'; END IF;
 IF NOT p_ok AND why = '' THEN RAISE EXCEPTION '请写退回原因'; END IF;
 FOR i IN SELECT DISTINCT (x->>'id')::uuid id, x->>'fp' fp FROM jsonb_array_elements(p_items) x ORDER BY 1 LOOP
  SELECT * INTO l FROM payroll_lines WHERE id = i.id FOR UPDATE;
  IF l.id IS NOT NULL AND l.profile_id = auth.uid() THEN RAISE EXCEPTION '自己的工资条要别人批'; END IF;
  IF l.id IS NULL OR NOT _payroll_approver(auth.uid(), l) THEN RAISE EXCEPTION '你不能批这张工资条' USING ERRCODE = '42501'; END IF;
  SELECT month INTO m FROM payroll_runs WHERE id = l.run_id AND status = 'draft';
  IF m IS NULL OR l.submitted_at IS NULL OR l.approved_at IS NOT NULL OR l.paid_on IS NOT NULL THEN RAISE EXCEPTION '% 的工资条已经处理过或改过了，请刷新', l.staff_name; END IF;
  IF i.fp IS DISTINCT FROM _payroll_fp(l) THEN RAISE EXCEPTION '% 的数字刚刚改过，请刷新再批', l.staff_name; END IF;
  IF p_ok THEN
   UPDATE payroll_lines SET approved_at = now(), approved_by = auth.uid(), return_note = '' WHERE id = l.id;
   PERFORM _payroll_log(l, 'approved');
   PERFORM _push_send(ARRAY[l.profile_id], '📄 ' || m || ' 工资单请你签收', '打开核对数字，没问题就签名；不对可以写原因退回', '/portal/me.html#payslips', 'payslip-' || l.id);
  ELSE
   UPDATE payroll_lines SET submitted_at = NULL, submitted_by = NULL, return_note = why WHERE id = l.id;
   PERFORM _payroll_log(l, 'returned', why); back := back || l.submitted_by; names := names || CASE WHEN names = '' THEN '' ELSE '、' END || l.staff_name;
  END IF;
  ms := m; n := n + 1;
 END LOOP;
 IF NOT p_ok THEN PERFORM _push_send(back || _push_finance(), '↩️ ' || ms || ' 工资条被退回：' || left(names, 60), why, '/portal/payroll.html?month=' || ms, 'payroll-back'); END IF;
 RETURN n;
END $$;
-- 旧的「整张批准」停用：页面还没刷新的人会看到这句
CREATE OR REPLACE FUNCTION public.payroll_approve(p_run uuid, p_net numeric, p_ok boolean, p_note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION '工资改成一人一张批了，请刷新页面'; END $$;

-- 3) 员工：自己的工资单。批准后就看得到；已发的旧月份照旧
DROP FUNCTION IF EXISTS public.my_payslips();
CREATE FUNCTION public.my_payslips() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'fp', _payroll_fp(l), 'month', r.month, 'staff_name', l.staff_name, 'category', l.category, 'store_name', coalesce(s.name, ''),
   'state', CASE WHEN l.paid_on IS NOT NULL OR r.status = 'paid' THEN 'paid' WHEN l.signed_at IS NOT NULL THEN 'signed' WHEN l.disputed_at IS NOT NULL THEN 'disputed' ELSE 'sign' END,
   'base', l.base, 'allowance', l.allowance, 'commission', l.commission, 'ot', l.ot, 'bonus', l.bonus, 'other_add', l.other_add, 'deduction', l.deduction, 'deduction_note', l.deduction_note,
   'epf_ee', l.epf_ee, 'epf_er', l.epf_er, 'socso_ee', l.socso_ee, 'socso_er', l.socso_er, 'eis_ee', l.eis_ee, 'eis_er', l.eis_er, 'pcb', l.pcb, 'gross', l.gross, 'net', l.net,
   'paid_on', coalesce(l.paid_on, r.paid_on), 'approved_at', l.approved_at, 'approved_name', _push_who(l.approved_by), 'signed_at', l.signed_at, 'signature', g.signature, 'dispute_note', l.dispute_note, 'dispute_reply', l.dispute_reply,
   'ic_no', coalesce(ps.ic_no, ''), 'epf_no', coalesce(ps.epf_no, ''), 'socso_no', coalesce(ps.socso_no, ''), 'tax_no', coalesce(ps.tax_no, ''),
   'bank_name', coalesce(ps.bank_name, ''), 'bank_account', coalesce(ps.bank_account, '')) ORDER BY r.month DESC), '[]'::jsonb)
 FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id LEFT JOIN payroll_signatures g ON g.id = l.signature_id AND g.voided_at IS NULL
 LEFT JOIN stores s ON s.id = l.store_id LEFT JOIN payroll_staff ps ON ps.profile_id = l.profile_id
 WHERE l.profile_id = auth.uid() AND (r.status = 'paid' OR l.paid_on IS NOT NULL OR l.approved_at IS NOT NULL);
$$;
CREATE OR REPLACE FUNCTION public._my_payslips_to_sign() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT count(*)::int FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id AND r.status = 'draft'
 WHERE l.profile_id = auth.uid() AND l.approved_at IS NOT NULL AND l.signed_at IS NULL AND l.disputed_at IS NULL AND l.paid_on IS NULL;
$$;
-- 取自己那张、可以签的
CREATE OR REPLACE FUNCTION public._my_payslip_open(p_line uuid, p_fp text) RETURNS public.payroll_lines LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE;
BEGIN
 SELECT * INTO l FROM payroll_lines WHERE id = p_line AND profile_id = auth.uid() FOR UPDATE;
 IF l.id IS NULL THEN RAISE EXCEPTION '只能处理自己的工资单' USING ERRCODE = '42501'; END IF;
 IF l.paid_on IS NOT NULL OR EXISTS (SELECT 1 FROM payroll_runs WHERE id = l.run_id AND status = 'paid') THEN RAISE EXCEPTION '这张工资单已经付款了'; END IF;
 IF l.signed_at IS NOT NULL THEN RAISE EXCEPTION '这张工资单你已经签过了'; END IF;
 IF l.approved_at IS NULL OR p_fp IS DISTINCT FROM _payroll_fp(l) THEN RAISE EXCEPTION '工资单刚刚改过，请刷新再看'; END IF;
 RETURN l;
END $$;
CREATE OR REPLACE FUNCTION public.payroll_sign(p_line uuid, p_fp text, p_signature text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE; m text; g uuid;
BEGIN
 l := _my_payslip_open(p_line, p_fp);
 IF p_signature IS NULL OR p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+=*$' OR length(p_signature) NOT BETWEEN 200 AND 300000 THEN RAISE EXCEPTION '签名没有收到，请重新签'; END IF;
 SELECT month INTO m FROM payroll_runs WHERE id = l.run_id;
 INSERT INTO payroll_signatures(line_id, profile_id, month, fp, snapshot, signature)
  VALUES (l.id, l.profile_id, m, p_fp, to_jsonb(l) - ARRAY['note','submitted_at','submitted_by','return_note','signed_at','signature_id','paid_on','paid_at','paid_by','updated_at'] || jsonb_build_object('month', m), p_signature) RETURNING id INTO g;
 UPDATE payroll_lines SET signed_at = now(), signature_id = g, disputed_at = NULL WHERE id = l.id;
 PERFORM _payroll_log(l, 'signed');
 -- 每个人签都提醒会太吵：全部签好才通知财务一次
 IF NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = l.run_id AND signed_at IS NULL AND paid_on IS NULL) THEN
  PERFORM _push_send(_push_finance(), '✍️ ' || m || ' 工资单都签好了，可以付款', '', '/portal/payroll.html?month=' || m, 'payroll-' || l.run_id);
 END IF;
END $$;
-- 员工觉得不对：写原因，先不签
CREATE OR REPLACE FUNCTION public.payroll_dispute(p_line uuid, p_fp text, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE; m text; why text := left(btrim(coalesce(p_note, '')), 300);
BEGIN
 l := _my_payslip_open(p_line, p_fp);
 IF why = '' THEN RAISE EXCEPTION '请写哪里不对'; END IF;
 UPDATE payroll_lines SET disputed_at = now(), dispute_note = why, dispute_reply = '' WHERE id = l.id;
 PERFORM _payroll_log(l, 'disputed', why);
 SELECT month INTO m FROM payroll_runs WHERE id = l.run_id;
 PERFORM _push_send(_push_finance(), '❓ ' || l.staff_name || ' 说 ' || m || ' 工资单不对', why, '/portal/payroll.html?month=' || m, 'payslip-' || l.id);
END $$;
-- 财务核对过数字没错：写解释，再请他签
CREATE OR REPLACE FUNCTION public.payroll_dispute_reply(p_line uuid, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE; why text := left(btrim(coalesce(p_note, '')), 300);
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务能回复' USING ERRCODE = '42501'; END IF;
 IF why = '' THEN RAISE EXCEPTION '请写解释'; END IF;
 SELECT * INTO l FROM payroll_lines WHERE id = p_line FOR UPDATE;
 IF l.id IS NULL OR l.disputed_at IS NULL OR l.paid_on IS NOT NULL THEN RAISE EXCEPTION '这张工资单已经处理过了，请刷新'; END IF;
 UPDATE payroll_lines SET disputed_at = NULL, dispute_reply = why WHERE id = l.id;
 PERFORM _payroll_log(l, 'replied', why);
 PERFORM _push_send(ARRAY[l.profile_id], '💬 财务回复了你的工资单问题', why, '/portal/me.html#payslips', 'payslip-' || l.id);
END $$;
-- 提醒还没签的人
CREATE OR REPLACE FUNCTION public.payroll_remind(p_run uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE who uuid[]; m text;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务能提醒' USING ERRCODE = '42501'; END IF;
 SELECT month INTO m FROM payroll_runs WHERE id = p_run AND status = 'draft';
 SELECT array_agg(profile_id) INTO who FROM payroll_lines WHERE run_id = p_run AND approved_at IS NOT NULL AND signed_at IS NULL AND disputed_at IS NULL AND paid_on IS NULL;
 IF m IS NULL OR who IS NULL THEN RETURN 0; END IF;
 PERFORM _push_send(who, '⏰ ' || m || ' 工资单还没签收', '签好财务才能付款', '/portal/me.html#payslips', 'payslip-remind-' || p_run);
 RETURN cardinality(who);
END $$;

-- 财务页要看的名字：谁能批、谁批的、谁付的
CREATE OR REPLACE FUNCTION public.payroll_flow(p_run uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能看工资' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(l.id, jsonb_build_object('approved_name', _push_who(l.approved_by), 'paid_name', _push_who(l.paid_by),
   'approvers', CASE WHEN l.approved_at IS NULL AND l.paid_on IS NULL THEN coalesce((SELECT jsonb_agg(m.name ORDER BY CASE m.role WHEN 'store_manager' THEN 1 WHEN 'regional_manager' THEN 2 ELSE 3 END, m.name)
     FROM profiles m WHERE m.active AND m.role IN ('store_manager','regional_manager','general_manager','admin','superadmin') AND _payroll_approver(m.id, l)), '[]'::jsonb) END))
  FROM payroll_lines l WHERE l.run_id = p_run), '{}'::jsonb);
END $$;

-- 4) 财务付款：只有批准了、签了、签的就是现在这个数的才能标记已付。全部付完，整个月自动变「已发」
CREATE OR REPLACE FUNCTION public._payroll_close(p_run uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 UPDATE payroll_runs r SET status = 'paid', paid_on = (SELECT max(paid_on) FROM payroll_lines WHERE run_id = r.id), paid_by = auth.uid()
 WHERE r.id = p_run AND r.status = 'draft' AND EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = r.id) AND NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = r.id AND paid_on IS NULL);
$$;
CREATE OR REPLACE FUNCTION public.payroll_pay(p_lines uuid[], p_paid_on date DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE; n int := 0; d date := coalesce(p_paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date); m text; runs uuid[] := '{}'; x uuid;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能发工资' USING ERRCODE = '42501'; END IF;
 IF d > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '付款日期不能是以后的日子'; END IF;
 -- 先锁月份再锁人，和提交的顺序一样
 PERFORM 1 FROM payroll_runs WHERE id IN (SELECT run_id FROM payroll_lines WHERE id = ANY (p_lines)) ORDER BY id FOR UPDATE;
 FOR l IN SELECT * FROM payroll_lines WHERE id = ANY (p_lines) ORDER BY id FOR UPDATE LOOP
  SELECT month INTO m FROM payroll_runs WHERE id = l.run_id AND status = 'draft';
  IF m IS NULL OR l.paid_on IS NOT NULL THEN RAISE EXCEPTION '% 的工资已经付过了，请刷新', l.staff_name; END IF;
  IF l.approved_at IS NULL THEN RAISE EXCEPTION '% 的工资条还没批准，不能付款', l.staff_name; END IF;
  IF l.signed_at IS NULL OR NOT EXISTS (SELECT 1 FROM payroll_signatures g WHERE g.id = l.signature_id AND g.line_id = l.id AND g.voided_at IS NULL AND g.fp = _payroll_fp(l)) THEN RAISE EXCEPTION '% 还没签收，不能付款', l.staff_name; END IF;
  IF l.net < 0 THEN RAISE EXCEPTION '% 实发是负数，请先核对扣款', l.staff_name; END IF;
  UPDATE payroll_lines SET paid_on = d, paid_at = now(), paid_by = auth.uid() WHERE id = l.id;
  PERFORM _payroll_log(l, 'paid', to_char(d, 'YYYY-MM-DD'));
  PERFORM _push_send(ARRAY[l.profile_id], '💰 ' || m || ' 工资已付', '付款日期 ' || to_char(d, 'YYYY-MM-DD') || '，可以打开工资单存底', '/portal/me.html#payslips', 'payslip-' || l.id);
  n := n + 1; IF NOT l.run_id = ANY (runs) THEN runs := runs || l.run_id; END IF;
 END LOOP;
 IF n = 0 OR n <> (SELECT count(DISTINCT q) FROM unnest(p_lines) q) THEN RAISE EXCEPTION '有工资条已经不在表里，请刷新'; END IF;
 FOREACH x IN ARRAY runs LOOP PERFORM _payroll_close(x); END LOOP;
 RETURN n;
END $$;
-- 重新打开整个月（补人、改错）：已付的每个人还是已付、员工照样看得到，要改谁再单独开谁
CREATE OR REPLACE FUNCTION public._payroll_reopen(p_run uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r payroll_runs%ROWTYPE;
BEGIN
 SELECT * INTO r FROM payroll_runs WHERE id = p_run FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION '找不到这个月的工资表'; END IF;
 IF r.status <> 'paid' THEN RETURN; END IF;
 UPDATE payroll_lines SET paid_on = coalesce(paid_on, r.paid_on, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date), paid_by = coalesce(paid_by, r.paid_by) WHERE run_id = p_run AND paid_on IS NULL;
 UPDATE payroll_runs SET status = 'draft', paid_on = NULL, paid_by = NULL, submitted_at = NULL, submitted_by = NULL, approved_at = NULL, approved_by = NULL WHERE id = p_run;
END $$;
CREATE OR REPLACE FUNCTION public.payroll_set_paid(p_run uuid, p_paid boolean, p_paid_on date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE who text; ids uuid[];
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能发工资' USING ERRCODE = '42501'; END IF;
 IF p_paid IS NOT TRUE THEN PERFORM _payroll_reopen(p_run); RETURN; END IF;
 IF NOT EXISTS (SELECT 1 FROM payroll_lines WHERE run_id = p_run) THEN RAISE EXCEPTION '工资表是空的'; END IF;
 SELECT string_agg(staff_name, '、' ORDER BY staff_name) FILTER (WHERE signed_at IS NULL), array_agg(id) INTO who, ids FROM payroll_lines WHERE run_id = p_run AND paid_on IS NULL;
 IF who IS NOT NULL THEN RAISE EXCEPTION '还没签收，不能整月标记已发：%', left(who, 200); END IF;
 IF ids IS NULL THEN PERFORM _payroll_close(p_run); ELSE PERFORM payroll_pay(ids, p_paid_on); END IF;
END $$;
-- 付了才发现错：只开这一个人，改完重新批、重新签、重新付
CREATE OR REPLACE FUNCTION public.payroll_reopen_line(p_line uuid, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE l payroll_lines%ROWTYPE; rid uuid; m text; why text := left(btrim(coalesce(p_note, '')), 300);
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务和管理层能改工资' USING ERRCODE = '42501'; END IF;
 IF why = '' THEN RAISE EXCEPTION '请写为什么要改'; END IF;
 SELECT run_id INTO rid FROM payroll_lines WHERE id = p_line;
 IF rid IS NULL THEN RAISE EXCEPTION '找不到这张工资条'; END IF;
 PERFORM _payroll_reopen(rid);
 SELECT * INTO l FROM payroll_lines WHERE id = p_line FOR UPDATE;
 IF l.paid_on IS NULL THEN RAISE EXCEPTION '这个人还没付，直接改就可以'; END IF;
 UPDATE payroll_signatures SET voided_at = now(), void_reason = '付款后改错：' || why WHERE line_id = l.id AND voided_at IS NULL;
 UPDATE payroll_lines SET paid_on = NULL, paid_at = NULL, paid_by = NULL, submitted_at = NULL, submitted_by = NULL, approved_at = NULL, approved_by = NULL, signed_at = NULL, signature_id = NULL,
  disputed_at = NULL, dispute_note = '', dispute_reply = '', return_note = '' WHERE id = l.id;
 PERFORM _payroll_log(l, 'reopened', why);
 SELECT month INTO m FROM payroll_runs WHERE id = rid;
 PERFORM _push_send(ARRAY[l.profile_id], '✏️ 你的 ' || m || ' 工资单要更正', '改好批准后会再请你签收', '/portal/me.html#payslips', 'payslip-' || l.id);
END $$;

-- 「待批准」清单和数字：工资换成一人一张
CREATE OR REPLACE FUNCTION public._approvals_waiting() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT ((SELECT count(*) FROM order_finance_refunds r WHERE r.status = 'open' AND r.approved_at IS NULL AND _expense_manager(r.store_id))
  + (SELECT count(*) FROM renovation_expenses e WHERE e.late_review = 'wait' AND e.status = 'paid' AND _expense_manager(e.store_id) AND (_is_owner() OR e.created_by <> auth.uid()))
  + (SELECT count(DISTINCT x->>'run_id') FROM jsonb_array_elements(_payslips_waiting()) x))::int;
$$;

-- 下面两个函数线上可能比仓库新，所以读现在的版本、只换要改的那一段；换不到会报错，整个脚本不生效
DO $mig$
DECLARE def text; neu text; a text; b text;
BEGIN
 -- 批准清单：payroll 换成 payslips
 def := pg_get_functiondef('public.approval_list()'::regprocedure);
 IF def NOT LIKE '%_payslips_waiting%' THEN
  neu := regexp_replace(def, '''payroll'', CASE WHEN _is_owner\(\) THEN .*? ELSE ''\[\]''::jsonb END\)', '''payslips'', _payslips_waiting())');
  IF neu = def THEN RAISE EXCEPTION 'approval_list 和预期不一样，没有改'; END IF; EXECUTE neu;
 END IF;
 -- 员工首页「今天要处理」加「工资单等你签收」
 def := pg_get_functiondef('public.staff_today()'::regprocedure);
 IF def NOT LIKE '%payslip_sign%' THEN
  neu := regexp_replace(def, '(''refund_approve'', public\._approvals_waiting\(\),)', E'\\1\n  ''payslip_sign'', public._my_payslips_to_sign(),');
  IF neu = def THEN RAISE EXCEPTION 'staff_today 和预期不一样，没有改'; END IF; EXECUTE neu;
 END IF;
 -- 真正能动用的钱：按每个人的批准 / 付款日算（没开通这个功能就跳过）
 IF to_regprocedure('public.finance_usable_cash()') IS NOT NULL THEN
  def := pg_get_functiondef('public.finance_usable_cash()'::regprocedure);
  IF def NOT LIKE '%x.ids%' THEN
   a := regexp_replace(def, 'SELECT r\.id, r\.month, r\.status = ''paid'' done,.*?ORDER BY 4, 2 LOOP', $q$SELECT q.id, q.month, q.done, coalesce(q.pd, min(q.ad)) dt, sum(q.net) net, sum(q.tax) tax, array_agg(q.lid) ids FROM (
   SELECT r.id, r.month, l.id lid, r.status = 'paid' OR l.paid_on IS NOT NULL done, coalesce(l.paid_on, CASE WHEN r.status = 'paid' THEN r.paid_on END) pd, (l.approved_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date ad, l.net,
    l.epf_ee + l.epf_er + l.socso_ee + l.socso_er + l.eis_ee + l.eis_er + l.pcb tax
   FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id WHERE r.status = 'paid' OR l.paid_on IS NOT NULL OR l.approved_at IS NOT NULL) q GROUP BY q.id, q.month, q.done, q.pd ORDER BY 4, 2 LOOP$q$);
   b := replace(a, 'FROM payroll_lines l WHERE l.run_id = x.id AND l.net > 0', 'FROM payroll_lines l WHERE l.id = ANY (x.ids) AND l.net > 0');
   IF a = def OR b = a THEN RAISE EXCEPTION 'finance_usable_cash 和预期不一样，没有改'; END IF; EXECUTE b;
  END IF;
 END IF;
END $mig$;

REVOKE ALL ON FUNCTION public._payroll_fp(public.payroll_lines), public._payroll_log(public.payroll_lines, text, text), public._payroll_approver(uuid, public.payroll_lines), public._payroll_line_guard(), public._payslips_waiting(),
 public._my_payslips_to_sign(), public._my_payslip_open(uuid, text), public._payroll_close(uuid), public._payroll_reopen(uuid), public._approvals_waiting() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payroll_submit(uuid), public.payroll_review(jsonb, boolean, text), public.payroll_approve(uuid, numeric, boolean, text), public.my_payslips(), public.payroll_sign(uuid, text, text), public.payroll_dispute(uuid, text, text),
 public.payroll_dispute_reply(uuid, text), public.payroll_remind(uuid), public.payroll_flow(uuid), public.payroll_pay(uuid[], date), public.payroll_set_paid(uuid, boolean, date), public.payroll_reopen_line(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_submit(uuid), public.payroll_review(jsonb, boolean, text), public.payroll_approve(uuid, numeric, boolean, text), public.my_payslips(), public.payroll_sign(uuid, text, text), public.payroll_dispute(uuid, text, text),
 public.payroll_dispute_reply(uuid, text), public.payroll_remind(uuid), public.payroll_flow(uuid), public.payroll_pay(uuid[], date), public.payroll_set_paid(uuid, boolean, date), public.payroll_reopen_line(uuid, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
