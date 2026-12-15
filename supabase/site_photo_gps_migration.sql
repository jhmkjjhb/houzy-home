-- 工地打卡照片必须有现场定位，并保存照片原拍摄时间（2026-12-15）
-- 用户 2026-12-14 定：打卡必须现场定位、必须上传照片、要读出照片什么时候拍的。
-- · 每张照片都要带经纬度，没有就拒收（页面上没定位也不让加照片）。
-- · 照片里读到的原拍摄时间（EXIF，格式 YYYY-MM-DD HH:MM）存成 shot_at，门店看照片时显示。
-- 只替换 _reno_site_photos（所有工地记录和「问题已处理」都经过它）。可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._reno_site_photos(p_project uuid,p_sup uuid,p_photos jsonb,p_min integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE x jsonb;out jsonb:='[]'::jsonb;n integer:=0;
BEGIN
 IF p_photos IS NOT NULL AND jsonb_typeof(p_photos)<>'array' THEN RAISE EXCEPTION '照片格式不对'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_photos,'[]'::jsonb)) LOOP
  n:=n+1;IF n>12 THEN RAISE EXCEPTION '一次最多 12 张照片'; END IF;
  IF jsonb_typeof(x)<>'object' OR coalesce(x->>'path','') NOT LIKE p_project::text||'/site/'||p_sup::text||'/%'
   OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='renovation-fulfillment' AND name=x->>'path') THEN RAISE EXCEPTION '照片还没上传好，请重新拍'; END IF;
  IF NOT (coalesce(x->>'lat','') ~ '^-?[0-9]+(\.[0-9]+)?$' AND coalesce(x->>'lng','') ~ '^-?[0-9]+(\.[0-9]+)?$') THEN RAISE EXCEPTION '照片没有现场定位：请打开手机定位，在工地重拍'; END IF;
  out:=out||jsonb_build_array(jsonb_build_object('path',x->>'path','sha256',left(coalesce(x->>'sha256',''),64),'taken_at',x->>'taken_at',
   'lat',CASE WHEN (x->>'lat') ~ '^-?[0-9.]+$' THEN (x->>'lat')::numeric END,'lng',CASE WHEN (x->>'lng') ~ '^-?[0-9.]+$' THEN (x->>'lng')::numeric END,
   'source',CASE WHEN x->>'source'='album' THEN 'album' ELSE 'camera' END,
   'shot_at',CASE WHEN coalesce(x->>'shot_at','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$' THEN x->>'shot_at' END,
   'reused',EXISTS(SELECT 1 FROM renovation_site_entries e,jsonb_array_elements(e.photos) q WHERE e.project_id=p_project AND coalesce(x->>'sha256','')<>'' AND q->>'sha256'=x->>'sha256')));
 END LOOP;
 IF n<p_min THEN RAISE EXCEPTION '请至少拍 % 张照片',p_min; END IF;
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public._reno_site_photos(uuid,uuid,jsonb,integer) FROM PUBLIC,anon,authenticated;
COMMIT;
