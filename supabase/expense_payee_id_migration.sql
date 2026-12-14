-- 请款收款人 IC / 护照号（2026-12-14）
-- 对私（个人户）付款要留收款人 IC / 护照号。敏感资料单独存一张表：
-- 财务、该门店店长看全号；提交人自己只看后 4 位；其他人看不到。推送、列表不带全号。
-- 依赖 renovation_expenses_migration.sql。可重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.expense_payee_ids (
 expense_id uuid PRIMARY KEY REFERENCES public.renovation_expenses(id) ON DELETE CASCADE,
 id_no text NOT NULL CHECK (length(id_no) BETWEEN 1 AND 40),
 updated_by uuid REFERENCES public.profiles(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.expense_payee_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expense_payee_ids FROM PUBLIC, anon, authenticated;

-- 填 / 改 / 清空（传空字符串 = 删除）：提交人、财务、该门店店长可以
CREATE OR REPLACE FUNCTION public.expense_payee_id_set(p_id uuid, p_no text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e renovation_expenses; v text := upper(regexp_replace(btrim(coalesce(p_no, '')), '\s+', ' ', 'g'));
BEGIN
 SELECT * INTO e FROM renovation_expenses WHERE id = p_id;
 IF e.id IS NULL OR NOT (e.created_by = auth.uid() OR public._is_finance() OR public._expense_manager(e.store_id)) THEN
  RAISE EXCEPTION '没有权限';
 END IF;
 IF length(v) > 40 THEN RAISE EXCEPTION 'IC / 护照号太长'; END IF;
 IF v = '' THEN DELETE FROM expense_payee_ids WHERE expense_id = p_id; RETURN; END IF;
 INSERT INTO expense_payee_ids(expense_id, id_no, updated_by) VALUES (p_id, v, auth.uid())
 ON CONFLICT (expense_id) DO UPDATE SET id_no = EXCLUDED.id_no, updated_by = EXCLUDED.updated_by, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.expense_payee_id_set(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_payee_id_set(uuid, text) TO authenticated;

-- 读：{请款id: 号码}。财务 / 该门店店长 = 全号；提交人 = ****后4位；其他人不返回
CREATE OR REPLACE FUNCTION public.expense_payee_ids(p_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_object_agg(e.id,
   CASE WHEN public._is_finance() OR public._expense_manager(e.store_id) THEN i.id_no ELSE '****' || right(i.id_no, 4) END), '{}'::jsonb)
 FROM expense_payee_ids i JOIN renovation_expenses e ON e.id = i.expense_id
 WHERE i.expense_id = ANY(p_ids)
   AND (public._is_finance() OR public._expense_manager(e.store_id) OR e.created_by = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.expense_payee_ids(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expense_payee_ids(uuid[]) TO authenticated;
COMMIT;
