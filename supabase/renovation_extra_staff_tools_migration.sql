-- renovation_extra_staff_tools_migration.sql
-- 2026-12-23 兼任「店员」的人开整装单后，也能：选内部监理、看师傅名单、检查师傅撞期（和主职位是店员的一样）。
--  只加不减；改师傅名单仍然只有店长或上级可以。
-- 依赖：staff_extra_staff_migration.sql。可重复运行。运行：Supabase SQL Editor → 粘贴全部 → Run
-- 做法：读线上当前版本，只把「主职位在名单里」改成「主职位在名单里，或兼任店员」；改不到会报错并全部撤回。
DO $mig$
DECLARE
  x text; f regprocedure; def text; n int := 0;
  fns text[] := ARRAY[
    'public.renovation_supervisor_candidates()',
    'public._reno_crew_visible(uuid)',
    'public.renovation_crew_busy(jsonb,uuid)'
  ];
BEGIN
  FOREACH x IN ARRAY fns LOOP
    f := x::regprocedure;
    def := pg_get_functiondef(f);
    IF def LIKE '%''staff''=ANY(%' THEN RAISE NOTICE '已改过，跳过 %', x; CONTINUE; END IF;
    def := regexp_replace(def, '(\w+\.)?role\s+(NOT\s+)?IN\s*\(\s*''staff''',
      '(CASE WHEN ''staff''=ANY(\1extra_roles) AND coalesce(\1active,true) THEN ''staff'' ELSE \1role END) \2IN (''staff''', 'g');
    IF def NOT LIKE '%''staff''=ANY(%' THEN RAISE EXCEPTION '没找到店员条件：%', x; END IF;
    EXECUTE def; n := n + 1;
  END LOOP;
  RAISE NOTICE '共改 % 个函数', n;
END $mig$;

-- 检查（应看到 3 行，都是 true）：
SELECT p.proname, p.prosrc LIKE '%''staff''=ANY(%' AS has_extra_staff
FROM pg_proc p WHERE p.oid IN ('public.renovation_supervisor_candidates()'::regprocedure, 'public._reno_crew_visible(uuid)'::regprocedure, 'public.renovation_crew_busy(jsonb,uuid)'::regprocedure);
