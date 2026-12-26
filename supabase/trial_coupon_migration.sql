-- 体验券：官网申请、门店核销。和订单、合同、客户表完全分开，不改动任何现有表。可重复执行。
-- 谁能做什么：
--   客人（没登录）  trial_status 看还剩几套；trial_claim 申请一张券。读不到名单，也读不到别人的券码
--   店员以上        trial_find 用券码或电话找一张券；trial_redeem 核销
--   店长以上        trial_list 看名单；trial_void 作废一张还没用的券，名额会放回去
--   总经理以上      trial_new 新开一轮活动；trial_save 改名称、体验价、套餐、日期、数量，开始或停止活动
-- 每一轮活动是 trial_campaigns 的一行，有自己的券码开头、名额和名单。同一时间只有一轮可以开着。
-- 上限在 trial_claim 里锁住活动那一行再数，两个人同时申请也不会超过；核销是一句 UPDATE，同一张券只会成功一次。
-- 体验价、套餐、房型、日期没填齐，数据库不让活动开始。
BEGIN;
CREATE OR REPLACE FUNCTION public._trial_level()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT CASE role WHEN 'staff' THEN 1 WHEN 'store_manager' THEN 2 WHEN 'regional_manager' THEN 3 WHEN 'general_manager' THEN 4 WHEN 'admin' THEN 4 WHEN 'superadmin' THEN 5 ELSE 0 END
  FROM profiles WHERE id=auth.uid() AND active=true),0);
$$;

