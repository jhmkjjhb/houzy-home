-- 删除整装「合同草稿」（2026-12-01）
-- 只能删 state='draft' 的项目；业主已签名、已有收款 / 支出 / 增减项 / 子单等实际记录的，一律不删。
-- 删除前把项目整行存进 renovation_deleted_drafts 备查（只有总经理及以上能看）。
-- 可重复执行。
BEGIN;

CREATE TABLE IF NOT EXISTS public.renovation_deleted_drafts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 project_id uuid NOT NULL,
 contract_no text NOT NULL,
 customer_name text NOT NULL,
 store_id uuid,
 project jsonb NOT NULL,
 deleted_by uuid NOT NULL,
 deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.renovation_deleted_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renovation_deleted_drafts FROM anon, authenticated;
GRANT SELECT ON public.renovation_deleted_drafts TO authenticated;
DROP POLICY IF EXISTS reno_deleted_drafts_read ON public.renovation_deleted_drafts;
CREATE POLICY reno_deleted_drafts_read ON public.renovation_deleted_drafts FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true
   AND p.role IN ('general_manager','admin','superadmin')));

CREATE OR REPLACE FUNCTION public.renovation_delete_draft(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.renovation_projects;
BEGIN
 SELECT * INTO r FROM public.renovation_projects WHERE id = p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这个项目，可能已经删除'; END IF;
 -- 创建人本人（店员）或本店店长及以上
 IF NOT public._reno_access(r.store_id, r.created_by) THEN RAISE EXCEPTION '没有权限删除这个项目'; END IF;
 IF r.state <> 'draft' THEN RAISE EXCEPTION '合同已确认，不能删除，只有草稿可以删'; END IF;
 IF EXISTS (SELECT 1 FROM public.renovation_contract_esigns WHERE project_id = p_id AND status IN ('signed','countersigned')) THEN
  RAISE EXCEPTION '业主已经签名，不能删除'; END IF;

 INSERT INTO public.renovation_deleted_drafts(project_id, contract_no, customer_name, store_id, project, deleted_by)
 VALUES (r.id, r.contract_no, r.customer_name, r.store_id, to_jsonb(r), auth.uid());

 -- 草稿阶段的附属记录：操作记录、未签的签署链接、未开始的子单、监理指派（设计图纸会随项目自动删除）
 DELETE FROM public.renovation_audit WHERE project_id = p_id;
 DELETE FROM public.renovation_contract_esigns WHERE project_id = p_id;
 DELETE FROM public.renovation_work_orders WHERE project_id = p_id AND status = 'draft';
 DELETE FROM public.renovation_site_supervisors WHERE project_id = p_id;

 BEGIN
  DELETE FROM public.renovation_projects WHERE id = p_id;
 EXCEPTION WHEN foreign_key_violation THEN
  RAISE EXCEPTION '这个草稿已经有收款、支出、增减项、子单或工地记录，不能删除。请先处理这些记录，或联系管理员。';
 END;
END $$;
REVOKE ALL ON FUNCTION public.renovation_delete_draft(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renovation_delete_draft(uuid) TO authenticated;

COMMIT;
