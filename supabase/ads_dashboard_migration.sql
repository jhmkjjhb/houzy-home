-- 广告看板：Google / Facebook / 小红书的每日广告数据、改动记录、广告来源码和真实客户登记。
-- 与订单、合同、客户表完全分开，不改动任何现有表。可重复执行。
-- 谁能看：店长、区域经理（只能看，_ads_level() 2、3）；总经理、管理员、超级管理员（能看能改，>= 4）。店员和其他角色读不到。
-- 谁能写：
--   ads_ingest     各平台的每日同步脚本，凭看板里生成的同步密钥（库里只存密钥的哈希）
--   ads_touch_log  官网：客户从广告进来并点 WhatsApp 时，记一个随机来源码（不含姓名、电话）
BEGIN;
CREATE OR REPLACE FUNCTION public._ads_level()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT CASE role WHEN 'store_manager' THEN 2 WHEN 'regional_manager' THEN 3 WHEN 'general_manager' THEN 4 WHEN 'admin' THEN 4 WHEN 'superadmin' THEN 5 ELSE 0 END
  FROM profiles WHERE id=auth.uid() AND active=true),0);
$$;
REVOKE ALL ON FUNCTION public._ads_level() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._ads_level() TO authenticated;

CREATE TABLE IF NOT EXISTS public.ads_platforms(
 platform text PRIMARY KEY CHECK(platform IN ('google','meta','xhs')),
 currency text NOT NULL DEFAULT 'CNY' CHECK(currency ~ '^[A-Z]{3}$'),
 token_hash text,               -- 同步密钥的 sha256；明文只在生成那一刻显示一次
 token_made_at timestamptz,
 last_sync_at timestamptz,
 last_status text CHECK(last_status IN ('ok','partial')),
 last_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
 last_day date,
 rule jsonb                      -- 判断标准（该平台货币）：win 以下有用，stop 以上该停，max 花满仍没转化该停；空 = 还没定
);
INSERT INTO public.ads_platforms(platform,currency) VALUES('google','CNY'),('meta','MYR'),('xhs','CNY') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ads_daily(
 platform text NOT NULL REFERENCES public.ads_platforms(platform),
 level text NOT NULL CHECK(level IN ('campaign','adgroup','keyword','search_term','ad')),
 day date NOT NULL,
 key text NOT NULL CHECK(length(key) BETWEEN 1 AND 400),
 campaign_id text NOT NULL DEFAULT '', campaign text NOT NULL DEFAULT '',
 adgroup_id text NOT NULL DEFAULT '', adgroup text NOT NULL DEFAULT '',
 name text NOT NULL DEFAULT '',      -- 广告词、搜索词或广告的名字
 match text NOT NULL DEFAULT '',     -- EXACT / PHRASE / BROAD / AI_MAX
 status text NOT NULL DEFAULT '',    -- ENABLED / PAUSED / LIMITED / ADDED / EXCLUDED ...
 impressions integer NOT NULL DEFAULT 0 CHECK(impressions>=0),
 clicks integer NOT NULL DEFAULT 0 CHECK(clicks>=0),
 cost numeric(12,2) NOT NULL DEFAULT 0 CHECK(cost>=0),
 conversions numeric(10,2) NOT NULL DEFAULT 0 CHECK(conversions>=0),
 extra jsonb NOT NULL DEFAULT '{}'::jsonb,  -- 广告系列：预算、展示份额
 PRIMARY KEY(platform,level,day,key)
);
CREATE INDEX IF NOT EXISTS ads_daily_day_idx ON public.ads_daily(day,level);

CREATE TABLE IF NOT EXISTS public.ads_changes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 platform text NOT NULL REFERENCES public.ads_platforms(platform),
 key text UNIQUE,                -- 自动读到的改动用它去重；手工记的为空
 day date NOT NULL,
 summary text NOT NULL CHECK(length(trim(summary)) BETWEEN 1 AND 300),
 origin text NOT NULL DEFAULT 'manual' CHECK(origin IN ('auto','manual')),
 created_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);

-- 来源码：click = 官网自动生成，一次点击一个；ad = 手工给某条 Facebook / 小红书广告定的固定码
CREATE TABLE IF NOT EXISTS public.ads_touches(
 code text PRIMARY KEY CHECK(code ~ '^[A-Z0-9]{3,10}$'),
 kind text NOT NULL DEFAULT 'click' CHECK(kind IN ('click','ad')),
 platform text NOT NULL REFERENCES public.ads_platforms(platform),
 at timestamptz NOT NULL DEFAULT now(),
 click_id text,                  -- gclid，只用来向 Google 查是哪个广告词
 page text,
 campaign_id text, campaign text, adgroup_id text, adgroup text, keyword text,
 mapped_at timestamptz
);
CREATE INDEX IF NOT EXISTS ads_touches_click_idx ON public.ads_touches(click_id) WHERE click_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ads_touches_at_idx ON public.ads_touches(at);

