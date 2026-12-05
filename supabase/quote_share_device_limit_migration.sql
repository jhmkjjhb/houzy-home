-- quote_share_device_limit_migration.sql
-- 2026-12-06 用户要求：发给客户的报价链接（销售报价 + 整装方案）
--  1) 按「设备码」计数（客户浏览器第一次打开时生成的随机编号，换网络不变）：
--     整装方案超过 8 台设备、销售报价超过 5 台设备打开，就自动作废，防止被转发去比价；
--  2) 销售报价不给客户看规格尺寸（model_spec），旧链接也一起去掉。
-- 只统计「输对手机后 4 位」的打开；同一设备重复打开不算；没带设备码（旧页面缓存）不计数。
-- 依赖：quote_share_migration.sql。可重复执行。运行：Supabase SQL Editor → 粘贴全部 → Run

ALTER TABLE public.quote_shares ADD COLUMN IF NOT EXISTS opened_devices text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.quote_shares ADD COLUMN IF NOT EXISTS revoke_reason text;

DROP FUNCTION IF EXISTS public.quote_share_open(uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.quote_share_open(p_id uuid, p_token uuid, p_code text, p_device text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s public.quote_shares; v_left int; v_dev text := btrim(coalesce(p_device, '')); v_max int; v_payload jsonb;
BEGIN
  SELECT * INTO s FROM public.quote_shares WHERE id = p_id AND token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF s.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'revoked', 'reason', s.revoke_reason);
  END IF;
  IF s.expires_at <= now() THEN RETURN jsonb_build_object('status', 'expired'); END IF;
  IF s.locked_until IS NOT NULL AND s.locked_until > now() THEN
    RETURN jsonb_build_object('status', 'locked', 'until', s.locked_until);
  END IF;
  IF coalesce(btrim(p_code), '') IS DISTINCT FROM s.phone_last4 THEN
    v_left := greatest(0, 4 - s.failed_checks);
    UPDATE public.quote_shares SET failed_checks = CASE WHEN s.failed_checks + 1 >= 5 THEN 0 ELSE s.failed_checks + 1 END,
      locked_until = CASE WHEN s.failed_checks + 1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END
    WHERE id = s.id;
    IF s.failed_checks + 1 >= 5 THEN RETURN jsonb_build_object('status', 'locked', 'until', now() + interval '15 minutes'); END IF;
    RETURN jsonb_build_object('status', 'bad_code', 'left', v_left);
  END IF;

  -- 设备计数：整装 8 台、销售报价 5 台；第 (上限+1) 台设备打开即作废
  IF v_dev ~ '^[A-Za-z0-9_-]{16,64}$' THEN
    v_max := CASE WHEN s.payload->>'kind' = 'sales_order_quote' THEN 5 ELSE 8 END;
    IF NOT (v_dev = ANY (s.opened_devices)) THEN
      IF coalesce(array_length(s.opened_devices, 1), 0) >= v_max THEN
        UPDATE public.quote_shares SET revoked_at = now(), revoke_reason = 'too_many_devices' WHERE id = s.id;
        RETURN jsonb_build_object('status', 'revoked', 'reason', 'too_many_devices');
      END IF;
      s.opened_devices := s.opened_devices || v_dev;
    END IF;
  END IF;

  UPDATE public.quote_shares SET failed_checks = 0, locked_until = NULL, view_count = view_count + 1, last_opened_at = now(),
    opened_devices = s.opened_devices WHERE id = s.id;

  v_payload := s.payload;
  IF v_payload->>'kind' = 'sales_order_quote' AND jsonb_typeof(v_payload->'items') = 'array' THEN
    v_payload := jsonb_set(v_payload, '{items}',
      coalesce((SELECT jsonb_agg(x - 'model_spec' ORDER BY n) FROM jsonb_array_elements(v_payload->'items') WITH ORDINALITY AS t(x, n)), '[]'::jsonb));
  END IF;
  RETURN jsonb_build_object('status', 'ok', 'customer_name', s.customer_name, 'phone_mask', s.phone_mask,
    'expires_at', s.expires_at, 'payload', v_payload);
END $$;
REVOKE ALL ON FUNCTION public.quote_share_open(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quote_share_open(uuid, uuid, text, text) TO anon, authenticated;
