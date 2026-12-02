-- 工地问题要店长确认才算解决 + 每天 9 点提醒（2026-12-02）
-- 流程：监理记问题（open）→ 监理拍处理后照片点「已处理」（resolved = 等店长确认）
--       → 店长「确认解决」（confirmed = 关闭）或「没解决」（写原因，回到 open，监理重新处理）。
-- 提醒：监理点已处理 → 推给店长；店长说没解决 → 推给监理（内部监理账号）；
--       每天早上 9 点（马来西亚时间）：过了处理期限还没处理的问题 → 监理 + 店长；等店长确认超过 1 天的 → 店长。
-- 依赖 renovation_site_supervision_migration.sql、push_notifications_migration.sql。可重复执行。
BEGIN;

-- 以前监理点过「已处理」的问题当作已经关闭，不会突然全部变成「等店长确认」
UPDATE public.renovation_site_entries SET status = 'confirmed', reviewed_at = coalesce(reviewed_at, resolved_at)
 WHERE kind = 'issue' AND status = 'resolved' AND resolved_at < '2026-12-03 00:00+08';

-- 店长确认 / 驳回：原来的延误、停工、验收不变，加上「问题」
CREATE OR REPLACE FUNCTION public.renovation_site_review(p_entry uuid,p_action text,p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e renovation_site_entries%ROWTYPE;p renovation_projects%ROWTYPE;who text;
BEGIN
 SELECT * INTO e FROM renovation_site_entries WHERE id=p_entry FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION '找不到这条记录'; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id=e.project_id;
 IF NOT _reno_access(p.store_id,p.created_by,true) THEN RAISE EXCEPTION '只有店长或上级可以确认'; END IF;
 IF p_action NOT IN ('confirm','reject') THEN RAISE EXCEPTION '不支持的操作'; END IF;
 IF e.kind NOT IN ('delay','pause','inspection','issue') THEN RAISE EXCEPTION '这类记录不需要确认'; END IF;
 IF p_action='reject' AND trim(coalesce(p_note,''))='' THEN RAISE EXCEPTION '请写明原因'; END IF;
 IF e.kind='issue' THEN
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
END $$;
REVOKE ALL ON FUNCTION public.renovation_site_review(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_site_review(uuid,text,text) TO authenticated;

-- 问题状态变化时推送：已处理 → 店长；没解决 → 监理
CREATE OR REPLACE FUNCTION public._push_on_issue_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects; s renovation_site_supervisors;
BEGIN
 IF NEW.kind <> 'issue' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 SELECT * INTO s FROM renovation_site_supervisors WHERE id = NEW.supervisor_id;
 IF NEW.status = 'resolved' THEN
  PERFORM _push_send(_push_managers(p.store_id), '✅ 问题已处理，请确认 ' || coalesce(p.contract_no, ''),
   coalesce(p.address, '') || ' · ' || coalesce(s.name, '监理') || '：' || left(NEW.note, 80), '/portal/site-feed.html', 'issue-' || NEW.id);
 ELSIF NEW.status = 'open' AND OLD.status = 'resolved' AND s.profile_id IS NOT NULL THEN
  PERFORM _push_send(ARRAY[s.profile_id], '↩️ 店长说问题没解决 ' || coalesce(p.contract_no, ''),
   left(NEW.note, 60) || ' · 原因：' || left(coalesce(NEW.review_note, ''), 80), '/portal/renovation-site.html', 'issue-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._push_on_issue_status() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_issue_status ON public.renovation_site_entries;
CREATE TRIGGER push_on_issue_status AFTER UPDATE OF status ON public.renovation_site_entries FOR EACH ROW EXECUTE FUNCTION public._push_on_issue_status();

-- 每天 9 点提醒（每个工地一条，不刷屏）
CREATE OR REPLACE FUNCTION public._site_issue_daily_remind() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record; t date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 -- 过了期限还没处理
 FOR r IN SELECT e.project_id, count(*) n, min(e.note) one, array_remove(array_agg(DISTINCT s.profile_id), NULL) sups
  FROM renovation_site_entries e JOIN renovation_site_supervisors s ON s.id = e.supervisor_id
  WHERE e.kind = 'issue' AND e.status = 'open' AND (e.data->>'due_on') ~ '^\d{4}-\d{2}-\d{2}$' AND (e.data->>'due_on')::date < t
  GROUP BY e.project_id LOOP
  PERFORM _push_send(r.sups || _push_managers((SELECT store_id FROM renovation_projects WHERE id = r.project_id)),
   '⏰ ' || r.n || ' 个问题过期未处理 ' || coalesce((SELECT contract_no FROM renovation_projects WHERE id = r.project_id), ''),
   coalesce((SELECT address FROM renovation_projects WHERE id = r.project_id), '') || ' · ' || left(r.one, 60), '/portal/site-feed.html', 'issue-late-' || r.project_id);
 END LOOP;
 -- 监理处理了，店长 1 天还没确认
 FOR r IN SELECT e.project_id, count(*) n FROM renovation_site_entries e
  WHERE e.kind = 'issue' AND e.status = 'resolved' AND e.resolved_at < now() - interval '1 day' GROUP BY e.project_id LOOP
  PERFORM _push_send(_push_managers((SELECT store_id FROM renovation_projects WHERE id = r.project_id)),
   '🔔 ' || r.n || ' 个问题等你确认 ' || coalesce((SELECT contract_no FROM renovation_projects WHERE id = r.project_id), ''),
   coalesce((SELECT address FROM renovation_projects WHERE id = r.project_id), '') || ' · 监理已处理，请看照片确认', '/portal/site-feed.html', 'issue-wait-' || r.project_id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._site_issue_daily_remind() FROM PUBLIC, anon, authenticated;
COMMIT;

-- 每天 01:00 UTC = 马来西亚 09:00
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'site-issue-remind';
SELECT cron.schedule('site-issue-remind', '0 1 * * *', $job$ SELECT public._site_issue_daily_remind(); $job$);
