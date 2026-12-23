-- renovation_confirm_request_migration.sql
-- 2026-12-23 整装「确认合同」提交审批：店员（含兼任店员）提交 → 本店店长或上级批准（就是原来的「确认合同」）或退回写原因。
--  · 原来的 renovation_command 不改；店长及以上照旧可以直接确认。
--  · 提交后店员又改了合同内容，这次提交自动失效，要重新提交（避免批准的不是店长看过的版本）。
--  · 手机提醒：提交 → 店长及以上；批准 / 退回 → 提交的人。
-- 可重复运行。运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

CREATE TABLE IF NOT EXISTS public.renovation_confirm_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.renovation_projects(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn','changed')),
 note text NOT NULL DEFAULT '',
 requested_by uuid NOT NULL REFERENCES public.profiles(id), requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid REFERENCES public.profiles(id), decided_at timestamptz, reason text
);
CREATE UNIQUE INDEX IF NOT EXISTS renovation_confirm_requests_one_pending ON public.renovation_confirm_requests(project_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS renovation_confirm_requests_project ON public.renovation_confirm_requests(project_id,requested_at DESC);
ALTER TABLE public.renovation_confirm_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renovation_confirm_requests FROM PUBLIC,anon,authenticated;

-- 手机提醒：发不出去也不影响审批本身
CREATE OR REPLACE FUNCTION public._reno_confirm_push(p_users uuid[],p_title text,p_body text,p_project uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM _push_send(p_users,p_title,p_body,'/portal/renovation.html#'||p_project,'reno-confirm-'||p_project);
EXCEPTION WHEN others THEN NULL;
END $$;
REVOKE ALL ON FUNCTION public._reno_confirm_push(uuid[],text,text,uuid) FROM PUBLIC,anon,authenticated;

-- 合同确认了 → 这次提交算批准；店员改了内容 → 这次提交失效
CREATE OR REPLACE FUNCTION public._reno_confirm_request_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r renovation_confirm_requests%ROWTYPE;
BEGIN
 IF OLD.state<>'draft' THEN RETURN NULL; END IF;
 IF NEW.state<>'draft' THEN
  UPDATE renovation_confirm_requests SET status='approved',decided_by=auth.uid(),decided_at=now() WHERE project_id=NEW.id AND status='pending' RETURNING * INTO r;
  IF r.id IS NOT NULL THEN PERFORM _reno_confirm_push(ARRAY[r.requested_by],'✅ 合同已批准 '||NEW.contract_no,NEW.customer_name||' · 合同已确认，可以生成子订单',NEW.id); END IF;
 ELSIF NEW.snapshot IS DISTINCT FROM OLD.snapshot AND NOT _reno_access(NEW.store_id,NEW.created_by,true) THEN
  UPDATE renovation_confirm_requests SET status='changed',decided_at=now() WHERE project_id=NEW.id AND status='pending';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._reno_confirm_request_sync() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS reno_confirm_request_sync ON public.renovation_projects;
CREATE TRIGGER reno_confirm_request_sync AFTER UPDATE ON public.renovation_projects
 FOR EACH ROW EXECUTE FUNCTION public._reno_confirm_request_sync();

-- 这个项目最近一次提交
CREATE OR REPLACE FUNCTION public.renovation_confirm_request_view(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id=p_id;
 IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN RAISE EXCEPTION '无此项目权限'; END IF;
 RETURN (SELECT jsonb_build_object('status',r.status,'note',r.note,'reason',r.reason,'requested_at',r.requested_at,'decided_at',r.decided_at,
   'requested_name',coalesce(nullif(a.name,''),'(未填名字)'),'decided_name',b.name)
  FROM renovation_confirm_requests r LEFT JOIN profiles a ON a.id=r.requested_by LEFT JOIN profiles b ON b.id=r.decided_by
  WHERE r.project_id=p_id ORDER BY r.requested_at DESC LIMIT 1);
END $$;

-- p_action: submit {signed,reviewed,note} | withdraw | reject {reason}
CREATE OR REPLACE FUNCTION public.renovation_confirm_request(p_id uuid,p_revision integer,p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE; r renovation_confirm_requests%ROWTYPE; v_note text:=trim(coalesce(p_data->>'note','')); v_reason text:=trim(coalesce(p_data->>'reason',''));
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id=p_id FOR UPDATE;
 IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN RAISE EXCEPTION '无此项目权限'; END IF;
 IF p.state<>'draft' THEN RAISE EXCEPTION '合同已经确认，不用再审批'; END IF;
 SELECT * INTO r FROM renovation_confirm_requests WHERE project_id=p_id AND status='pending';
 IF p_action='submit' THEN
  IF r.id IS NOT NULL THEN RAISE EXCEPTION '已经提交过，正在等店长审批'; END IF;
  IF p.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION '项目已被其他人修改，请刷新后重试'; END IF;
  IF p.snapshot->'lines' IS NULL OR coalesce(p_data->>'signed','')<>'true' OR coalesce(p_data->>'reviewed','')<>'true' THEN RAISE EXCEPTION '请核对清单、质保及双方签署的合同'; END IF;
  IF length(v_note)>300 THEN RAISE EXCEPTION '备注最多 300 字'; END IF;
  IF EXISTS(SELECT 1 FROM renovation_contract_esigns WHERE project_id=p_id AND status='pending') THEN RAISE EXCEPTION '业主还没在线签名，签好后再提交审批'; END IF;
  IF coalesce(p.snapshot->>'signed_on','')='' OR (p.snapshot->>'signed_on')::date>(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '请填写有效签约日期'; END IF;
  INSERT INTO renovation_confirm_requests(project_id,note,requested_by) VALUES(p_id,v_note,auth.uid());
  PERFORM _reno_confirm_push(_push_managers(p.store_id),'📝 合同等你审批 '||p.contract_no,concat_ws(' · ',p.customer_name,'RM '||to_char((p.snapshot->>'net')::numeric,'FM999,999,990.00'),(SELECT '提交：'||nullif(name,'') FROM profiles WHERE id=auth.uid()),nullif(v_note,'')),p_id);
 ELSIF p_action='withdraw' THEN
  IF r.id IS NULL THEN RAISE EXCEPTION '没有等待审批的提交，请刷新'; END IF;
  UPDATE renovation_confirm_requests SET status='withdrawn',decided_by=auth.uid(),decided_at=now() WHERE id=r.id;
 ELSIF p_action='reject' THEN
  IF NOT _reno_access(p.store_id,p.created_by,true) THEN RAISE EXCEPTION '只有店长或上级可以退回'; END IF;
  IF r.id IS NULL THEN RAISE EXCEPTION '没有等待审批的提交，请刷新'; END IF;
  IF length(v_reason) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION '请写退回原因（最多 300 字）'; END IF;
  UPDATE renovation_confirm_requests SET status='rejected',decided_by=auth.uid(),decided_at=now(),reason=v_reason WHERE id=r.id;
  PERFORM _reno_confirm_push(ARRAY[r.requested_by],'↩️ 合同被退回 '||p.contract_no,p.customer_name||' · '||v_reason,p_id);
 ELSE RAISE EXCEPTION '不支持的操作'; END IF;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p_id,auth.uid(),'confirm_'||p_action,jsonb_strip_nulls(jsonb_build_object('note',nullif(v_note,''),'reason',nullif(v_reason,''))));
 RETURN renovation_confirm_request_view(p_id);
END $$;

-- 列表标签和首页待办：wait = 等审批的项目；back = 我提交后被退回、还没重新提交的；for_me = 要我审批的份数
CREATE OR REPLACE FUNCTION public.renovation_confirm_todos()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH last AS (SELECT DISTINCT ON (r.project_id) r.project_id,r.status,r.requested_by,p.store_id,p.created_by
   FROM renovation_confirm_requests r JOIN renovation_projects p ON p.id=r.project_id
   WHERE p.state='draft' AND _reno_access(p.store_id,p.created_by) ORDER BY r.project_id,r.requested_at DESC)
 SELECT jsonb_build_object(
  'wait',coalesce(jsonb_agg(project_id) FILTER (WHERE status='pending'),'[]'::jsonb),
  'back',coalesce(jsonb_agg(project_id) FILTER (WHERE status='rejected' AND requested_by=auth.uid()),'[]'::jsonb),
  'for_me',count(*) FILTER (WHERE status='pending' AND _reno_access(store_id,created_by,true))) FROM last;
$$;
REVOKE ALL ON FUNCTION public.renovation_confirm_request_view(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.renovation_confirm_request(uuid,integer,text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.renovation_confirm_todos() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_confirm_request_view(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.renovation_confirm_request(uuid,integer,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.renovation_confirm_todos() TO authenticated;
COMMIT;

-- 检查（应看到 4 行）：
SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('renovation_confirm_request','renovation_confirm_request_view','renovation_confirm_todos','_reno_confirm_request_sync') ORDER BY 1;
