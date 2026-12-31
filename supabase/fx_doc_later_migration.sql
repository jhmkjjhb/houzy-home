-- 换汇（马币 ↔ 人民币）先入账、发票后补（2027-01-01，用户要求）。可重复运行。
-- 没传凭证的换汇标「待补」，财务首页和每周一推送提醒，补上凭证或作废后自动消掉。以前记的换汇不追。
BEGIN;
ALTER TABLE public.company_ledger_entries ADD COLUMN IF NOT EXISTS doc_due boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public._company_ledger_doc_due() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.doc_due AND (NEW.status = 'void' OR jsonb_array_length(coalesce(NEW.docs, '[]'::jsonb)) > 0) THEN NEW.doc_due := false; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS company_ledger_doc_due_trg ON public.company_ledger_entries;
CREATE TRIGGER company_ledger_doc_due_trg BEFORE INSERT OR UPDATE ON public.company_ledger_entries FOR EACH ROW EXECUTE FUNCTION public._company_ledger_doc_due();

CREATE OR REPLACE FUNCTION public.company_ledger_transfer(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 a := public._ledger_open_uob(fa, fc, 'out', fm, v_date, p_data->>'same');
 IF a IS NOT NULL THEN UPDATE company_ledger_entries SET entry_kind = v_kind, pair_key = v_pair, status = 'confirmed', counterparty = CASE WHEN counterparty = '' THEN ta ELSE counterparty END,
   review_note = left(concat_ws(' · ', nullif(review_note, ''), v_desc, v_rate, nullif(v_note, '')), 1000), docs = coalesce(docs, '[]'::jsonb) || v_docs WHERE id = a;
 ELSE
  INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, docs, status)
  VALUES (v_date, fc, fa, 'out', v_kind, fm, v_desc, ta, v_pair, 'manual:' || gen_random_uuid(), concat_ws(' · ', v_rate, nullif(v_note, '')), v_docs, 'confirmed')
  RETURNING id INTO a;
 END IF;
 b := public._ledger_open_uob(ta, tc, 'in', tm, v_date, p_data->>'same');
 IF b IS NOT NULL THEN UPDATE company_ledger_entries SET entry_kind = v_kind, pair_key = v_pair, status = 'confirmed', counterparty = CASE WHEN counterparty = '' THEN fa ELSE counterparty END,
   review_note = left(concat_ws(' · ', nullif(review_note, ''), v_desc, v_rate, nullif(v_note, '')), 1000), docs = coalesce(docs, '[]'::jsonb) || v_docs WHERE id = b;
 ELSE
  INSERT INTO company_ledger_entries(entry_date, currency, account_name, direction, entry_kind, amount, description, counterparty, pair_key, source_key, review_note, docs, status)
  VALUES (v_date, tc, ta, 'in', v_kind, tm, v_desc, fa, v_pair, 'manual:' || gen_random_uuid(), concat_ws(' · ', v_rate, nullif(v_note, '')), v_docs, 'confirmed')
  RETURNING id INTO b;
 END IF;
 -- 换汇先入账、凭证后补：没传凭证就在付出那一边记「待补」，补上后自动消掉
 IF v_kind = 'fx_exchange' THEN UPDATE company_ledger_entries SET doc_due = true WHERE id = a AND jsonb_array_length(coalesce(docs, '[]'::jsonb)) = 0; END IF;
 RETURN jsonb_build_object('out_id', a, 'in_id', b, 'pair_key', v_pair, 'rate', v_rate);
END $function$;

CREATE OR REPLACE FUNCTION public._finance_unattributed()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT jsonb_build_object(
  'expense_no_dest', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND direction = 'out' AND entry_kind = 'operating_expense' AND expense_id IS NULL AND asset_id IS NULL),
  'income_no_source', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND direction = 'in' AND entry_kind = 'income' AND income_project_id IS NULL AND income_order_id IS NULL AND btrim(income_note) = ''),
  'unclassified', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind = 'unclassified'),
  'no_person', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind IN ('capital', 'owner_advance', 'owner_repayment', 'shareholder_loan') AND btrim(counterparty) = ''),
  'no_pair', (SELECT count(*) FROM company_ledger_entries WHERE status <> 'void' AND entry_kind IN ('fx_exchange', 'transfer', 'intercompany') AND btrim(pair_key) = '' AND btrim(counterparty) = ''),
  'fx_no_doc', (SELECT count(*) FROM company_ledger_entries WHERE doc_due),
  'paid_no_account', (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND paid_account IS NULL AND source <> 'ledger'),
  'paid_not_banked', (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND bank_status IS DISTINCT FROM 'ok' AND paid_on < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 7));
$function$;

CREATE OR REPLACE FUNCTION public._push_unattributed_digest()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c jsonb := public._finance_unattributed(); ledger int; parts text;
BEGIN
 ledger := (c->>'expense_no_dest')::int + (c->>'income_no_source')::int + (c->>'unclassified')::int + (c->>'no_person')::int + (c->>'no_pair')::int;
 parts := concat_ws(' · ',
  nullif((c->>'expense_no_dest') || ' 笔支出没归处', '0 笔支出没归处'),
  nullif((c->>'income_no_source') || ' 笔进账没来由', '0 笔进账没来由'),
  nullif((c->>'unclassified') || ' 笔没分类', '0 笔没分类'),
  nullif((c->>'no_person') || ' 笔没写是谁', '0 笔没写是谁'),
  nullif((c->>'no_pair') || ' 笔换汇 / 转账没配对', '0 笔换汇 / 转账没配对'));
 IF ledger > 0 THEN
  PERFORM _push_send(_push_finance(), '📒 公司总账还有 ' || ledger || ' 笔没归', parts || ' · 打开总账，筛「还没归的」逐笔补上',
   '/portal/company-ledger.html', 'unattr-ledger-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
 END IF;
 -- 换汇待补发票：不急，每周一提醒一次，补完就不发
 IF (c->>'fx_no_doc')::int > 0 AND extract(isodow FROM now() AT TIME ZONE 'Asia/Kuala_Lumpur') = 1 THEN
  PERFORM _push_send(_push_finance(), '🧾 ' || (c->>'fx_no_doc') || ' 笔换汇还没补发票', '钱已经入账，发票 / 凭证拿到后点进去补上',
   '/portal/company-ledger.html?todo=doc', 'fx-doc-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
 END IF;
 IF (c->>'paid_no_account')::int + (c->>'paid_not_banked')::int > 0 THEN
  PERFORM _push_send(_push_finance(), '💳 已付款还有 ' || ((c->>'paid_no_account')::int + (c->>'paid_not_banked')::int) || ' 笔没对清',
   concat_ws(' · ', nullif((c->>'paid_no_account') || ' 笔没选付款户口', '0 笔没选付款户口'), nullif((c->>'paid_not_banked') || ' 笔付款超过 7 天还没对银行流水', '0 笔付款超过 7 天还没对银行流水')),
   '/portal/finance.html?tab=bankout', 'unattr-bank-' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYYMMDD'));
 END IF;
END $function$;

REVOKE ALL ON FUNCTION public._company_ledger_doc_due(), public._finance_unattributed(), public._push_unattributed_digest(), public.company_ledger_transfer(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._company_ledger_doc_due(), public._finance_unattributed(), public._push_unattributed_digest() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.company_ledger_transfer(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
