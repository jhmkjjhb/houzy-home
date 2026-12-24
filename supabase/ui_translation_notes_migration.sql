-- 员工点「AI 翻译」时翻订单备注、说明、进度留言（2026-12-24）。可以重复执行。
-- 存的是遮住姓名、电话、地址之后的文字（kind='note'），没有任何读取规则，只有云端函数读得到。
BEGIN;
ALTER TABLE public.ui_translations DROP CONSTRAINT IF EXISTS ui_translations_kind_check;
ALTER TABLE public.ui_translations ADD CONSTRAINT ui_translations_kind_check CHECK (kind IN ('ui','product','note'));
-- 这几段文字里出现了哪些客户姓名、地址、员工和推荐人姓名：云端先遮住再发给 AI
CREATE OR REPLACE FUNCTION public.ui_translation_private_words(p_texts text[])
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT DISTINCT w FROM (
   SELECT btrim(name::text) w, 2 least_len FROM customers UNION ALL SELECT btrim(address::text), 4 FROM customers
   UNION ALL SELECT btrim(name::text), 2 FROM profiles UNION ALL SELECT btrim(name::text), 2 FROM referrers) p
 WHERE length(w) >= least_len AND w !~ '^[0-9\s]+$' AND EXISTS (SELECT 1 FROM unnest(p_texts) t WHERE strpos(lower(t), lower(w)) > 0);
$$;
REVOKE ALL ON FUNCTION public.ui_translation_private_words(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_private_words(text[]) TO service_role;
COMMIT;
