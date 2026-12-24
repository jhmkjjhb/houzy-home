-- 「AI 翻译本页」加到财务、整装订单、工地动态（2026-12-24）。可以重复执行。
BEGIN;
-- 谁能点：在职店员以上，加上财务和监理（工厂、物流、仓库、客户不行）
CREATE OR REPLACE FUNCTION public.ui_translation_can_note()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.active = true
   AND (auth_user_level() >= 1 OR p.role::text IN ('finance','supervisor') OR 'finance' = ANY(p.extra_roles) OR 'supervisor' = ANY(p.extra_roles)));
$$;
REVOKE ALL ON FUNCTION public.ui_translation_can_note() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ui_translation_can_note() TO authenticated;
-- 要遮住的名字：加上整装客户和地址、收款人、班组、监理、签字人、厂家。收款人这类至少 3 个字才遮，免得「油漆」「水电」也被当成人名
CREATE OR REPLACE FUNCTION public.ui_translation_private_words(p_texts text[])
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT DISTINCT w FROM (
   SELECT btrim(name::text) w, 2 least_len FROM customers UNION ALL SELECT btrim(address::text), 4 FROM customers
   UNION ALL SELECT btrim(name::text), 2 FROM profiles UNION ALL SELECT btrim(name::text), 2 FROM referrers
   UNION ALL SELECT btrim(customer_name), 2 FROM renovation_projects UNION ALL SELECT btrim(address), 4 FROM renovation_projects
   UNION ALL SELECT btrim(name), 2 FROM renovation_site_supervisors UNION ALL SELECT btrim(name), 3 FROM renovation_crews
   UNION ALL SELECT btrim(payee), 3 FROM renovation_expenses UNION ALL SELECT btrim(advanced_by), 2 FROM renovation_expenses
   UNION ALL SELECT btrim(payee), 3 FROM renovation_pay_contracts UNION ALL SELECT btrim(assignee), 3 FROM renovation_work_orders
   UNION ALL SELECT btrim(signer_name), 2 FROM renovation_custom_confirmations UNION ALL SELECT btrim(signer_name), 2 FROM renovation_party_signoffs
   UNION ALL SELECT btrim(name), 3 FROM suppliers UNION ALL SELECT btrim(contact_name), 2 FROM suppliers) p
 WHERE length(w) >= least_len AND w !~ '^[0-9\s]+$' AND EXISTS (SELECT 1 FROM unnest(p_texts) t WHERE strpos(lower(t), lower(w)) > 0);
$$;
REVOKE ALL ON FUNCTION public.ui_translation_private_words(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ui_translation_private_words(text[]) TO service_role;
COMMIT;
