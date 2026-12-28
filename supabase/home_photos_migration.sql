-- home_photos_migration.sql
-- 官网「装修与设计」页的图片：员工 / 设计师登录后上传 → 待审核 → 总经理或管理员点「可以」才公开。
--  1) 图片分两个地方存：home-photos（私有，上传和待审核的都在这里）、home-photos-public（公开，只有审核通过的图片会放进来）。
--  2) 客户没登录：只能通过 home_photos_public() 看到已公开的图片和说明，看不到谁上传、谁审核、待审核的图。
--  3) 上传的人只看得到、改得到自己传的；改了已公开的内容会变回待审核。
--  4) 做好的家和工地照片，没有勾「屋主同意」不能送审，也不能公开。
--  5) 新增职位「设计师」designer：只能传官网图片，看不到订单、客户和金额。
-- 依赖：schema.sql（profiles）。有 notification_inbox_migration.sql 时会发提醒，没有也能用。
-- 可重复执行。运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

-- 账号职位多加一个 designer，其他职位照旧（写法跟 renovation_site_supervision_migration.sql 一样）
DO $role$
DECLARE c record; vals text[];
BEGIN
 FOR c IN SELECT conname, pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid='public.profiles'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ '\mrole\M' LOOP
  IF c.def ~ '''designer''' THEN CONTINUE; END IF;
  SELECT array_agg(DISTINCT m[1]) INTO vals FROM regexp_matches(c.def,'''([a-z_]+)''','g') m;
  IF vals IS NULL OR NOT 'staff'=ANY(vals) THEN RAISE EXCEPTION '账号职位限制的格式和预期不同，未修改：%',c.def; END IF;
  EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I',c.conname);
  EXECUTE format('ALTER TABLE public.profiles ADD CONSTRAINT %I CHECK (role IN (%s))',c.conname,(SELECT string_agg(quote_literal(v),',') FROM unnest(vals||'designer'::text) v));
 END LOOP;
END $role$;

-- 这个账号能做什么：boss = 能审核；up = 能上传；NULL = 都不能（客户、厂家、物流、停用的账号、没登录）
CREATE OR REPLACE FUNCTION public._home_photo_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN p.role IN ('general_manager','admin','superadmin') THEN 'boss'
             WHEN p.role IN ('staff','store_manager','regional_manager','supervisor','designer') THEN 'up' END
 FROM profiles p WHERE p.id=auth.uid() AND coalesce(p.active,true);
$$;
REVOKE ALL ON FUNCTION public._home_photo_role() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._home_photo_role() TO authenticated;

CREATE TABLE IF NOT EXISTS public.home_photo_sets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner uuid NOT NULL REFERENCES public.profiles(id),
 kind text NOT NULL CHECK (kind IN ('home','site','render')),          -- 做好的家 / 工地 / 效果图
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
 area text NOT NULL CHECK (length(btrim(area)) BETWEEN 1 AND 40),
 house text NOT NULL CHECK (house IN ('condo','terrace','semid','bungalow','shop','other')),
 designer text NOT NULL DEFAULT '' CHECK (length(designer)<=40),
 owner_ok boolean NOT NULL DEFAULT false,                              -- 屋主同意公开
 sort int NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.home_photos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 set_id uuid NOT NULL REFERENCES public.home_photo_sets(id) ON DELETE CASCADE,
 path text NOT NULL UNIQUE,                                            -- <上传人id>/<随机>.jpg，小图是 <上传人id>/<随机>-s.jpg
 w int NOT NULL CHECK (w BETWEEN 1 AND 4000),
 h int NOT NULL CHECK (h BETWEEN 1 AND 4000),
 room text NOT NULL CHECK (room IN ('living','dining','kitchen','wet','bed','bath','foyer','study','outside','other')),
 note text NOT NULL DEFAULT '' CHECK (length(note)<=80),
 sort int NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','public','back','off')),  -- 待审核 / 已公开 / 退回 / 已撤下
 reason text NOT NULL DEFAULT '' CHECK (length(reason)<=120),
 uploaded_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid REFERENCES public.profiles(id),
 reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS home_photos_set ON public.home_photos(set_id,sort);
CREATE INDEX IF NOT EXISTS home_photos_status ON public.home_photos(status);
-- 表不给任何人直接读写，全部走下面的函数
ALTER TABLE public.home_photo_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.home_photo_sets, public.home_photos FROM PUBLIC,anon,authenticated;

