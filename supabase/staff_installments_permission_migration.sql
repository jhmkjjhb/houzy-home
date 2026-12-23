-- staff_installments_permission_migration.sql  (2026-12-23, user confirmed)
-- 按人开通「开 3–5 期付款」：总经理/管理员在人员管理里给店员勾选（存在 profiles.extra_roles 的 installments）。
--  1) 没开通的店员：开单仍然只能全款或 2 期。以前只有页面拦，现在数据库也拦。
--  2) 开通的店员：开单时可选 3–5 期，首期不能低于 30%、每期不能低于 5%；开单后要改分期仍然只有店长。
--  3) 店长及以上、系统自动处理都不受影响；已经存在的单不受影响。
-- 依赖：staff_extra_staff_migration.sql、order_pay_five_migration.sql。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_extra_roles_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_extra_roles_check
  CHECK (extra_roles <@ ARRAY['staff','finance','supervisor','installments']::text[]);

CREATE OR REPLACE FUNCTION public._guard_order_multi_installments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s numeric[]; n integer;
BEGIN
 IF auth.uid() IS NULL OR coalesce(auth_user_level(),0)>=2 THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.installments IS NOT DISTINCT FROM OLD.installments
  AND to_jsonb(NEW)->'pay_splits' IS NOT DISTINCT FROM to_jsonb(OLD)->'pay_splits' THEN RETURN NEW; END IF;
 s:=_order_splits(to_jsonb(NEW)->'pay_splits',NEW.installments);
 n:=greatest(coalesce(NEW.installments,1),coalesce(array_length(s,1),1));
 IF n<3 THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND active AND 'installments'=ANY(extra_roles)) THEN
  RAISE EXCEPTION '分 % 期要店长操作，或请总经理给你开通「开 3–5 期付款」',n USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM order_payments WHERE order_id=NEW.id) THEN
  RAISE EXCEPTION '这张单已有收款记录，改分期要店长操作' USING ERRCODE='42501'; END IF;
 IF s[1] IS NULL OR s[1]<30 THEN RAISE EXCEPTION '店员开 3 期及以上，首期不能低于 30%%'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(s) v WHERE v IS NULL OR v<5) THEN RAISE EXCEPTION '店员开 3 期及以上，每期不能低于 5%%'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._guard_order_multi_installments() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_guard_order_multi_installments ON public.orders;
CREATE TRIGGER trg_guard_order_multi_installments BEFORE INSERT OR UPDATE ON public.orders
 FOR EACH ROW EXECUTE FUNCTION public._guard_order_multi_installments();
NOTIFY pgrst,'reload schema';
COMMIT;
-- 检查：应看到 1 行，两格都是 true
SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trg_guard_order_multi_installments') AS 数据库已拦,
 (SELECT pg_get_constraintdef(oid) LIKE '%installments%' FROM pg_constraint WHERE conname='profiles_extra_roles_check') AS 可以勾选;