CREATE TABLE IF NOT EXISTS public.trial_campaigns(
 id text PRIMARY KEY CHECK(id ~ '^[a-z0-9]{3,20}$'),
 names jsonb NOT NULL CHECK(length(trim(names->>'zh-CN')) BETWEEN 1 AND 40 AND length(trim(names->>'en')) BETWEEN 1 AND 60), -- 中文和英文一定要有，其他语言没写就用这两个
 prefix text NOT NULL UNIQUE CHECK(prefix ~ '^[A-Z][A-Z0-9]{1,4}$'),                                                          -- 券码开头，每一轮不同
 quota integer NOT NULL CHECK(quota BETWEEN 1 AND 1000),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','open','closed')),
 package text CHECK(package IN ('s','h','f')),          -- s = Ready Home，h = Comfort Home，f = Dream Home
 prices jsonb NOT NULL DEFAULT '{}'::jsonb,             -- 房型和体验价（RM），例如 {"terrace": 12345}；没写的房型不能申请
 starts_on date, ends_on date,                          -- 可以申请的日期，马来西亚时间，两头都算
 valid_until date,                                      -- 最后核销日
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT trial_campaigns_dates CHECK(ends_on>=starts_on AND valid_until>=ends_on),
 CONSTRAINT trial_campaigns_ready CHECK(state<>'open' OR (package IS NOT NULL AND prices<>'{}'::jsonb AND starts_on IS NOT NULL AND ends_on IS NOT NULL AND valid_until IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS trial_campaigns_one_open ON public.trial_campaigns((true)) WHERE state='open';
CREATE TABLE IF NOT EXISTS public.trial_coupons(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign text NOT NULL REFERENCES public.trial_campaigns(id),
 code text NOT NULL UNIQUE,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 40),
 phone text NOT NULL CHECK(phone ~ '^[0-9]{8,15}$'),
 home text NOT NULL CHECK(home IN ('condo','terrace','villa')),
 package text NOT NULL, price numeric(12,2) NOT NULL,   -- 发券时的套餐和价钱；之后改活动，不影响已经发出的券
 valid_until date NOT NULL,
 state text NOT NULL DEFAULT 'issued' CHECK(state IN ('issued','redeemed','void')),
 issued_at timestamptz NOT NULL DEFAULT now(),
 redeemed_at timestamptz, redeemed_by uuid REFERENCES public.profiles(id),
 voided_at timestamptz, voided_by uuid REFERENCES public.profiles(id), void_reason text CHECK(length(void_reason)<=200)
);
CREATE UNIQUE INDEX IF NOT EXISTS trial_coupons_phone_idx ON public.trial_coupons(campaign,phone) WHERE state<>'void';
-- 挡住乱按和灌水：只记网络地址的哈希，一天后清掉
CREATE TABLE IF NOT EXISTS public.trial_attempts(src text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS trial_attempts_idx ON public.trial_attempts(src,at);

ALTER TABLE public.trial_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trial_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trial_attempts ENABLE ROW LEVEL SECURITY;
-- 三张表都不直接开放，只能走下面的函数
REVOKE ALL ON public.trial_campaigns,public.trial_coupons,public.trial_attempts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._trial_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date$$;
-- 券码：前缀加 8 个字，去掉容易看错的 0、1、I、O，约一万亿种
CREATE OR REPLACE FUNCTION public._trial_code(p_prefix text) RETURNS text LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE a text:='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea:=decode(left(replace(gen_random_uuid()::text,'-',''),8)||left(replace(gen_random_uuid()::text,'-',''),8),'hex'); s text:='';
BEGIN
 FOR i IN 0..7 LOOP s:=s||substr(a,get_byte(b,i)%32+1,1); END LOOP;
 RETURN p_prefix||'-'||left(s,4)||'-'||right(s,4);
END;$$;
-- 60123456789、0123456789、+60 12-345 6789 都存成 60123456789
CREATE OR REPLACE FUNCTION public._trial_phone(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN d ~ '^600[0-9]+$' THEN '60'||substr(d,4) WHEN d ~ '^0[0-9]+$' THEN '60'||substr(d,2) ELSE d END FROM (SELECT regexp_replace(coalesce(p,''),'[^0-9]','','g') d) x$$;
CREATE OR REPLACE FUNCTION public._trial_norm(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$SELECT regexp_replace(upper(coalesce(p,'')),'[^A-Z0-9]','','g')$$;
CREATE UNIQUE INDEX IF NOT EXISTS trial_coupons_norm_idx ON public.trial_coupons((replace(code,'-','')));

-- 官网不用知道是哪一轮：优先给正在开的，没有就给最近停掉的
CREATE OR REPLACE FUNCTION public.trial_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c trial_campaigns; n integer; s text;
BEGIN
 SELECT * INTO c FROM trial_campaigns WHERE state<>'draft' ORDER BY (state='open') DESC,updated_at DESC LIMIT 1;
 IF c.id IS NULL THEN RETURN jsonb_build_object('state','off'); END IF;
 SELECT count(*) INTO n FROM trial_coupons WHERE campaign=c.id AND state<>'void';
 s:=CASE WHEN c.state='closed' OR _trial_today()>c.ends_on THEN 'ended' WHEN _trial_today()<c.starts_on THEN 'soon' WHEN n>=c.quota THEN 'full' ELSE 'open' END;
 RETURN jsonb_build_object('id',c.id,'names',c.names,'state',s,'quota',c.quota,'left',greatest(c.quota-n,0),'package',c.package,'prices',c.prices,'starts_on',c.starts_on,'ends_on',c.ends_on,'valid_until',c.valid_until);
END;$$;

-- 不用报错来回答，这样「试过几次」才记得住。p_trap 是客人看不见的格子，只有机器人会填
CREATE OR REPLACE FUNCTION public.trial_claim(p_campaign text,p_name text,p_phone text,p_home text,p_trap text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c trial_campaigns; n integer; ph text:=_trial_phone(p_phone); nm text:=trim(regexp_replace(coalesce(p_name,''),'\s+',' ','g')); k trial_coupons; h json; v_src text;
BEGIN
 IF coalesce(p_trap,'')<>'' THEN RETURN jsonb_build_object('error','busy'); END IF;
 IF length(nm) NOT BETWEEN 1 AND 40 THEN RETURN jsonb_build_object('error','name'); END IF;
 IF ph !~ '^(60[0-9]{8,10}|65[0-9]{8}|[1-9][0-9]{9,14})$' THEN RETURN jsonb_build_object('error','phone'); END IF;
 BEGIN h:=nullif(current_setting('request.headers',true),'')::json; EXCEPTION WHEN others THEN h:=NULL; END;
 v_src:=encode(sha256(convert_to(coalesce(h->>'cf-connecting-ip',split_part(coalesce(h->>'x-forwarded-for',''),',',1)),'UTF8')),'hex');
 DELETE FROM trial_attempts WHERE at<now()-interval '1 day';
 SELECT count(*) INTO n FROM trial_attempts t WHERE t.src=v_src AND at>now()-interval '1 hour';
 IF n>=20 THEN RETURN jsonb_build_object('error','busy'); END IF;
 INSERT INTO trial_attempts(src) VALUES(v_src);
 SELECT * INTO c FROM trial_campaigns WHERE id=p_campaign FOR UPDATE;   -- 锁住活动，一次只发一张
 IF c.id IS NULL OR c.state<>'open' OR _trial_today() NOT BETWEEN c.starts_on AND c.ends_on THEN RETURN jsonb_build_object('error','closed'); END IF;
 IF p_home IS NULL OR NOT (c.prices ? p_home) THEN RETURN jsonb_build_object('error','home'); END IF;
 -- 不把旧券码还给只知道电话的人；客人弄丢了，门店用电话找得到
 IF EXISTS(SELECT 1 FROM trial_coupons WHERE campaign=c.id AND phone=ph AND state<>'void') THEN RETURN jsonb_build_object('error','again'); END IF;
 SELECT count(*) INTO n FROM trial_coupons WHERE campaign=c.id AND state<>'void';
 IF n>=c.quota THEN RETURN jsonb_build_object('error','full'); END IF;
 LOOP
  BEGIN
   INSERT INTO trial_coupons(campaign,code,name,phone,home,package,price,valid_until)
    VALUES(c.id,_trial_code(c.prefix),nm,ph,p_home,c.package,(c.prices->>p_home)::numeric,c.valid_until) RETURNING * INTO k;
   EXIT;
  EXCEPTION WHEN unique_violation THEN NULL; END;
 END LOOP;
 RETURN jsonb_build_object('id',c.id,'names',c.names,'code',k.code,'name',k.name,'home',k.home,'package',k.package,'price',k.price,'valid_until',k.valid_until,'left',c.quota-n-1);
END;$$;

CREATE OR REPLACE FUNCTION public._trial_row(k trial_coupons) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('campaign',k.campaign,'names',(SELECT names FROM trial_campaigns WHERE id=k.campaign),'code',k.code,'name',k.name,'phone',k.phone,'home',k.home,'package',k.package,'price',k.price,'valid_until',k.valid_until,'issued_at',k.issued_at,
  'state',CASE WHEN k.state='issued' AND k.valid_until<_trial_today() THEN 'expired' ELSE k.state END,'redeemed_at',k.redeemed_at,'redeemed_by',(SELECT name FROM profiles WHERE id=k.redeemed_by),'void_reason',k.void_reason)$$;

CREATE OR REPLACE FUNCTION public.trial_find(p_q text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF _trial_level()<1 THEN RETURN jsonb_build_object('error','login'); END IF;
 IF length(_trial_norm(p_q))<8 THEN RETURN jsonb_build_object('rows','[]'::jsonb); END IF;
 RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(_trial_row(k) ORDER BY k.issued_at DESC),'[]') FROM trial_coupons k WHERE replace(k.code,'-','')=_trial_norm(p_q) OR k.phone=_trial_phone(p_q)));
END;$$;

CREATE OR REPLACE FUNCTION public.trial_redeem(p_code text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE k trial_coupons;
BEGIN
 IF _trial_level()<1 THEN RETURN jsonb_build_object('error','login'); END IF;
 UPDATE trial_coupons SET state='redeemed',redeemed_at=now(),redeemed_by=auth.uid()
  WHERE replace(code,'-','')=_trial_norm(p_code) AND state='issued' AND valid_until>=_trial_today() RETURNING * INTO k;
 IF k.id IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'row',_trial_row(k)); END IF;
 SELECT * INTO k FROM trial_coupons WHERE replace(code,'-','')=_trial_norm(p_code);
 IF k.id IS NULL THEN RETURN jsonb_build_object('error','none'); END IF;
 RETURN jsonb_build_object('error',CASE k.state WHEN 'redeemed' THEN 'used' WHEN 'void' THEN 'void' ELSE 'expired' END,'row',_trial_row(k));
END;$$;

CREATE OR REPLACE FUNCTION public.trial_void(p_code text,p_reason text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE k trial_coupons;
BEGIN
 IF _trial_level()<2 THEN RETURN jsonb_build_object('error','login'); END IF;
 UPDATE trial_coupons SET state='void',voided_at=now(),voided_by=auth.uid(),void_reason=left(trim(coalesce(p_reason,'')),200)
  WHERE replace(code,'-','')=_trial_norm(p_code) AND state='issued' RETURNING * INTO k;
 IF k.id IS NULL THEN RETURN jsonb_build_object('error','none'); END IF;
 RETURN jsonb_build_object('ok',true,'row',_trial_row(k));
END;$$;

CREATE OR REPLACE FUNCTION public.trial_list(p_campaign text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE l integer:=_trial_level(); c trial_campaigns;
BEGIN
 IF l<2 THEN RETURN jsonb_build_object('error','login'); END IF;
 SELECT * INTO c FROM trial_campaigns WHERE p_campaign IS NULL OR id=p_campaign ORDER BY (state='open') DESC,created_at DESC LIMIT 1;
 RETURN jsonb_build_object('can_edit',l>=4,'campaign',to_jsonb(c)-'updated_by',
  'all',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'names',names,'state',state) ORDER BY created_at DESC),'[]') FROM trial_campaigns),
  'rows',(SELECT coalesce(jsonb_agg(_trial_row(k) ORDER BY k.issued_at DESC),'[]') FROM trial_coupons k WHERE campaign=c.id));
END;$$;

-- 新开一轮：先是「还没开始」，其他内容用 trial_save 填
CREATE OR REPLACE FUNCTION public.trial_new(p_zh text,p_en text,p_prefix text,p_quota integer) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v text:=lower(upper(trim(p_prefix)))||to_char(now(),'YYMMDDHH24MI');
BEGIN
 IF _trial_level()<4 THEN RETURN jsonb_build_object('error','login'); END IF;
 BEGIN
  INSERT INTO trial_campaigns(id,names,prefix,quota,updated_by) VALUES(v,jsonb_build_object('zh-CN',trim(p_zh),'en',trim(p_en)),upper(trim(p_prefix)),p_quota,auth.uid());
 EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('error','prefix'); WHEN check_violation OR not_null_violation THEN RETURN jsonb_build_object('error','incomplete'); END;
 RETURN jsonb_build_object('ok',true,'id',v);
END;$$;

CREATE OR REPLACE FUNCTION public.trial_save(p_campaign text,p jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v jsonb:='{}'; r record;
BEGIN
 IF _trial_level()<4 THEN RETURN jsonb_build_object('error','login'); END IF;
 FOR r IN SELECT key,value FROM jsonb_each_text(coalesce(p->'prices','{}')) LOOP
  IF r.key NOT IN ('condo','terrace','villa') THEN RETURN jsonb_build_object('error','price'); END IF;
  IF nullif(trim(r.value),'') IS NULL THEN CONTINUE; END IF;
  IF r.value !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' OR r.value::numeric<=0 THEN RETURN jsonb_build_object('error','price'); END IF;
  v:=v||jsonb_build_object(r.key,r.value::numeric);
 END LOOP;
 BEGIN
  UPDATE trial_campaigns SET names=names||jsonb_strip_nulls(jsonb_build_object('zh-CN',nullif(trim(p->>'zh'),''),'en',nullif(trim(p->>'en'),''))),package=nullif(p->>'package',''),prices=v,starts_on=nullif(p->>'starts_on','')::date,ends_on=nullif(p->>'ends_on','')::date,valid_until=nullif(p->>'valid_until','')::date,
   quota=(p->>'quota')::integer,state=p->>'state',updated_by=auth.uid(),updated_at=now() WHERE id=p_campaign;
 EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('error','other_open'); WHEN check_violation OR not_null_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN RETURN jsonb_build_object('error','incomplete'); END;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','none'); END IF;
 RETURN jsonb_build_object('ok',true);
END;$$;

REVOKE ALL ON FUNCTION public._trial_level(),public._trial_today(),public._trial_code(text),public._trial_phone(text),public._trial_norm(text),public._trial_row(trial_coupons),
 public.trial_status(),public.trial_claim(text,text,text,text,text),public.trial_find(text),public.trial_redeem(text),public.trial_void(text,text),public.trial_list(text),public.trial_new(text,text,text,integer),public.trial_save(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trial_status(),public.trial_claim(text,text,text,text,text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trial_find(text),public.trial_redeem(text),public.trial_void(text,text),public.trial_list(text),public.trial_new(text,text,text,integer),public.trial_save(text,jsonb) TO authenticated;

-- 第一轮：新年新家 2027，限量 30 套，Ready Home，公寓和排屋。2027 年 1 月 1 日开始申请。截止和最后核销的日期由总经理在员工后台填，填好才能开始
INSERT INTO public.trial_campaigns(id,names,prefix,quota,package,prices,starts_on) VALUES('ny2027',
 '{"zh-CN":"新年新家 2027","zh-TW":"新年新家 2027","en":"New Year, New Home 2027","ms":"Tahun Baharu, Rumah Baharu 2027","th":"ปีใหม่ บ้านใหม่ 2027"}','HZ27',30,'s','{"condo":29999,"terrace":53800}','2027-01-01') ON CONFLICT DO NOTHING;
NOTIFY pgrst,'reload schema';
COMMIT;
