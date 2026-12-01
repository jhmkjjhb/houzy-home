-- 手机推送提醒（2026-12-01）
-- 员工在手机 / 电脑上点「开启手机提醒」后，有这几件事就响铃弹通知（锁屏也能收到）：
--  · 新商品订单、新整装订单 → 本店店长、本区域区域经理、总经理 / 管理员
--  · 新收款（整装）待对账 → 财务（主职位或兼任财务）
--  · 新请款待批准 → 能批这家门店的人（本店店长、区域经理、总经理及以上）
--  · 请款已批准待付款 → 财务
-- 发送：数据库触发器 → pg_net 调云端函数 push-notify（密钥放在 vault 的 push_hook_secret）。
-- 提醒发不出去不影响下单 / 收款 / 请款本身。可重复执行。
-- 运行前先执行一次（密钥由 Claude 另给，不写在这个文件里）：
--   SELECT vault.create_secret('<PUSH_HOOK_SECRET>', 'push_hook_secret');
BEGIN;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
 endpoint text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 p256dh text NOT NULL,
 auth text NOT NULL,
 device text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 last_ok_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions(user_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT SELECT ON public.push_subscriptions TO authenticated;
DROP POLICY IF EXISTS push_subs_own ON public.push_subscriptions;
CREATE POLICY push_subs_own ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 员工登记 / 取消这台设备
CREATE OR REPLACE FUNCTION public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_device text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND active AND role NOT IN ('customer','supplier','logistics')) THEN
  RAISE EXCEPTION '只有在职员工可以开启提醒'; END IF;
 IF coalesce(p_endpoint, '') !~ '^https://' OR length(p_endpoint) > 1000 OR coalesce(p_p256dh, '') = '' OR coalesce(p_auth, '') = '' THEN
  RAISE EXCEPTION '提醒登记信息不对'; END IF;
 INSERT INTO push_subscriptions(endpoint, user_id, p256dh, auth, device) VALUES (p_endpoint, auth.uid(), p_p256dh, p_auth, left(coalesce(p_device, ''), 120))
 ON CONFLICT (endpoint) DO UPDATE SET user_id = auth.uid(), p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, device = EXCLUDED.device;
