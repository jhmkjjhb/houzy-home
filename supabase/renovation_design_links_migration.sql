-- 设计图纸可以放链接（酷家乐、720 全景、Google Drive 等）。链接和图片同一张清单：
-- mime='text/uri-list'，path='link/<随机编号>/<网址>'，所以监理、跟单、师傅看图链接、业主页原来的读取都不用改。可以重复执行。
BEGIN;
DO $patch$
DECLARE d text:=pg_get_functiondef('public.renovation_design_file_save(uuid,jsonb)'::regprocedure);
 a text:=$a$ IF v_path IS NULL OR split_part(v_path,'/',1)<>p.id::text$a$;b text:=$b$v_path,p_data->>'mime',$b$;c text:=$c$  IF NOT FOUND THEN RAISE EXCEPTION '要替换的图已经有新版或已删除，请刷新'; END IF;$c$;
BEGIN
 IF position('text/uri-list' IN d)>0 THEN RETURN; END IF;
 IF position(a IN d)=0 OR position(b IN d)=0 OR position(c IN d)=0 THEN RAISE EXCEPTION '图纸登记函数跟预期不同，请先核对'; END IF;
 d:=replace(d,a,$a$ IF p_data ? 'url' THEN
  IF length(p_data->>'url')>2000 OR (p_data->>'url') !~* '^https?://[^[:space:]/?#@\\]+\.[^[:space:]/?#@\\]+([/?#][^[:space:]]*)?$' THEN RAISE EXCEPTION '链接不对，请贴 https:// 开头的完整网址'; END IF;
  v_path:='link/'||gen_random_uuid()||'/'||(p_data->>'url');
 ELSIF v_path IS NULL OR split_part(v_path,'/',1)<>p.id::text$a$);
 d:=replace(d,b,$b$v_path,CASE WHEN p_data ? 'url' THEN 'text/uri-list' ELSE nullif(p_data->>'mime','text/uri-list') END,$b$);
 d:=replace(d,c,c||$c$
  IF (old.mime IS NOT DISTINCT FROM 'text/uri-list')<>(p_data ? 'url') THEN RAISE EXCEPTION '链接只能换链接，图片只能换图片；要改请删除再加'; END IF;$c$);
 EXECUTE d;
END $patch$;
COMMIT;
NOTIFY pgrst,'reload schema';