-- 存图片的地方
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES
 ('home-photos','home-photos',false,3145728,ARRAY['image/jpeg']),
 ('home-photos-public','home-photos-public',true,3145728,ARRAY['image/jpeg'])
ON CONFLICT(id) DO UPDATE SET public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- 这个文件（大图或小图）对应的那一张
CREATE OR REPLACE FUNCTION public._home_photo_file(p_name text)
RETURNS public.home_photos LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT x FROM home_photos x WHERE x.path=regexp_replace(p_name,'-s\.jpg$','.jpg');
$$;
REVOKE ALL ON FUNCTION public._home_photo_file(text) FROM PUBLIC,anon,authenticated;
-- 能不能动这个文件：read 看私有原图；put 放进公开区；drop 从公开区拿走；trash 删掉私有原图
CREATE OR REPLACE FUNCTION public._home_photo_can(p_do text,p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r text:=_home_photo_role(); mine boolean:=split_part(p_name,'/',1)=auth.uid()::text; x home_photos; s home_photo_sets;
BEGIN
 IF r IS NULL THEN RETURN false; END IF;
 IF p_do='read' THEN RETURN mine OR r='boss'; END IF;
 x:=_home_photo_file(p_name);
 IF p_do='put' THEN
  IF r<>'boss' OR x.id IS NULL OR x.status NOT IN ('pending','public') THEN RETURN false; END IF;
  SELECT * INTO s FROM home_photo_sets WHERE id=x.set_id;
  RETURN s.kind='render' OR s.owner_ok;
 END IF;
 IF p_do='drop' THEN RETURN (mine OR r='boss') AND (x.id IS NULL OR x.status<>'public'); END IF;
 IF p_do='trash' THEN RETURN (mine OR r='boss') AND x.id IS NULL; END IF;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public._home_photo_can(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._home_photo_can(text,text) TO authenticated;

DROP POLICY IF EXISTS home_photos_read ON storage.objects;
CREATE POLICY home_photos_read ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id IN ('home-photos','home-photos-public') AND public._home_photo_can('read',name));
DROP POLICY IF EXISTS home_photos_upload ON storage.objects;
CREATE POLICY home_photos_upload ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='home-photos' AND split_part(name,'/',1)=auth.uid()::text AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-s)?\.jpg$' AND public._home_photo_role() IS NOT NULL);
DROP POLICY IF EXISTS home_photos_publish ON storage.objects;
CREATE POLICY home_photos_publish ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='home-photos-public' AND public._home_photo_can('put',name));
DROP POLICY IF EXISTS home_photos_drop ON storage.objects;
CREATE POLICY home_photos_drop ON storage.objects FOR DELETE TO authenticated
 USING ((bucket_id='home-photos-public' AND public._home_photo_can('drop',name)) OR (bucket_id='home-photos' AND public._home_photo_can('trash',name)));

-- 发提醒：系统里的提醒记录加手机推送；没装提醒功能就跳过，绝不影响上传和审核
CREATE OR REPLACE FUNCTION public._home_photo_tell(p_users uuid[],p_title text,p_body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF to_regprocedure('public._push_send(uuid[],text,text,text,text)') IS NULL THEN RETURN; END IF;
 EXECUTE 'SELECT public._push_send($1,$2,$3,$4,$5)' USING p_users,p_title,p_body,'/design.html#photos','home-photos';
EXCEPTION WHEN others THEN RETURN;
END $$;
REVOKE ALL ON FUNCTION public._home_photo_tell(uuid[],text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public._home_photo_bosses() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT array_agg(id) FROM profiles WHERE role IN ('general_manager','admin','superadmin') AND coalesce(active,true);
$$;
REVOKE ALL ON FUNCTION public._home_photo_bosses() FROM PUBLIC,anon,authenticated;

-- 自己的（或老板）才能动；顺便锁住这一组
CREATE OR REPLACE FUNCTION public._home_photo_set_mine(p_set uuid)
RETURNS public.home_photo_sets LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s home_photo_sets; r text:=_home_photo_role();
BEGIN
 IF r IS NULL THEN RAISE EXCEPTION '请用员工或设计师账号登录' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM home_photo_sets WHERE id=p_set AND (r='boss' OR owner=auth.uid()) FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION '找不到这个项目，或者不是你传的' USING ERRCODE='42501'; END IF;
 RETURN s;
END $$;
REVOKE ALL ON FUNCTION public._home_photo_set_mine(uuid) FROM PUBLIC,anon,authenticated;

-- 登录的人看：老板看全部，其他人只看自己传的
CREATE OR REPLACE FUNCTION public.home_photos_mine()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r text:=_home_photo_role();
BEGIN
 IF r IS NULL THEN RETURN jsonb_build_object('role',NULL); END IF;
 RETURN jsonb_build_object('role',r,'uid',auth.uid(),'name',(SELECT name FROM profiles WHERE id=auth.uid()),
  'sets',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'kind',s.kind,'name',s.name,'area',s.area,'house',s.house,'designer',s.designer,'owner_ok',s.owner_ok,'by',p.name,'mine',s.owner=auth.uid(),
    'photos',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'path',x.path,'w',x.w,'h',x.h,'room',x.room,'note',x.note,'status',x.status,'reason',x.reason) ORDER BY x.sort,x.created_at,x.id) FROM home_photos x WHERE x.set_id=s.id),'[]'::jsonb))
    ORDER BY s.sort,s.created_at DESC)
   FROM home_photo_sets s JOIN profiles p ON p.id=s.owner WHERE r='boss' OR s.owner=auth.uid()),'[]'::jsonb));
