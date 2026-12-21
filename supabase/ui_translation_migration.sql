-- 系统界面自动翻译：AI 翻过一次就存在这里，下次直接读，不再请求 AI。可以重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.ui_translations (
 source text PRIMARY KEY CHECK (length(source) BETWEEN 1 AND 600),
 kind text NOT NULL DEFAULT 'ui' CHECK (kind IN ('ui','product')),
 zh_tw text NOT NULL, en text NOT NULL, ms text NOT NULL, th text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ui_translations_updated_idx ON public.ui_translations(updated_at);
ALTER TABLE public.ui_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ui_translations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ui_translations TO anon, authenticated;
GRANT SELECT, INSERT ON public.ui_translations TO service_role;
-- 界面文字本来就写在网页里，谁都能读；产品名只给在职员工读。没有写入权限，只有云端函数能存。
DROP POLICY IF EXISTS ui_translations_read_ui ON public.ui_translations;
CREATE POLICY ui_translations_read_ui ON public.ui_translations FOR SELECT TO anon, authenticated USING (kind = 'ui');
DROP POLICY IF EXISTS ui_translations_read_product ON public.ui_translations;
CREATE POLICY ui_translations_read_product ON public.ui_translations FOR SELECT TO authenticated USING (kind = 'product' AND (SELECT _is_active_staff(1)));

-- 人工改过的翻译也要让各台设备重新读到
CREATE OR REPLACE FUNCTION public._ui_translation_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;$$;
DROP TRIGGER IF EXISTS ui_translation_touch ON public.ui_translations;
CREATE TRIGGER ui_translation_touch BEFORE UPDATE ON public.ui_translations FOR EACH ROW EXECUTE FUNCTION public._ui_translation_touch();

CREATE TABLE IF NOT EXISTS public.ui_translation_usage (usage_day date PRIMARY KEY, characters integer NOT NULL DEFAULT 0);
ALTER TABLE public.ui_translation_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ui_translation_usage FROM PUBLIC, anon, authenticated;

-- 还没翻译的产品名、规格、分类、单位（只给云端函数用）
CREATE OR REPLACE FUNCTION public.ui_translation_pending_products(p_limit int DEFAULT 20)
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT DISTINCT s FROM (SELECT regexp_replace(btrim(v), '\s+', ' ', 'g') s FROM products p,
   LATERAL (VALUES (p.name::text),(p.specs::text),(p.category::text),(p.unit::text)) x(v)) q
 WHERE s ~ '[一-龥]' AND length(s) <= 300 AND NOT EXISTS (SELECT 1 FROM ui_translations t WHERE t.source = s)
 ORDER BY s LIMIT least(greatest(p_limit, 0), 100);
$$;
REVOKE ALL ON FUNCTION public.ui_translation_pending_products(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_pending_products(int) TO service_role;

CREATE OR REPLACE FUNCTION public.ui_translation_find(p_sources text[])
RETURNS SETOF public.ui_translations LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT * FROM ui_translations WHERE source = ANY(p_sources);
$$;
REVOKE ALL ON FUNCTION public.ui_translation_find(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_find(text[]) TO service_role;

-- 页面一次读完某种语言；p_since 之后没有新的就几乎不用传东西
CREATE OR REPLACE FUNCTION public.ui_translation_pack(p_lang text, p_since timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE r jsonb; m timestamptz;
BEGIN
 IF p_lang IS NULL OR p_lang NOT IN ('zh-TW','en','ms','th') THEN RAISE EXCEPTION '不支持的语言'; END IF;
 SELECT jsonb_object_agg(source, CASE p_lang WHEN 'zh-TW' THEN zh_tw WHEN 'en' THEN en WHEN 'ms' THEN ms ELSE th END), max(updated_at)
   INTO r, m FROM ui_translations WHERE p_since IS NULL OR updated_at > p_since - interval '2 minutes';
 RETURN jsonb_build_object('rows', coalesce(r, '{}'::jsonb), 'at', coalesce(m, p_since), 'pending_products', _ui_translation_products_waiting());
END;$$;
CREATE OR REPLACE FUNCTION public._ui_translation_products_waiting()
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT CASE WHEN auth.uid() IS NOT NULL AND _is_active_staff(1) THEN (SELECT count(*)::int FROM ui_translation_pending_products(1)) ELSE 0 END;
$$;
REVOKE ALL ON FUNCTION public._ui_translation_products_waiting() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._ui_translation_products_waiting() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.ui_translation_pack(text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ui_translation_pack(text, timestamptz) TO anon, authenticated;

-- 每天最多翻 15 万字，防止被人乱刷
CREATE OR REPLACE FUNCTION public.ui_translation_reserve(p_characters int)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; used int;
BEGIN
 IF p_characters IS NULL OR p_characters NOT BETWEEN 1 AND 6000 THEN RETURN false; END IF;
 INSERT INTO ui_translation_usage VALUES (d, 0) ON CONFLICT DO NOTHING;
 UPDATE ui_translation_usage SET characters = characters + p_characters WHERE usage_day = d AND characters + p_characters <= 150000 RETURNING characters INTO used;
 RETURN used IS NOT NULL;
END;$$;
REVOKE ALL ON FUNCTION public.ui_translation_reserve(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_reserve(int) TO service_role;
COMMIT;