-- 真实客户：在 WhatsApp 真的发来消息的人，由员工或跟踪任务登记
CREATE TABLE IF NOT EXISTS public.ads_leads(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 day date NOT NULL,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 60),
 code text REFERENCES public.ads_touches(code) ON DELETE SET NULL,
 platform text REFERENCES public.ads_platforms(platform),   -- 没有来源码时，客户自己说的平台；空 = 未知来源
 stage text NOT NULL DEFAULT 'inquiry',
 amount numeric(12,2) CHECK(amount>=0),
 currency text NOT NULL DEFAULT 'MYR' CHECK(currency IN ('MYR','SGD','CNY')),
 note text CHECK(length(note)<=300),
 created_by uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ads_leads DROP CONSTRAINT IF EXISTS ads_leads_stage_check;
ALTER TABLE public.ads_leads ADD CONSTRAINT ads_leads_stage_check CHECK(stage IN ('inquiry','visited','quoted','won','invalid'));
ALTER TABLE public.ads_changes ADD COLUMN IF NOT EXISTS campaign text CHECK(length(campaign)<=200);  -- 改的是哪个广告系列；空 = 整个账户

-- 分项数据。按天：hour 时段 / device 设备 / geo 地区 / age 年龄 / gender 性别 / landing 落地页 / ad 广告文案
-- 只留最新一份（day = 读取日，内容是最近 30 天）：quality 质量得分 / auction 同行竞价 / negative 已有否定词
CREATE TABLE IF NOT EXISTS public.ads_breakdown(
 platform text NOT NULL REFERENCES public.ads_platforms(platform),
 kind text NOT NULL CHECK(kind IN ('hour','device','geo','age','gender','landing','ad','quality','auction','negative')),
 day date NOT NULL,
 campaign_id text NOT NULL DEFAULT '',
 key text NOT NULL CHECK(length(key) BETWEEN 1 AND 400),
 impressions integer NOT NULL DEFAULT 0 CHECK(impressions>=0),
 clicks integer NOT NULL DEFAULT 0 CHECK(clicks>=0),
 cost numeric(12,2) NOT NULL DEFAULT 0 CHECK(cost>=0),
 conversions numeric(10,2) NOT NULL DEFAULT 0 CHECK(conversions>=0),
 extra jsonb NOT NULL DEFAULT '{}'::jsonb,
 PRIMARY KEY(platform,kind,day,campaign_id,key)
);

