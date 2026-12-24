-- system_assistant_migration.sql  (2026-12-25)
-- 后台「小猫助手」：员工问系统怎么用（云端函数 houzy-assistant 回答），觉得不好用的地方整理成修改单，总经理 / 管理员看清单。
-- · assistant_usage：每人每天、全公司每月的次数上限（每次提问要花 API 费用）
-- · assistant_questions：问过的问题（姓名、电话、地址已遮住），用来看哪里答不好；保留 90 天
-- · system_requests：修改单。员工只看得到自己提的；总经理 / 管理员看全部并改状态
-- · assistant_manual：系统说明书（公司内部流程，不放公开仓库），只有云端函数读得到
-- 四张表都不能从网页直接读写，只走下面的函数。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
CREATE TABLE IF NOT EXISTS public.assistant_usage(day date NOT NULL,user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,n integer NOT NULL DEFAULT 0,PRIMARY KEY(day,user_id));
CREATE TABLE IF NOT EXISTS public.assistant_questions(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now(),role text,page text,question text NOT NULL,known boolean,tokens_in integer,tokens_cached integer,tokens_out integer);
CREATE TABLE IF NOT EXISTS public.system_requests(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,page text NOT NULL DEFAULT '',title text NOT NULL,detail text NOT NULL,wanted text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','doing','done','rejected')),reply text NOT NULL DEFAULT '',supporters uuid[] NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS public.assistant_manual(id integer PRIMARY KEY DEFAULT 1 CHECK(id=1),body text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.assistant_manual ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assistant_manual,public.assistant_usage,public.assistant_questions,public.system_requests FROM anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.assistant_questions TO service_role;
GRANT SELECT ON public.assistant_manual,public.system_requests TO service_role;

-- 内部在职员工；工厂、物流、客户不行
CREATE OR REPLACE FUNCTION public._assistant_me()
RETURNS public.profiles LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE;
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active;
 IF me.id IS NULL OR me.role::text IN ('supplier','logistics','customer') THEN RAISE EXCEPTION '只有在职员工可以使用小猫助手' USING ERRCODE='42501'; END IF;
 RETURN me;
END $$;
REVOKE ALL ON FUNCTION public._assistant_me() FROM PUBLIC,anon,authenticated;

-- 提问前先扣一次。每人每天 60 次，全公司每月 2000 次
CREATE OR REPLACE FUNCTION public.assistant_take()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; d date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; mine integer;
BEGIN
 me:=_assistant_me();
 DELETE FROM assistant_questions WHERE created_at<now()-interval '90 days';
 IF (SELECT coalesce(sum(n),0) FROM assistant_usage WHERE day>=date_trunc('month',d)::date)>=2000 THEN RETURN 'month'; END IF;
 INSERT INTO assistant_usage(day,user_id,n) VALUES(d,me.id,1) ON CONFLICT(day,user_id) DO UPDATE SET n=assistant_usage.n+1 WHERE assistant_usage.n<60 RETURNING n INTO mine;
 RETURN CASE WHEN mine IS NULL THEN 'day' ELSE 'ok' END;
END $$;

-- 提交修改单；p_same 是已有的同一个问题，就加进那一条
CREATE OR REPLACE FUNCTION public.system_request_submit(p_page text,p_title text,p_detail text,p_wanted text DEFAULT '',p_same bigint DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; r bigint; t text:=btrim(coalesce(p_title,'')); d text:=btrim(coalesce(p_detail,'')); w text:=btrim(coalesce(p_wanted,''));
BEGIN
 me:=_assistant_me();
 IF t='' OR d='' THEN RAISE EXCEPTION '请写清楚是什么问题'; END IF;
 IF length(t)>80 OR length(d)>2000 OR length(w)>1000 THEN RAISE EXCEPTION '内容太长，请写短一点'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('system_request'||me.id::text));
 IF (SELECT count(*) FROM system_requests WHERE (created_by=me.id OR me.id=ANY(supporters)) AND updated_at>now()-interval '1 day')>=20 THEN RAISE EXCEPTION '今天提得太多了，请明天再提'; END IF;
 IF p_same IS NOT NULL THEN
  UPDATE system_requests SET supporters=CASE WHEN me.id=ANY(supporters) OR created_by=me.id THEN supporters ELSE supporters||me.id END,
   detail=left(detail||E'\n\n又有人提：'||d||CASE WHEN w<>'' THEN E'\n希望：'||w ELSE '' END,8000),updated_at=now()
   WHERE id=p_same AND status IN ('new','doing') RETURNING id INTO r;
 END IF;
 IF r IS NULL THEN
  INSERT INTO system_requests(created_by,page,title,detail,wanted) VALUES(me.id,left(coalesce(p_page,''),60),t,d,w) RETURNING id INTO r;
  PERFORM _push_send((SELECT array_agg(id) FROM profiles WHERE active AND role::text IN ('general_manager','admin','superadmin')),'🐱 新的系统修改单',t,'/portal/staff.html?assistant=requests','system-request-'||r);
 END IF;
 RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.system_request_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles%ROWTYPE; boss boolean;
BEGIN
 me:=_assistant_me(); boss:=coalesce(auth_user_level(),0)>=4;
 RETURN jsonb_build_object('manage',boss,'rows',coalesce((SELECT jsonb_agg(x ORDER BY x.open DESC,x.created_at DESC) FROM (
  SELECT r.id,r.created_at,r.page,r.title,r.detail,r.wanted,r.status,r.reply,r.status IN ('new','doing') AS open,1+cardinality(r.supporters) AS people,CASE WHEN boss THEN p.name END AS by_name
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
  PERFORM _push_send(r.supporters||r.created_by,CASE p_status WHEN 'done' THEN '🐱 你提的地方改好了' ELSE '🐱 你提的修改单有回复' END,r.title,'/portal/staff.html?assistant=requests','system-request-'||r.id);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.assistant_take(),public.system_request_submit(text,text,text,text,bigint),public.system_request_list(),public.system_request_update(bigint,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.assistant_take(),public.system_request_submit(text,text,text,text,bigint),public.system_request_list(),public.system_request_update(bigint,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
