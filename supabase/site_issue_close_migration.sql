-- 工地问题：店长可以直接关闭；提醒发给现在的监理；竣工不再提醒；没填期限的也提醒（2026-12-24）
-- 为什么：监理不处理的问题，店长点进提醒只能看、关不掉，每天 9 点一直响。
-- 依赖 site_issue_confirm_migration.sql、staff_today_migration.sql。可重复执行。
BEGIN;

-- 店长确认 / 退回照旧，多一个「直接关闭」（close，必须写原因）
CREATE OR REPLACE FUNCTION public.renovation_site_review(p_entry uuid, p_action text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE e renovation_site_entries%ROWTYPE;p renovation_projects%ROWTYPE;who text;
BEGIN
 SELECT * INTO e FROM renovation_site_entries WHERE id=p_entry FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这条记录'; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id=e.project_id;
 IF NOT _reno_access(p.store_id,p.created_by,true) THEN RAISE EXCEPTION '只有店长或上级可以确认'; END IF;
 IF p_action NOT IN ('confirm','reject','close') THEN RAISE EXCEPTION '不支持的操作'; END IF;
 IF e.kind NOT IN ('delay','pause','inspection','issue') THEN RAISE EXCEPTION '这类记录不需要确认'; END IF;
 IF p_action IN ('reject','close') AND trim(coalesce(p_note,''))='' THEN RAISE EXCEPTION '请写明原因'; END IF;
 IF p_action='close' THEN
  -- 直接关闭：监理一直没处理（记错了、测试、现场已经不用做）时店长自己收尾；resolved_at 不填，考核分不算按期也不算超期
  IF e.kind<>'issue' THEN RAISE EXCEPTION '只有问题可以直接关闭'; END IF;
  IF e.status='resolved' THEN RAISE EXCEPTION '监理已经处理了，请看照片确认或退回'; END IF;
  IF e.status<>'open' THEN RAISE EXCEPTION '这个问题已经关闭了'; END IF;
  SELECT name INTO who FROM profiles WHERE id=auth.uid();
  UPDATE renovation_site_entries SET status='confirmed',reviewed_by=auth.uid(),reviewed_at=now(),review_note=left(trim(p_note),300),
   data=coalesce(data,'{}'::jsonb)||jsonb_build_object('closed',jsonb_build_object('note',left(trim(p_note),300),'by',coalesce(who,''),'at',now())) WHERE id=e.id;
 ELSIF e.kind='issue' THEN
  IF e.status<>'resolved' THEN RAISE EXCEPTION '监理还没点「已处理」，不能确认'; END IF;
  SELECT name INTO who FROM profiles WHERE id=auth.uid();
  IF p_action='confirm' THEN
   UPDATE renovation_site_entries SET status='confirmed',reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') WHERE id=e.id;
  ELSE
   -- 没解决：回到未处理，监理那边重新挂出来；原因放进 data 让监理看得到，处理照片记录留着
   UPDATE renovation_site_entries SET status='open',resolved_at=NULL,reviewed_by=auth.uid(),reviewed_at=now(),review_note=trim(p_note),
    data=coalesce(data,'{}'::jsonb)||jsonb_build_object('rejected',jsonb_build_object('note',left(trim(p_note),300),'by',coalesce(who,''),'at',now()),
     'history',coalesce(data->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('resolution',e.resolution,'rejected_note',left(trim(p_note),300),'at',now())))
    WHERE id=e.id;
  END IF;
 ELSE
  UPDATE renovation_site_entries SET status=CASE WHEN p_action='confirm' THEN 'confirmed' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') WHERE id=e.id;
 END IF;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(e.project_id,auth.uid(),'site_review_'||p_action,jsonb_build_object('entry_id',e.id,'kind',e.kind,'note',p_note));
 RETURN jsonb_build_object('ok',true);
END $function$;
REVOKE ALL ON FUNCTION public.renovation_site_review(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_review(uuid,text,text) TO authenticated;

-- 工地现在的监理（内部账号）；已结束的不算
CREATE OR REPLACE FUNCTION public._site_active_supervisors(p_project uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(array_agg(DISTINCT s.profile_id), '{}') FROM renovation_site_supervisors s JOIN profiles p ON p.id = s.profile_id
 WHERE s.project_id = p_project AND s.active AND p.active IS NOT FALSE;
$$;
REVOKE ALL ON FUNCTION public._site_active_supervisors(uuid) FROM PUBLIC, anon, authenticated;

-- 退回：原来的监理已经结束的，改发给现在的监理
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
 ELSIF NEW.status = 'open' AND OLD.status = 'resolved' THEN
  PERFORM _push_send(CASE WHEN s.active AND s.profile_id IS NOT NULL THEN ARRAY[s.profile_id] ELSE _site_active_supervisors(NEW.project_id) END, '↩️ 店长说问题没解决 ' || coalesce(p.contract_no, ''),
   concat_ws(' · ', nullif(p.address, ''), '问题：' || left(NEW.note, 60), '原因：' || left(coalesce(NEW.review_note, ''), 80), nullif('退回：' || _push_who(NEW.reviewed_by), '退回：')),
   '/portal/renovation-site.html', 'issue-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._push_on_issue_status() FROM PUBLIC, anon, authenticated;

-- 每天 9 点提醒（每个工地一条）：只看还在施工的工地
CREATE OR REPLACE FUNCTION public._site_issue_daily_remind() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record; t date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 -- 过了期限还没处理；没填期限的，记下来满 3 天就算
 FOR r IN SELECT p.id, p.store_id, p.contract_no, p.address, count(*) n, min(e.note) one
  FROM renovation_site_entries e JOIN renovation_projects p ON p.id = e.project_id
  WHERE e.kind = 'issue' AND e.status = 'open' AND p.state IN ('confirmed', 'executing')
   AND CASE WHEN (e.data->>'due_on') ~ '^\d{4}-\d{2}-\d{2}$' THEN (e.data->>'due_on')::date < t ELSE e.on_date <= t - 3 END
  GROUP BY p.id LOOP
  PERFORM _push_send(_site_active_supervisors(r.id) || _push_managers(r.store_id),
   '⏰ ' || r.n || ' 个问题过期未处理 ' || coalesce(r.contract_no, ''),
   coalesce(r.address, '') || ' · ' || left(r.one, 60), '/portal/site-feed.html', 'issue-late-' || r.id);
 END LOOP;
 -- 监理处理了，店长 1 天还没确认
 FOR r IN SELECT p.id, p.store_id, p.contract_no, p.address, count(*) n
  FROM renovation_site_entries e JOIN renovation_projects p ON p.id = e.project_id
  WHERE e.kind = 'issue' AND e.status = 'resolved' AND e.resolved_at < now() - interval '1 day' AND p.state IN ('confirmed', 'executing')
  GROUP BY p.id LOOP
  PERFORM _push_send(_push_managers(r.store_id),
   '🔔 ' || r.n || ' 个问题等你确认 ' || coalesce(r.contract_no, ''),
   coalesce(r.address, '') || ' · 监理已处理，请看照片确认', '/portal/site-feed.html', 'issue-wait-' || r.id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._site_issue_daily_remind() FROM PUBLIC, anon, authenticated;

-- 首页「今天要处理」：竣工工地的不再计数（点进工地动态看不到，数字会一直挂着）
CREATE OR REPLACE FUNCTION public.staff_today()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    WHERE s.kind = 'issue' AND s.status = 'resolved' AND p.state IN ('confirmed', 'executing') AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'delay_confirm', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_site_entries s JOIN renovation_projects p ON p.id = s.project_id
    WHERE s.kind IN ('delay', 'pause') AND s.status = 'open' AND p.state IN ('confirmed', 'executing') AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'recon_problem', CASE WHEN mgr THEN (SELECT count(*) FROM renovation_payments r JOIN renovation_projects p ON p.id = r.project_id
    WHERE r.voided_at IS NULL AND r.reconcile_status = 'problem' AND public._reno_access(p.store_id, p.created_by, true)) ELSE 0 END,
  'overdue', (SELECT count(*) FROM orders o WHERE o.deadline_at < now() AND o.status NOT IN ('completed', 'closed', 'cancelled', 'after_sales', 'draft')
    AND (CASE WHEN mgr THEN admin OR me.role = 'general_manager' OR o.store_id = me.store_id OR (me.role = 'regional_manager' AND EXISTS (SELECT 1 FROM stores st WHERE st.id = o.store_id AND st.region = me.region)) ELSE (o.staff_id = auth.uid() OR o.follower_id = auth.uid()) END)),
  'my_rejected', (SELECT count(*) FROM renovation_expenses e WHERE e.created_by = auth.uid() AND e.status = 'rejected' AND e.created_at > now() - interval '14 days'));
END $function$;
REVOKE ALL ON FUNCTION public.staff_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_today() TO authenticated;
COMMIT;
