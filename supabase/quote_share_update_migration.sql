-- 「发客户看」链接更新成最新报价：同一个链接换内容，有效期、验证码不变；客户页显示「报价已于 X 更新」
-- 在 Supabase SQL Editor 跑一次（要先跑过 quote_share_migration.sql）
CREATE OR REPLACE FUNCTION public.quote_share_update(p_id uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_at timestamptz := now();
  s public.quote_shares;
BEGIN
  IF auth.uid() IS NULL OR NOT public._is_active_staff(1) THEN
    RAISE EXCEPTION 'Employee login required' USING ERRCODE = '42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR jsonb_typeof(p_payload->'plans') <> 'array'
     OR jsonb_array_length(p_payload->'plans') NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION '请至少选一个方案';
  END IF;
  IF octet_length(p_payload::text) > 512 * 1024 THEN RAISE EXCEPTION '方案内容太大'; END IF;
  UPDATE public.quote_shares
     SET payload = p_payload || jsonb_build_object('updated_at', v_at)
   WHERE id = p_id AND owner_id = auth.uid() AND revoked_at IS NULL AND expires_at > now()
  RETURNING * INTO s;
  IF s.id IS NULL THEN RAISE EXCEPTION '这个链接已停用、已过期，或不是你发的，不能更新'; END IF;
  RETURN jsonb_build_object('id', s.id, 'updated_at', v_at);
END $$;
REVOKE ALL ON FUNCTION public.quote_share_update(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quote_share_update(uuid, jsonb) TO authenticated;
