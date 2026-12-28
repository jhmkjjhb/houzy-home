-- 员工首页的 AI 问候：云端函数 staff-greeting 每天写一次，全公司共用。不存任何人的名字。可以重复执行。
BEGIN;
CREATE TABLE IF NOT EXISTS public.staff_greetings (
 day date PRIMARY KEY,
 lines jsonb,                       -- {"5":[[简,繁,英,马,泰],…],"9":…}；写好以前是空的
 facts jsonb,                       -- 当天给 AI 的事实（日期、天气、节日），方便核对
 tries int NOT NULL DEFAULT 0,
 started_at timestamptz,
 made_at timestamptz
);
ALTER TABLE public.staff_greetings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_greetings FROM PUBLIC, anon, authenticated;

-- 在职员工读今天的；make = 今天的还没写，可以请云端函数写（一天最多试 3 次，每次隔 10 分钟）
CREATE OR REPLACE FUNCTION public.staff_greeting_today()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; g staff_greetings;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.active = true AND p.role::text NOT IN ('customer','supplier')) THEN
  RETURN NULL;
 END IF;
 SELECT * INTO g FROM staff_greetings WHERE day = d;
 RETURN jsonb_build_object('day', d, 'lines', g.lines,
  'make', g.lines IS NULL AND coalesce(g.tries, 0) < 3 AND (g.started_at IS NULL OR g.started_at < now() - interval '10 minutes'));
END;$$;
REVOKE ALL ON FUNCTION public.staff_greeting_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_greeting_today() TO authenticated;

-- 以下两个只给云端函数用。同一时间只让一个人触发，不重复花钱
CREATE OR REPLACE FUNCTION public.staff_greeting_reserve()
RETURNS date LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; r date;
BEGIN
 INSERT INTO staff_greetings(day) VALUES (d) ON CONFLICT DO NOTHING;
 UPDATE staff_greetings SET tries = tries + 1, started_at = now()
  WHERE day = d AND lines IS NULL AND tries < 3 AND (started_at IS NULL OR started_at < now() - interval '10 minutes') RETURNING day INTO r;
 IF r IS NOT NULL THEN DELETE FROM staff_greetings WHERE day < d - 30; END IF;
 RETURN r;
END;$$;
CREATE OR REPLACE FUNCTION public.staff_greeting_save(p_day date, p_lines jsonb, p_facts jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
 UPDATE staff_greetings SET lines = p_lines, facts = p_facts, made_at = now() WHERE day = p_day AND lines IS NULL;
$$;
REVOKE ALL ON FUNCTION public.staff_greeting_reserve() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_greeting_save(date, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_greeting_reserve() TO service_role;
GRANT EXECUTE ON FUNCTION public.staff_greeting_save(date, jsonb, jsonb) TO service_role;
COMMIT;