-- 「今天该做什么」里哪一条已经做了、哪一条先不管，免得天天重复提醒
CREATE TABLE IF NOT EXISTS public.ads_todo(
 key text PRIMARY KEY CHECK(length(key) BETWEEN 1 AND 300),
 state text NOT NULL CHECK(state IN ('done','skip')),
 until date NOT NULL,
 created_by uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ads_platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_touches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_breakdown ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_todo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ads_platforms,public.ads_daily,public.ads_changes,public.ads_touches,public.ads_leads,public.ads_breakdown,public.ads_todo FROM anon,authenticated;
-- 看板通过 ads_report() 读数据；直接读写只开放手工登记的部分
GRANT SELECT,INSERT,DELETE ON public.ads_changes TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ads_leads TO authenticated;
GRANT SELECT ON public.ads_touches TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ads_todo TO authenticated;
DROP POLICY IF EXISTS ads_changes_read ON public.ads_changes;
CREATE POLICY ads_changes_read ON public.ads_changes FOR SELECT TO authenticated USING(public._ads_level()>=4);
DROP POLICY IF EXISTS ads_changes_add ON public.ads_changes;
CREATE POLICY ads_changes_add ON public.ads_changes FOR INSERT TO authenticated WITH CHECK(public._ads_level()>=4 AND origin='manual' AND key IS NULL);
DROP POLICY IF EXISTS ads_changes_drop ON public.ads_changes;
CREATE POLICY ads_changes_drop ON public.ads_changes FOR DELETE TO authenticated USING(public._ads_level()>=4 AND origin='manual');
DROP POLICY IF EXISTS ads_leads_all ON public.ads_leads;
CREATE POLICY ads_leads_all ON public.ads_leads FOR ALL TO authenticated USING(public._ads_level()>=4) WITH CHECK(public._ads_level()>=4);
DROP POLICY IF EXISTS ads_todo_all ON public.ads_todo;
CREATE POLICY ads_todo_all ON public.ads_todo TO authenticated USING(public._ads_level()>=4) WITH CHECK(public._ads_level()>=4);
DROP POLICY IF EXISTS ads_touches_read ON public.ads_touches;
CREATE POLICY ads_touches_read ON public.ads_touches FOR SELECT TO authenticated USING(public._ads_level()>=4);

-- 生成（或更换）某个平台的同步密钥。旧密钥立刻失效。
CREATE OR REPLACE FUNCTION public.ads_new_token(p_platform text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
BEGIN
 IF public._ads_level()<4 THEN RAISE EXCEPTION '只有总经理或管理员可以生成同步密钥'; END IF;
 UPDATE ads_platforms SET token_hash=encode(sha256(convert_to(t,'UTF8')),'hex'),token_made_at=now() WHERE platform=p_platform;
 IF NOT FOUND THEN RAISE EXCEPTION '没有这个平台'; END IF;
 RETURN t;
END;$$;
REVOKE ALL ON FUNCTION public.ads_new_token(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ads_new_token(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ads_rule_save(p_platform text,p_win numeric,p_stop numeric,p_max numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF public._ads_level()<4 THEN RAISE EXCEPTION '只有总经理或管理员可以改判断标准'; END IF;
 IF p_win IS NULL OR p_stop IS NULL OR p_max IS NULL OR p_win<=0 OR p_stop<p_win OR p_max<=0 THEN RAISE EXCEPTION '标准无效：该停的金额不能低于有用的金额'; END IF;
 UPDATE ads_platforms SET rule=jsonb_build_object('win',p_win,'stop',p_stop,'max',p_max) WHERE platform=p_platform;
END;$$;
REVOKE ALL ON FUNCTION public.ads_rule_save(text,numeric,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ads_rule_save(text,numeric,numeric,numeric) TO authenticated;

-- 每日同步。同一段日期重发会整段替换，所以 Google 事后补算的转化会自动更正，不会重复累加。
-- p_data: {from,to,currency,levels:{campaign:[..],keyword:[..]..},changes:[..],clicks:[..],errors:[..]}
CREATE OR REPLACE FUNCTION public.ads_ingest(p_token text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE pf ads_platforms%ROWTYPE; d1 date; d2 date; lv text; n integer; total integer:=0; mapped integer:=0;
BEGIN
 IF length(coalesce(p_token,''))<>64 THEN RAISE EXCEPTION '同步密钥无效'; END IF;
 SELECT * INTO pf FROM ads_platforms WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') FOR UPDATE;
 IF pf.platform IS NULL THEN RAISE EXCEPTION '同步密钥无效'; END IF;
 IF p_data->>'ping'='1' THEN RETURN jsonb_build_object('ok',true,'platform',pf.platform,'last_day',pf.last_day); END IF;
 d1:=(p_data->>'from')::date; d2:=(p_data->>'to')::date;
 IF d1 IS NULL OR d2 IS NULL OR d2<d1 OR d2-d1>100 OR d2>current_date+1 THEN RAISE EXCEPTION '日期范围无效'; END IF;
 IF length(p_data::text)>8000000 THEN RAISE EXCEPTION '一次同步的数据太多'; END IF;
 FOR lv IN SELECT jsonb_object_keys(coalesce(p_data->'levels','{}'::jsonb)) LOOP
  IF lv NOT IN ('campaign','adgroup','keyword','search_term','ad') THEN RAISE EXCEPTION '数据层级无效'; END IF;
  DELETE FROM ads_daily WHERE platform=pf.platform AND level=lv AND day BETWEEN d1 AND d2;
  INSERT INTO ads_daily(platform,level,day,key,campaign_id,campaign,adgroup_id,adgroup,name,match,status,impressions,clicks,cost,conversions,extra)
   SELECT pf.platform,lv,r.day,left(r.key,400),coalesce(max(r.campaign_id),''),left(coalesce(max(r.campaign),''),200),coalesce(max(r.adgroup_id),''),left(coalesce(max(r.adgroup),''),200),
    left(coalesce(max(r.name),''),300),coalesce(max(r.match),''),coalesce(max(r.status),''),sum(coalesce(r.impressions,0)),sum(coalesce(r.clicks,0)),sum(coalesce(r.cost,0)),sum(coalesce(r.conversions,0)),
    coalesce((array_agg(r.extra) FILTER(WHERE r.extra IS NOT NULL))[1],'{}'::jsonb)
   FROM jsonb_to_recordset(p_data->'levels'->lv) r(day date,key text,campaign_id text,campaign text,adgroup_id text,adgroup text,name text,match text,status text,impressions integer,clicks integer,cost numeric,conversions numeric,extra jsonb)
   WHERE r.day BETWEEN d1 AND d2 AND coalesce(r.key,'')<>'' GROUP BY r.day,left(r.key,400);
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
 END LOOP;
 -- 分项：按天的整段替换；快照类只留这一次的。没送来的分项保留旧数据
 FOR lv IN SELECT jsonb_object_keys(coalesce(p_data->'breakdown','{}'::jsonb)) LOOP
  IF lv IN ('quality','auction','negative') THEN DELETE FROM ads_breakdown WHERE platform=pf.platform AND kind=lv;
  ELSIF lv IN ('hour','device','geo','age','gender','landing','ad') THEN DELETE FROM ads_breakdown WHERE platform=pf.platform AND kind=lv AND day BETWEEN d1 AND d2;
  ELSE RAISE EXCEPTION '数据分项无效'; END IF;
  INSERT INTO ads_breakdown(platform,kind,day,campaign_id,key,impressions,clicks,cost,conversions,extra)
   SELECT pf.platform,lv,r.day,coalesce(r.campaign_id,''),left(r.key,400),sum(coalesce(r.impressions,0)),sum(coalesce(r.clicks,0)),sum(coalesce(r.cost,0)),sum(coalesce(r.conversions,0)),
    coalesce((array_agg(r.extra) FILTER(WHERE r.extra IS NOT NULL))[1],'{}'::jsonb)
   FROM jsonb_to_recordset(p_data->'breakdown'->lv) r(day date,campaign_id text,key text,impressions integer,clicks integer,cost numeric,conversions numeric,extra jsonb)
   WHERE r.day BETWEEN d1 AND d2 AND coalesce(r.key,'')<>'' GROUP BY r.day,coalesce(r.campaign_id,''),left(r.key,400);
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
 END LOOP;
 INSERT INTO ads_changes(platform,key,day,summary,campaign,origin)
  SELECT pf.platform,pf.platform||':'||left(c.key,300),c.day,left(c.summary,300),nullif(left(c.campaign,200),''),'auto' FROM jsonb_to_recordset(coalesce(p_data->'changes','[]'::jsonb)) c(key text,day date,summary text,campaign text)
  WHERE coalesce(c.key,'')<>'' AND c.day IS NOT NULL AND trim(coalesce(c.summary,''))<>'' ON CONFLICT(key) DO NOTHING;
 -- 平台告诉我们每个点击属于哪个广告词；只更新官网记过来源码的那些点击，其他的不保存
 UPDATE ads_touches t SET campaign_id=k.campaign_id,campaign=left(k.campaign,200),adgroup_id=k.adgroup_id,adgroup=left(k.adgroup,200),keyword=left(k.keyword,300),mapped_at=now()
  FROM (SELECT DISTINCT ON(click_id) * FROM jsonb_to_recordset(coalesce(p_data->'clicks','[]'::jsonb)) x(click_id text,campaign_id text,campaign text,adgroup_id text,adgroup text,keyword text)) k
  WHERE t.click_id=k.click_id AND t.platform=pf.platform;
 GET DIAGNOSTICS mapped=ROW_COUNT;
 DELETE FROM ads_touches t WHERE t.kind='click' AND t.at<now()-interval '180 days' AND NOT EXISTS(SELECT 1 FROM ads_leads l WHERE l.code=t.code);
 UPDATE ads_platforms SET last_sync_at=now(),last_day=greatest(last_day,d2),
  last_errors=coalesce(p_data->'errors','[]'::jsonb),last_status=CASE WHEN jsonb_array_length(coalesce(p_data->'errors','[]'::jsonb))=0 THEN 'ok' ELSE 'partial' END,
  currency=CASE WHEN p_data->>'currency' ~ '^[A-Z]{3}$' THEN p_data->>'currency' ELSE currency END WHERE platform=pf.platform;
 RETURN jsonb_build_object('ok',true,'rows',total,'mapped',mapped);
END;$$;
REVOKE ALL ON FUNCTION public.ads_ingest(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ads_ingest(text,jsonb) TO anon,authenticated;

-- 官网调用：只收格式正确的随机码；一小时超过 300 条就不再记，防止被刷。
CREATE OR REPLACE FUNCTION public.ads_touch_log(p_data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c text:=p_data->>'code'; pf text:=p_data->>'platform'; cid text:=p_data->>'click_id';
BEGIN
 IF c IS NULL OR c !~ '^[A-HJ-NP-Z2-9]{6}$' OR pf IS NULL OR pf NOT IN ('google','meta','xhs') THEN RETURN; END IF;
 IF cid IS NOT NULL AND (length(cid)>300 OR cid !~ '^[A-Za-z0-9_.-]{10,}$') THEN cid:=NULL; END IF;
 IF (SELECT count(*) FROM ads_touches WHERE kind='click' AND at>now()-interval '1 hour')>=300 THEN RETURN; END IF;
 INSERT INTO ads_touches(code,platform,click_id,page,campaign,keyword) VALUES(c,pf,cid,left(p_data->>'page',120),nullif(left(trim(p_data->>'campaign'),200),''),nullif(left(trim(p_data->>'keyword'),300),'')) ON CONFLICT DO NOTHING;
END;$$;
REVOKE ALL ON FUNCTION public.ads_touch_log(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ads_touch_log(jsonb) TO anon,authenticated;

-- 给一条 Facebook / 小红书广告定固定来源码，写进广告的 WhatsApp 预设文字里。
CREATE OR REPLACE FUNCTION public.ads_code_add(p_platform text,p_code text,p_campaign text,p_ad text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF public._ads_level()<4 THEN RAISE EXCEPTION '只有总经理或管理员可以登记广告码'; END IF;
 IF coalesce(upper(trim(p_code)),'') !~ '^[A-Z0-9]{3,10}$' THEN RAISE EXCEPTION '广告码只能用 3 到 10 个英文字母或数字'; END IF;
 IF trim(coalesce(p_ad,''))='' THEN RAISE EXCEPTION '请写广告名字'; END IF;
 IF EXISTS(SELECT 1 FROM ads_touches WHERE code=upper(trim(p_code))) THEN RAISE EXCEPTION '这个广告码已经用过了'; END IF;
 INSERT INTO ads_touches(code,kind,platform,campaign,adgroup,keyword,mapped_at) VALUES(upper(trim(p_code)),'ad',p_platform,left(trim(p_campaign),200),'',left(trim(p_ad),300),now());
END;$$;
REVOKE ALL ON FUNCTION public.ads_code_add(text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ads_code_add(text,text,text,text) TO authenticated;

-- 看板一次读完：本期、上期（等长）、每日走势、改动、真实客户。
CREATE OR REPLACE FUNCTION public.ads_report(p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p1 date:=p_from-(p_to-p_from+1); lvl integer:=public._ads_level(); boss boolean:=lvl>=4;
BEGIN
 IF lvl<2 THEN RAISE EXCEPTION '广告看板仅限店长以上查看'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>180 THEN RAISE EXCEPTION '日期范围无效'; END IF;
 RETURN jsonb_build_object('from',p_from,'to',p_to,'prev_from',p1,'can_edit',boss,
  'platforms',(SELECT jsonb_agg(jsonb_build_object('platform',platform,'currency',currency,'has_token',token_hash IS NOT NULL,'last_sync_at',last_sync_at,'last_status',last_status,'last_errors',last_errors,'last_day',last_day,'rule',rule,
    'first_day',(SELECT min(day) FROM ads_daily d WHERE d.platform=a.platform)) ORDER BY platform) FROM ads_platforms a),
  'daily',(SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') FROM (SELECT platform,day,sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions
    FROM ads_daily WHERE level='campaign' AND day BETWEEN p1 AND p_to GROUP BY platform,day) x),
  'items',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT platform,level,key,
     (array_agg(campaign_id ORDER BY day DESC))[1] campaign_id,(array_agg(campaign ORDER BY day DESC))[1] campaign,(array_agg(adgroup_id ORDER BY day DESC))[1] adgroup_id,(array_agg(adgroup ORDER BY day DESC))[1] adgroup,
     (array_agg(name ORDER BY day DESC))[1] AS name,(array_agg(match ORDER BY day DESC))[1] AS match,(array_agg(status ORDER BY day DESC))[1] status,
     coalesce(sum(impressions) FILTER(WHERE day>=p_from),0) impressions,coalesce(sum(clicks) FILTER(WHERE day>=p_from),0) clicks,coalesce(sum(cost) FILTER(WHERE day>=p_from),0) cost,coalesce(sum(conversions) FILTER(WHERE day>=p_from),0) conversions,
     coalesce(sum(clicks) FILTER(WHERE day<p_from),0) p_clicks,coalesce(sum(cost) FILTER(WHERE day<p_from),0) p_cost,coalesce(sum(conversions) FILTER(WHERE day<p_from),0) p_conversions,
     (array_agg(extra->'budget' ORDER BY day DESC) FILTER(WHERE extra ? 'budget'))[1] budget,
     sum((extra->>'eligible')::numeric) FILTER(WHERE day>=p_from) eligible,
     sum((extra->>'eligible')::numeric*(extra->>'lost_budget')::numeric) FILTER(WHERE day>=p_from) lost_budget,
     sum((extra->>'eligible')::numeric*(extra->>'lost_rank')::numeric) FILTER(WHERE day>=p_from) lost_rank,
     sum(impressions) FILTER(WHERE day>=p_from AND extra ? 'eligible') share_impressions
    FROM ads_daily WHERE day BETWEEN p1 AND p_to GROUP BY platform,level,key) x),
  -- 分项：时段按「星期~小时」合计，其他按项目合计；span 是数据真正覆盖的日期
  'breakdown',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT platform,kind,campaign_id,CASE WHEN kind='hour' THEN extract(dow FROM day)::int||'~'||key ELSE key END AS key,
     sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions,(array_agg(extra ORDER BY day DESC))[1] extra
    FROM ads_breakdown WHERE kind IN ('quality','auction','negative') OR day BETWEEN p_from AND p_to GROUP BY 1,2,3,4) x),
  'spans',(SELECT coalesce(jsonb_object_agg(k,jsonb_build_object('from',f,'to',t)),'{}') FROM (SELECT platform||':'||kind k,CASE WHEN kind IN ('quality','auction','negative') THEN max(day)-30 ELSE min(day) END f,CASE WHEN kind IN ('quality','auction','negative') THEN max(day)-1 ELSE max(day) END t
    FROM ads_breakdown WHERE kind IN ('quality','auction','negative') OR day BETWEEN p_from AND p_to GROUP BY platform,kind) z),
  -- 最近 60 天每个广告组每天的数：算改动前后、预算进度和预算试算
  'history',(SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') FROM (SELECT platform,day,campaign_id,campaign,adgroup_id,adgroup,sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions
    FROM ads_daily WHERE level='adgroup' AND day BETWEEN p_to-59 AND p_to GROUP BY 1,2,3,4,5,6) x),
  'todo',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',key,'state',state,'until',until)),'[]') FROM ads_todo WHERE until>=current_date),
  'changes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'platform',platform,'day',day,'summary',summary,'campaign',campaign,'origin',origin) ORDER BY day DESC,created_at DESC),'[]') FROM ads_changes WHERE day BETWEEN least(p1,p_to-59) AND p_to),
  -- 店长和区域经理只拿到计数要用的部分：没有称呼、来源码、金额和备注
  'leads',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',CASE WHEN boss THEN l.id END,'day',l.day,'name',CASE WHEN boss THEN l.name END,'code',CASE WHEN boss THEN l.code WHEN l.code IS NOT NULL THEN 'x' END,'stage',l.stage,'amount',CASE WHEN boss THEN l.amount END,'currency',l.currency,'note',CASE WHEN boss THEN l.note END,
     'platform',coalesce(t.platform,l.platform),'campaign_id',t.campaign_id,'campaign',t.campaign,'adgroup_id',t.adgroup_id,'adgroup',t.adgroup,'keyword',t.keyword,'mapped',t.mapped_at IS NOT NULL) ORDER BY l.day DESC,l.created_at DESC),'[]')
     FROM ads_leads l LEFT JOIN ads_touches t ON t.code=l.code WHERE l.day BETWEEN least(p1,p_to-59) AND p_to),
  'touches',(SELECT jsonb_build_object('first',min(at)::date,'count',count(*) FILTER(WHERE (at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN p_from AND p_to),
     'mapped',count(*) FILTER(WHERE mapped_at IS NOT NULL AND (at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN p_from AND p_to)) FROM ads_touches WHERE kind='click'),
  'codes',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'platform',platform,'campaign',campaign,'ad',keyword) ORDER BY at DESC),'[]') FROM ads_touches WHERE kind='ad'));
END;$$;
REVOKE ALL ON FUNCTION public.ads_report(date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ads_report(date,date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
