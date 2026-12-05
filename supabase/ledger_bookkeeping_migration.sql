-- 公司总账记账功能（2026-12-05）
-- 1. 每笔流水可以附凭证照片（存在请款单据同一个私有存储里，只有财务能看）
-- 2. 换汇 / 户口之间转账一步记：两边各记一笔、自动配对、写上汇率，直接算已确认
-- 依赖 company_ledger_migration.sql、ledger_every_entry_attributed_migration.sql、renovation_expenses_migration.sql。可重复执行。
BEGIN;

ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS docs jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 凭证照片：只能挂财务自己刚上传的文件，最多 6 张
CREATE OR REPLACE FUNCTION public.company_ledger_set_docs(p_id uuid, p_docs jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '仅公司财务和管理员可操作总账' USING ERRCODE = '42501'; END IF;
 IF jsonb_typeof(p_docs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_docs) > 6 THEN RAISE EXCEPTION '凭证最多 6 张'; END IF;
 FOR d IN SELECT jsonb_array_elements_text(p_docs) LOOP
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'renovation-expenses' AND name = d)
     AND NOT EXISTS (SELECT 1 FROM company_ledger_entries WHERE id = p_id AND docs ? d) THEN
   RAISE EXCEPTION '凭证还没上传好';
  END IF;
  IF split_part(d, '/', 1) <> auth.uid()::text AND NOT EXISTS (SELECT 1 FROM company_ledger_entries WHERE id = p_id AND docs ? d) THEN
   RAISE EXCEPTION '不能用别人的文件当凭证';
  END IF;
 END LOOP;
 UPDATE company_ledger_entries SET docs = p_docs WHERE id = p_id;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这条流水'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_set_docs(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_set_docs(uuid, jsonb) TO authenticated;

-- 换汇 / 转账一步记
-- p_data: {date, from_account, from_currency, from_amount, to_account, to_currency, to_amount, note, docs}
-- 币种不同 = 币种兑换（写汇率），相同 = 账户转账（两边金额必须一样）
CREATE OR REPLACE FUNCTION public.company_ledger_transfer(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
 v_date date := coalesce(nullif(p_data->>'date', '')::date, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 fa text := btrim(coalesce(p_data->>'from_account', '')); ta text := btrim(coalesce(p_data->>'to_account', ''));
 fc text := upper(coalesce(p_data->>'from_currency', '')); tc text := upper(coalesce(p_data->>'to_currency', ''));
 fm numeric := nullif(p_data->>'from_amount', '')::numeric; tm numeric := nullif(p_data->>'to_amount', '')::numeric;
 v_note text := left(btrim(coalesce(p_data->>'note', '')), 300);
 v_docs jsonb := coalesce(p_data->'docs', '[]'::jsonb);
 v_kind text; v_pair text; v_rate text; v_desc text; a uuid; b uuid;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '仅公司财务和管理员可操作总账' USING ERRCODE = '42501'; END IF;
 IF fa = '' OR ta = '' THEN RAISE EXCEPTION '请选转出和转入的户口'; END IF;
 IF fa = ta AND fc = tc THEN RAISE EXCEPTION '转出和转入不能是同一个户口'; END IF;
 IF fc NOT IN ('CNY', 'MYR') OR tc NOT IN ('CNY', 'MYR') THEN RAISE EXCEPTION '币种只能是人民币或马币'; END IF;
 IF fm IS NULL OR fm <= 0 OR tm IS NULL OR tm <= 0 OR fm > 100000000 OR tm > 100000000 THEN RAISE EXCEPTION '请填转出和收到的金额'; END IF;
 IF fc = tc AND fm <> tm THEN RAISE EXCEPTION '同币种转账两边金额要一样（手续费请另记一笔经营费用）'; END IF;
 IF jsonb_typeof(v_docs) IS DISTINCT FROM 'array' OR jsonb_array_length(v_docs) > 6 THEN RAISE EXCEPTION '凭证最多 6 张'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_docs) d WHERE split_part(d, '/', 1) <> auth.uid()::text
            OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'renovation-expenses' AND o.name = d)) THEN
  RAISE EXCEPTION '凭证还没上传好';
 END IF;
 v_kind := CASE WHEN fc <> tc THEN 'fx_exchange' ELSE 'transfer' END;
 v_pair := CASE WHEN fc <> tc THEN 'FX-' ELSE 'TR-' END || to_char(v_date, 'YYYYMMDD') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
 -- 汇率统一写成「1 马币 = x 人民币」，大家看得懂
 v_rate := CASE WHEN fc = 'MYR' AND tc = 'CNY' THEN '汇率 1 马币 = ' || round(tm / fm, 4) || ' 人民币'
                WHEN fc = 'CNY' AND tc = 'MYR' THEN '汇率 1 马币 = ' || round(fm / tm, 4) || ' 人民币' END;
 v_desc := CASE WHEN fc <> tc THEN '换汇：' ELSE '转账：' END || fa || ' → ' || ta;
 INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, docs, status)
  VALUES (v_date, fc, fa, 'out', v_kind, fm, v_desc, ta, v_pair, 'manual:' || gen_random_uuid(), concat_ws(' · ', v_rate, nullif(v_note, '')), v_docs, 'confirmed')
  RETURNING id INTO a;
 INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, docs, status)
  VALUES (v_date, tc, ta, 'in', v_kind, tm, v_desc, fa, v_pair, 'manual:' || gen_random_uuid(), concat_ws(' · ', v_rate, nullif(v_note, '')), v_docs, 'confirmed')
  RETURNING id INTO b;
 RETURN jsonb_build_object('out_id', a, 'in_id', b, 'pair_key', v_pair, 'rate', v_rate);
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_transfer(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_transfer(jsonb) TO authenticated;
COMMIT;