END $$;

-- 客户看：只有已公开的
CREATE OR REPLACE FUNCTION public.home_photos_public()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',s.kind,'name',s.name,'area',s.area,'house',s.house,'designer',s.designer,'photos',q.ps) ORDER BY s.sort,s.created_at DESC),'[]'::jsonb)
 FROM home_photo_sets s JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('path',x.path,'w',x.w,'h',x.h,'room',x.room,'note',x.note) ORDER BY x.sort,x.created_at,x.id) ps
  FROM home_photos x WHERE x.set_id=s.id AND x.status='public') q ON q.ps IS NOT NULL
 WHERE s.kind='render' OR s.owner_ok;
$$;

-- 送审：新项目（p_set 填资料）或加进旧项目（p_set 只有 id）。p_photos：[{path,w,h,room,note}]
CREATE OR REPLACE FUNCTION public.home_photos_submit(p_set jsonb,p_photos jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s home_photo_sets; x jsonb; n int:=0; base int;
BEGIN
 IF _home_photo_role() IS NULL THEN RAISE EXCEPTION '请用员工或设计师账号登录' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_photos)<>'array' OR jsonb_array_length(p_photos) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION '一次传 1 到 20 张'; END IF;
 IF nullif(p_set->>'id','') IS NOT NULL THEN s:=_home_photo_set_mine((p_set->>'id')::uuid);
 ELSE
  INSERT INTO home_photo_sets(owner,kind,name,area,house,designer,owner_ok,sort)
  VALUES(auth.uid(),p_set->>'kind',btrim(p_set->>'name'),btrim(p_set->>'area'),p_set->>'house',btrim(coalesce(p_set->>'designer','')),coalesce((p_set->>'owner_ok')::boolean,false),
   (SELECT coalesce(min(sort),0)-1 FROM home_photo_sets)) RETURNING * INTO s;
 END IF;
 IF s.kind<>'render' AND NOT s.owner_ok THEN RAISE EXCEPTION '实景照片要先得到屋主同意，才可以送审'; END IF;
 SELECT coalesce(max(sort),0) INTO base FROM home_photos WHERE set_id=s.id;
 IF (SELECT count(*) FROM home_photos WHERE set_id=s.id)+jsonb_array_length(p_photos)>40 THEN RAISE EXCEPTION '一个项目最多 40 张'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(p_photos) LOOP
  n:=n+1;
  IF split_part(x->>'path','/',1) IS DISTINCT FROM auth.uid()::text OR (SELECT count(*) FROM storage.objects WHERE bucket_id='home-photos' AND name IN (x->>'path',regexp_replace(x->>'path','\.jpg$','-s.jpg')))<>2 THEN
   RAISE EXCEPTION '第 % 张还没传好，请再试一次',n; END IF;
  INSERT INTO home_photos(set_id,path,w,h,room,note,sort,uploaded_by)
  VALUES(s.id,x->>'path',(x->>'w')::int,(x->>'h')::int,x->>'room',btrim(coalesce(x->>'note','')),base+n,auth.uid());
 END LOOP;
 PERFORM _home_photo_tell(_home_photo_bosses(),'官网图片待审核',s.name||'，'||n||' 张。点「可以」才会公开。');
 RETURN jsonb_build_object('id',s.id,'count',n);
END $$;

