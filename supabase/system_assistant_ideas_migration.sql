-- system_assistant_ideas_migration.sql  (2026-12-25)
-- 小猫助手：除了「系统修改」，员工也可以提建议（产品、服务、流程等），进同一个清单，用 kind 分开。
-- 依赖：system_assistant_migration.sql（那个文件重跑后，这个也要重跑）。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.system_requests ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'fix';
ALTER TABLE public.system_requests DROP CONSTRAINT IF EXISTS system_requests_kind_check;
ALTER TABLE public.system_requests ADD CONSTRAINT system_requests_kind_check CHECK(kind IN ('fix','idea'));
-- 旧的五个参数版本要删掉，否则网页调用时分不清是哪一个
DROP FUNCTION IF EXISTS public.system_request_submit(text,text,text,text,bigint);
CREATE OR REPLACE FUNCTION public.system_request_submit(p_page text,p_title text,p_detail text,p_wanted text DEFAULT '',p_same bigint DEFAULT NULL,p_kind text DEFAULT 'fix')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; r bigint; t text:=btrim(coalesce(p_title,'')); d text:=btrim(coalesce(p_detail,'')); w text:=btrim(coalesce(p_wanted,''));
BEGIN
 me:=_assistant_me();
 IF p_kind IS NULL OR p_kind NOT IN ('fix','idea') THEN RAISE EXCEPTION '类型不对'; END IF;
 IF t='' OR d='' THEN RAISE EXCEPTION '请写清楚内容'; END IF;
 IF length(t)>80 OR length(d)>2000 OR length(w)>1000 THEN RAISE EXCEPTION '内容太长，请写短一点'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('system_request'||me.id::text));
 IF (SELECT count(*) FROM system_requests WHERE (created_by=me.id OR me.id=ANY(supporters)) AND updated_at>now()-interval '1 day')>=20 THEN RAISE EXCEPTION '今天提得太多了，请明天再提'; END IF;
 IF p_same IS NOT NULL THEN
  UPDATE system_requests SET supporters=CASE WHEN me.id=ANY(supporters) OR created_by=me.id THEN supporters ELSE supporters||me.id END,
   detail=left(detail||E'\n\n又有人提：'||d||CASE WHEN w<>'' THEN E'\n希望：'||w ELSE '' END,8000),updated_at=now()
   WHERE id=p_same AND kind=p_kind AND status IN ('new','doing') RETURNING id INTO r;
 END IF;
 IF r IS NULL THEN
  INSERT INTO system_requests(created_by,page,title,detail,wanted,kind) VALUES(me.id,left(coalesce(p_page,''),60),t,d,w,p_kind) RETURNING id INTO r;
  PERFORM _push_send((SELECT array_agg(id) FROM profiles WHERE active AND role::text IN ('general_manager','admin','superadmin')),CASE p_kind WHEN 'idea' THEN '🐱 员工提了新建议' ELSE '🐱 新的系统修改单' END,t,'/portal/staff.html?assistant=requests','system-request-'||r);
 END IF;
 RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.system_request_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; boss boolean;
BEGIN
 me:=_assistant_me(); boss:=coalesce(auth_user_level(),0)>=4;
 RETURN jsonb_build_object('manage',boss,'rows',coalesce((SELECT jsonb_agg(x ORDER BY x.open DESC,x.created_at DESC) FROM (
  SELECT r.id,r.kind,r.created_at,r.page,r.title,r.detail,r.wanted,r.status,r.reply,r.status IN ('new','doing') AS open,1+cardinality(r.supporters) AS people,CASE WHEN boss THEN p.name END AS by_name
  FROM system_requests r LEFT JOIN profiles p ON p.id=r.created_by WHERE boss OR r.created_by=me.id OR me.id=ANY(r.supporters) ORDER BY (r.status IN ('new','doing')) DESC,r.created_at DESC LIMIT 100) x),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.system_request_update(p_id bigint,p_status text,p_reply text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r system_requests%ROWTYPE; old text;
BEGIN
 PERFORM _assistant_me();
 IF coalesce(auth_user_level(),0)<4 THEN RAISE EXCEPTION '只有总经理或管理员可以处理修改单' USING ERRCODE='42501'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('new','doing','done','rejected') THEN RAISE EXCEPTION '状态不对'; END IF;
 IF length(coalesce(p_reply,''))>500 THEN RAISE EXCEPTION '回复请控制在 500 字以内'; END IF;
 SELECT status INTO old FROM system_requests WHERE id=p_id FOR UPDATE;
 IF old IS NULL THEN RAISE EXCEPTION '找不到这张修改单'; END IF;
 UPDATE system_requests SET status=p_status,reply=btrim(coalesce(p_reply,'')),updated_at=now() WHERE id=p_id RETURNING * INTO r;
 IF p_status<>old AND p_status IN ('done','rejected') THEN
  PERFORM _push_send(r.supporters||r.created_by,CASE p_status WHEN 'done' THEN '🐱 你提的事情处理好了' ELSE '🐱 你提的事情有回复' END,r.title,'/portal/staff.html?assistant=requests','system-request-'||r.id);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.system_request_submit(text,text,text,text,bigint,text),public.system_request_list(),public.system_request_update(bigint,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.system_request_submit(text,text,text,text,bigint,text),public.system_request_list(),public.system_request_update(bigint,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
