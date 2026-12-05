-- 员工个人资料 + 电子名片（2026-12-05）
-- 名片资料单独一张表：员工自己填（英文名、职位、电话、WhatsApp、邮箱、照片），不碰 profiles 里的角色 / 门店等权限字段。
-- 谁能看：公司内部员工都能看所有人的名片（名片本来就是给客户的公开信息）；
-- 谁能改：本人；总经理 / 管理员可以帮任何人补。
-- 照片存在私有存储 staff-photos，路径 <本人id>/...；内部员工能看。
-- 可重复执行。
BEGIN;

CREATE OR REPLACE FUNCTION public._is_internal_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND coalesce(p.active, true)
  AND p.role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin','supervisor','finance','warehouse'));
$$;
REVOKE ALL ON FUNCTION public._is_internal_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_internal_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public._is_top_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND coalesce(p.active, true) AND p.role IN ('general_manager','admin','superadmin'));
$$;
REVOKE ALL ON FUNCTION public._is_top_manager() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_top_manager() TO authenticated;

CREATE TABLE IF NOT EXISTS public.staff_cards (
 profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 name_zh text NOT NULL DEFAULT '' CHECK (length(name_zh) <= 40),
 name_en text NOT NULL DEFAULT '' CHECK (length(name_en) <= 60),
 title_zh text NOT NULL DEFAULT '' CHECK (length(title_zh) <= 40),
 title_en text NOT NULL DEFAULT '' CHECK (length(title_en) <= 60),
 phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 30),
 whatsapp text NOT NULL DEFAULT '' CHECK (length(whatsapp) <= 30),
 email text NOT NULL DEFAULT '' CHECK (length(email) <= 120),
 photo_path text NOT NULL DEFAULT '' CHECK (length(photo_path) <= 300),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id)
);
ALTER TABLE public.staff_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_cards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.staff_cards TO authenticated;
DROP POLICY IF EXISTS staff_cards_read ON public.staff_cards;
CREATE POLICY staff_cards_read ON public.staff_cards FOR SELECT TO authenticated USING (public._is_internal_staff());
DROP POLICY IF EXISTS staff_cards_insert ON public.staff_cards;
CREATE POLICY staff_cards_insert ON public.staff_cards FOR INSERT TO authenticated
 WITH CHECK (public._is_internal_staff() AND (profile_id = auth.uid() OR public._is_top_manager()));
DROP POLICY IF EXISTS staff_cards_update ON public.staff_cards;
CREATE POLICY staff_cards_update ON public.staff_cards FOR UPDATE TO authenticated
 USING (public._is_internal_staff() AND (profile_id = auth.uid() OR public._is_top_manager()))
 WITH CHECK (public._is_internal_staff() AND (profile_id = auth.uid() OR public._is_top_manager()));

CREATE OR REPLACE FUNCTION public._staff_cards_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN NEW.updated_at := now(); NEW.updated_by := auth.uid(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS staff_cards_touch ON public.staff_cards;
CREATE TRIGGER staff_cards_touch BEFORE INSERT OR UPDATE ON public.staff_cards FOR EACH ROW EXECUTE FUNCTION public._staff_cards_touch();

-- 名片目录：内部员工都能看全公司（停用的不列）；带门店名称和地址，没填名片的人也列出来
CREATE OR REPLACE FUNCTION public.staff_card_directory()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT public._is_internal_staff() THEN RAISE EXCEPTION '只有公司员工能看名片' USING ERRCODE = '42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'profile_id', p.id, 'name', p.name, 'role', p.role, 'phone_profile', coalesce(p.phone, ''),
   'store_id', p.store_id, 'store_name', coalesce(s.name, ''), 'store_address', coalesce(s.address, ''),
   'card', CASE WHEN c.profile_id IS NULL THEN NULL ELSE to_jsonb(c) - 'updated_by' END,
   'me', p.id = auth.uid()) ORDER BY (p.id = auth.uid()) DESC, s.name NULLS LAST, p.name)
  FROM profiles p LEFT JOIN stores s ON s.id = p.store_id LEFT JOIN staff_cards c ON c.profile_id = p.id
  WHERE coalesce(p.active, true) AND p.role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin','supervisor','finance','warehouse')), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.staff_card_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_card_directory() TO authenticated;

-- 照片：私有存储，最大 3MB；本人传自己的，总经理 / 管理员可以帮人传
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-photos', 'staff-photos', false, 3145728, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 3145728, allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp'];
DROP POLICY IF EXISTS staff_photos_insert ON storage.objects;
CREATE POLICY staff_photos_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id = 'staff-photos' AND public._is_internal_staff() AND (split_part(name, '/', 1) = auth.uid()::text OR public._is_top_manager()));
DROP POLICY IF EXISTS staff_photos_read ON storage.objects;
CREATE POLICY staff_photos_read ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id = 'staff-photos' AND public._is_internal_staff());
COMMIT;