-- 改项目资料。不是老板改的话，已公开的变回待审核。回传 pull = 要从公开区拿走的文件
CREATE OR REPLACE FUNCTION public.home_photo_set_edit(p_set uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o home_photo_sets:=_home_photo_set_mine(p_set); s home_photo_sets; pull text[]; boss boolean:=_home_photo_role()='boss';
BEGIN
 UPDATE home_photo_sets SET kind=coalesce(p_data->>'kind',kind),name=btrim(coalesce(p_data->>'name',name)),area=btrim(coalesce(p_data->>'area',area)),house=coalesce(p_data->>'house',house),
  designer=btrim(coalesce(p_data->>'designer',designer)),owner_ok=coalesce((p_data->>'owner_ok')::boolean,owner_ok),updated_at=now() WHERE id=o.id RETURNING * INTO s;
 IF s.kind<>'render' AND NOT s.owner_ok AND EXISTS(SELECT 1 FROM home_photos WHERE set_id=s.id AND status IN ('pending','public')) THEN RAISE EXCEPTION '实景照片要屋主同意。屋主不同意的话，请先把照片撤下'; END IF;
 IF NOT boss AND (o.kind,o.name,o.area,o.house,o.designer,o.owner_ok) IS DISTINCT FROM (s.kind,s.name,s.area,s.house,s.designer,s.owner_ok) THEN
  WITH u AS (UPDATE home_photos SET status='pending',reason='' WHERE set_id=s.id AND status='public' RETURNING path) SELECT array_agg(path) INTO pull FROM u;
  IF pull IS NOT NULL THEN PERFORM _home_photo_tell(_home_photo_bosses(),'官网图片待审核',s.name||'改了资料，要再看一次。'); END IF;
 END IF;
 RETURN jsonb_build_object('pull',coalesce(to_jsonb(pull),'[]'::jsonb));
END $$;

-- 改一张的空间和说明
CREATE OR REPLACE FUNCTION public.home_photo_edit(p_photo uuid,p_room text,p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE x home_photos; s home_photo_sets; again boolean;
BEGIN
 SELECT * INTO x FROM home_photos WHERE id=p_photo; s:=_home_photo_set_mine(x.set_id);
 SELECT * INTO x FROM home_photos WHERE id=p_photo;
 again:=x.status='public' AND _home_photo_role()<>'boss' AND (x.room,x.note) IS DISTINCT FROM (p_room,btrim(coalesce(p_note,'')));
 UPDATE home_photos SET room=p_room,note=btrim(coalesce(p_note,'')),status=CASE WHEN again THEN 'pending' ELSE status END WHERE id=x.id;
 IF again THEN PERFORM _home_photo_tell(_home_photo_bosses(),'官网图片待审核',s.name||'改了一张的说明，要再看一次。'); END IF;
 RETURN jsonb_build_object('pull',CASE WHEN again THEN jsonb_build_array(x.path) ELSE '[]'::jsonb END);
END $$;

-- 照片顺序；项目之间的顺序只有老板能改
CREATE OR REPLACE FUNCTION public.home_photo_order(p_set uuid,p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s home_photo_sets:=_home_photo_set_mine(p_set);
BEGIN UPDATE home_photos x SET sort=i.n FROM unnest(p_ids) WITH ORDINALITY i(id,n) WHERE x.id=i.id AND x.set_id=s.id; END $$;
CREATE OR REPLACE FUNCTION public.home_photo_set_order(p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF _home_photo_role() IS DISTINCT FROM 'boss' THEN RAISE EXCEPTION '只有老板能排项目的先后' USING ERRCODE='42501'; END IF;
 UPDATE home_photo_sets s SET sort=i.n FROM unnest(p_ids) WITH ORDINALITY i(id,n) WHERE s.id=i.id;
END $$;

-- 撤下（off）、再送审（send）、删除（del，只能删没公开的）。一次可以多张，都要是同一个项目
CREATE OR REPLACE FUNCTION public.home_photos_do(p_do text,p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s home_photo_sets; sid uuid; got text[]; pull text[];
BEGIN
 IF (SELECT count(DISTINCT set_id) FROM home_photos WHERE id=ANY(p_ids))<>1 THEN RAISE EXCEPTION '找不到这些照片，请刷新'; END IF;
 SELECT set_id INTO sid FROM home_photos WHERE id=ANY(p_ids) LIMIT 1; s:=_home_photo_set_mine(sid);
 IF p_do='off' THEN
  SELECT array_agg(path) INTO pull FROM home_photos WHERE id=ANY(p_ids) AND status='public';
  UPDATE home_photos SET status='off',reason='' WHERE id=ANY(p_ids) AND status IN ('public','pending');
 ELSIF p_do='send' THEN
  IF s.kind<>'render' AND NOT s.owner_ok THEN RAISE EXCEPTION '实景照片要先得到屋主同意，才可以送审'; END IF;
  WITH u AS (UPDATE home_photos SET status='pending',reason='' WHERE id=ANY(p_ids) AND status IN ('off','back') RETURNING path) SELECT array_agg(path) INTO got FROM u;
  IF got IS NOT NULL THEN PERFORM _home_photo_tell(_home_photo_bosses(),'官网图片待审核',s.name||'，'||cardinality(got)||' 张。点「可以」才会公开。'); END IF;
 ELSIF p_do='del' THEN
  IF EXISTS(SELECT 1 FROM home_photos WHERE id=ANY(p_ids) AND status='public') THEN RAISE EXCEPTION '已公开的要先撤下，才能删除'; END IF;
  WITH d AS (DELETE FROM home_photos WHERE id=ANY(p_ids) RETURNING path) SELECT array_agg(path) INTO got FROM d;
  DELETE FROM home_photo_sets z WHERE z.id=s.id AND NOT EXISTS(SELECT 1 FROM home_photos WHERE set_id=s.id);
 ELSE RAISE EXCEPTION '不认识的操作'; END IF;
 RETURN jsonb_build_object('pull',coalesce(to_jsonb(pull),'[]'::jsonb),'trash',CASE WHEN p_do='del' THEN coalesce(to_jsonb(got),'[]'::jsonb) ELSE '[]'::jsonb END);
END $$;

-- 审核：只有总经理和管理员。通过之前，文件必须已经放进公开区
CREATE OR REPLACE FUNCTION public.home_photos_review(p_ids uuid[],p_ok boolean,p_reason text DEFAULT '')
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n int; r record;
BEGIN
 IF _home_photo_role() IS DISTINCT FROM 'boss' THEN RAISE EXCEPTION '只有总经理或管理员能审核' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM home_photo_sets WHERE id IN (SELECT set_id FROM home_photos WHERE id=ANY(p_ids)) ORDER BY id FOR UPDATE;
 IF p_ok THEN
  IF EXISTS(SELECT 1 FROM home_photos x JOIN home_photo_sets s ON s.id=x.set_id WHERE x.id=ANY(p_ids) AND s.kind<>'render' AND NOT s.owner_ok) THEN RAISE EXCEPTION '屋主还没同意，不能公开'; END IF;
  IF EXISTS(SELECT 1 FROM home_photos x WHERE x.id=ANY(p_ids) AND x.status='pending' AND (SELECT count(*) FROM storage.objects o WHERE o.bucket_id='home-photos-public' AND o.name IN (x.path,regexp_replace(x.path,'\.jpg$','-s.jpg')))<>2) THEN RAISE EXCEPTION '图片还没放好，请再点一次「可以」'; END IF;
 END IF;
 UPDATE home_photos SET status=CASE WHEN p_ok THEN 'public' ELSE 'back' END,reason=CASE WHEN p_ok THEN '' ELSE left(btrim(coalesce(p_reason,'')),120) END,reviewed_by=auth.uid(),reviewed_at=now()
  WHERE id=ANY(p_ids) AND status='pending';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n>0 THEN FOR r IN SELECT s.owner,s.name,count(*) c FROM home_photos x JOIN home_photo_sets s ON s.id=x.set_id WHERE x.id=ANY(p_ids) GROUP BY s.owner,s.name LOOP
  PERFORM _home_photo_tell(ARRAY[r.owner],CASE WHEN p_ok THEN '你的图片上官网了' ELSE '图片退回来了' END,r.name||'，'||r.c||' 张。'||CASE WHEN p_ok THEN '' ELSE left(btrim(coalesce(p_reason,'')),120) END);
 END LOOP; END IF;
 RETURN n;
END $$;

DO $g$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['home_photos_mine()','home_photos_submit(jsonb,jsonb)','home_photo_set_edit(uuid,jsonb)','home_photo_edit(uuid,text,text)','home_photo_order(uuid,uuid[])','home_photo_set_order(uuid[])','home_photos_do(text,uuid[])','home_photos_review(uuid[],boolean,text)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||f||' TO authenticated';
 END LOOP;
END $g$;
REVOKE ALL ON FUNCTION public.home_photos_public() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.home_photos_public() TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