END $$;
REVOKE ALL ON FUNCTION public.push_subscribe(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_subscribe(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.push_unsubscribe(p_endpoint text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 DELETE FROM push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.push_unsubscribe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_unsubscribe(text) TO authenticated;

-- 发送：只发给开启过提醒的人；任何错误都吞掉，绝不影响原来的操作
CREATE OR REPLACE FUNCTION public._push_send(p_users uuid[], p_title text, p_body text, p_url text, p_tag text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u uuid[]; s text;
BEGIN
 SELECT array_agg(DISTINCT x) INTO u FROM unnest(p_users) x
  WHERE x IS DISTINCT FROM auth.uid() AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = x);
 IF u IS NULL THEN RETURN; END IF;
 SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name = 'push_hook_secret';
 IF s IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(
  url := 'https://csabbxiijzghooppayae.supabase.co/functions/v1/push-notify',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
  body := jsonb_build_object('user_ids', to_jsonb(u), 'title', p_title, 'body', p_body, 'url', p_url, 'tag', p_tag),
  timeout_milliseconds := 10000);
EXCEPTION WHEN others THEN RETURN;
END $$;
REVOKE ALL ON FUNCTION public._push_send(uuid[], text, text, text, text) FROM PUBLIC, anon, authenticated;

-- 收件人
CREATE OR REPLACE FUNCTION public._push_managers(p_store uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(array_agg(p.id), '{}') FROM profiles p LEFT JOIN stores s ON s.id = p_store
 WHERE p.active AND (p.role IN ('general_manager','admin','superadmin')
  OR (p.role = 'store_manager' AND p.store_id = p_store)
  OR (p.role = 'regional_manager' AND p.region = s.region));
$$;
CREATE OR REPLACE FUNCTION public._push_finance()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(array_agg(p.id), '{}') FROM profiles p
 WHERE p.active AND (p.role = 'finance' OR coalesce(to_jsonb(p)->'extra_roles', '[]'::jsonb) ? 'finance');
$$;
REVOKE ALL ON FUNCTION public._push_managers(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_finance() FROM PUBLIC, anon, authenticated;

-- 新商品订单
CREATE OR REPLACE FUNCTION public._push_on_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 PERFORM _push_send(_push_managers(NEW.store_id), '🛒 新订单 ' || NEW.order_no,
  coalesce((SELECT name FROM customers WHERE id = NEW.customer_id), '') || coalesce(' · ' || (SELECT name FROM stores WHERE id = NEW.store_id), ''),
  '/portal/staff.html', 'order-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_order ON public.orders;
CREATE TRIGGER push_on_order AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public._push_on_order();

-- 新整装订单
CREATE OR REPLACE FUNCTION public._push_on_project() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 PERFORM _push_send(_push_managers(NEW.store_id), '🏠 新整装订单 ' || NEW.contract_no, NEW.customer_name || ' · ' || NEW.address,
  '/portal/renovation.html#' || NEW.id, 'reno-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_project ON public.renovation_projects;
CREATE TRIGGER push_on_project AFTER INSERT ON public.renovation_projects FOR EACH ROW EXECUTE FUNCTION public._push_on_project();

-- 新收款待对账
CREATE OR REPLACE FUNCTION public._push_on_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p renovation_projects;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id = NEW.project_id;
 PERFORM _push_send(_push_finance(), CASE WHEN NEW.kind = 'refund' THEN '↩️ 新退款待对账 RM ' ELSE '💰 新收款待对账 RM ' END || to_char(NEW.amount, 'FM999,999,990.00'),
  coalesce(p.contract_no, '') || ' · ' || coalesce(p.customer_name, '') || ' · 参考号 ' || NEW.reference,
  '/portal/finance.html?tab=recon', 'pay-' || NEW.id);
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_payment ON public.renovation_payments;
CREATE TRIGGER push_on_payment AFTER INSERT ON public.renovation_payments FOR EACH ROW EXECUTE FUNCTION public._push_on_payment();

-- 请款：新提交 → 批准的人；批准了 → 财务付款
CREATE OR REPLACE FUNCTION public._push_on_expense() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE who text := coalesce((SELECT name FROM profiles WHERE id = NEW.created_by), ''); amt text := 'RM ' || to_char(NEW.amount, 'FM999,999,990.00');
BEGIN
 IF NEW.status = 'pending' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'pending') THEN
  PERFORM _push_send(_push_managers(NEW.store_id), '🧾 新请款待批准 ' || amt, who || ' · ' || NEW.payee, '/portal/finance.html?tab=approve', 'exp-' || NEW.id);
 ELSIF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
  PERFORM _push_send(_push_finance(), '💸 请款已批准，待付款 ' || amt, who || ' · ' || NEW.payee, '/portal/finance.html?tab=pay', 'exp-' || NEW.id);
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_on_expense ON public.renovation_expenses;
CREATE TRIGGER push_on_expense AFTER INSERT OR UPDATE OF status ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._push_on_expense();

-- 员工点「发一条测试」：只发给自己
CREATE OR REPLACE FUNCTION public.push_test()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = auth.uid()) THEN RAISE EXCEPTION '这台设备还没开启提醒'; END IF;
 SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name = 'push_hook_secret';
 IF s IS NULL THEN RAISE EXCEPTION '提醒服务还没配置好（缺 push_hook_secret）'; END IF;
 PERFORM net.http_post(url := 'https://csabbxiijzghooppayae.supabase.co/functions/v1/push-notify',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
  body := jsonb_build_object('user_ids', jsonb_build_array(auth.uid()), 'title', '🔔 HOUZY 测试提醒', 'body', '收到这条，说明手机提醒已经开好了。', 'url', '/portal/staff.html', 'tag', 'test'),
  timeout_milliseconds := 10000);
END $$;
REVOKE ALL ON FUNCTION public.push_test() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_test() TO authenticated;

COMMIT;
