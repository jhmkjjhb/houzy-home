-- 合屋整装公司总账：独立于请款审批；未核对的导入行不计入余额。
BEGIN;

CREATE TABLE IF NOT EXISTS public.company_ledger_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 entry_date date,
 currency text NOT NULL CHECK(currency IN ('CNY','MYR')),
 account_name text NOT NULL DEFAULT '',
 direction text NOT NULL DEFAULT 'out' CHECK(direction IN ('in','out')),
 entry_kind text NOT NULL DEFAULT 'unclassified' CHECK(entry_kind IN
  ('income','operating_expense','capital','shareholder_loan','owner_advance','owner_repayment','intercompany','transfer','fx_exchange','opening_balance','unclassified')),
 amount numeric(14,2) NOT NULL DEFAULT 0 CHECK(amount>=0 AND amount<=100000000),
 category text NOT NULL DEFAULT '',
 description text NOT NULL DEFAULT '',
 counterparty text NOT NULL DEFAULT '',
 project_ref text NOT NULL DEFAULT '',
 voucher_ref text NOT NULL DEFAULT '',
 pair_key text NOT NULL DEFAULT '',
 source_file text NOT NULL DEFAULT '',
 source_sheet text NOT NULL DEFAULT '',
 source_row integer,
 source_key text UNIQUE,
 raw_date text NOT NULL DEFAULT '',
 raw_category text NOT NULL DEFAULT '',
 review_note text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'review' CHECK(status IN ('review','confirmed','void')),
 created_by uuid REFERENCES public.profiles(id),
 updated_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 confirmed_by uuid REFERENCES public.profiles(id),
 confirmed_at timestamptz,
 CHECK(length(description)<=800 AND length(counterparty)<=200 AND length(voucher_ref)<=200 AND length(review_note)<=1000)
);

CREATE INDEX IF NOT EXISTS company_ledger_date_idx ON public.company_ledger_entries(entry_date DESC,created_at DESC);
CREATE INDEX IF NOT EXISTS company_ledger_review_idx ON public.company_ledger_entries(status,currency,entry_date);
CREATE INDEX IF NOT EXISTS company_ledger_pair_idx ON public.company_ledger_entries(pair_key) WHERE pair_key<>'';
ALTER TABLE public.company_ledger_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_ledger_entries FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.company_ledger_entries TO authenticated;
DROP POLICY IF EXISTS company_ledger_finance_access ON public.company_ledger_entries;
CREATE POLICY company_ledger_finance_access ON public.company_ledger_entries FOR SELECT TO authenticated
 USING(public._is_finance());

CREATE OR REPLACE FUNCTION public.company_ledger_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN NEW.created_by:=auth.uid(); END IF;
 NEW.updated_by:=auth.uid();
 IF NEW.status='confirmed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'confirmed') THEN
  NEW.confirmed_by:=auth.uid(); NEW.confirmed_at:=now();
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS company_ledger_touch_trg ON public.company_ledger_entries;
CREATE TRIGGER company_ledger_touch_trg BEFORE INSERT OR UPDATE ON public.company_ledger_entries
 FOR EACH ROW EXECUTE FUNCTION public.company_ledger_touch();
REVOKE ALL ON FUNCTION public.company_ledger_touch() FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS public.company_ledger_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 entry_id uuid NOT NULL,
 actor_id uuid REFERENCES public.profiles(id),
 action text NOT NULL CHECK(action IN ('insert','update')),
 before_data jsonb,
 after_data jsonb NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_ledger_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_ledger_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.company_ledger_audit TO authenticated;
DROP POLICY IF EXISTS company_ledger_audit_read ON public.company_ledger_audit;
CREATE POLICY company_ledger_audit_read ON public.company_ledger_audit FOR SELECT TO authenticated USING(public._is_finance());
CREATE OR REPLACE FUNCTION public.company_ledger_audit_capture()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 INSERT INTO public.company_ledger_audit(entry_id,actor_id,action,before_data,after_data)
 VALUES(NEW.id,auth.uid(),lower(TG_OP),CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS company_ledger_audit_trg ON public.company_ledger_entries;
CREATE TRIGGER company_ledger_audit_trg AFTER INSERT OR UPDATE ON public.company_ledger_entries
 FOR EACH ROW EXECUTE FUNCTION public.company_ledger_audit_capture();
REVOKE ALL ON FUNCTION public.company_ledger_audit_capture() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.company_ledger_import(p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE x jsonb; n integer:=0; skipped integer:=0; v_key text;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '仅公司财务和管理员可操作总账' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>500 THEN RAISE EXCEPTION '每次最多导入500行'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  v_key:=nullif(x->>'source_key','');
  IF v_key IS NULL THEN RAISE EXCEPTION '导入行缺少来源编号'; END IF;
  INSERT INTO public.company_ledger_entries(entry_date,currency,account_name,direction,entry_kind,amount,category,description,counterparty,project_ref,voucher_ref,pair_key,source_file,source_sheet,source_row,source_key,raw_date,raw_category,review_note,status)
  VALUES(nullif(x->>'entry_date','')::date,upper(coalesce(nullif(x->>'currency',''),'CNY')),
   coalesce(x->>'account_name',''),CASE WHEN x->>'direction'='in' THEN 'in' ELSE 'out' END,
   CASE WHEN x->>'entry_kind' IN ('income','operating_expense','capital','shareholder_loan','owner_advance','owner_repayment','intercompany','transfer','fx_exchange','opening_balance') THEN x->>'entry_kind' ELSE 'unclassified' END,
   greatest(0,coalesce(nullif(x->>'amount','')::numeric,0)),coalesce(x->>'category',''),coalesce(x->>'description',''),coalesce(x->>'counterparty',''),coalesce(x->>'project_ref',''),coalesce(x->>'voucher_ref',''),coalesce(x->>'pair_key',''),coalesce(x->>'source_file',''),coalesce(x->>'source_sheet',''),nullif(x->>'source_row','')::integer,v_key,coalesce(x->>'raw_date',''),coalesce(x->>'raw_category',''),coalesce(x->>'review_note','待财务复核'), 'review')
  ON CONFLICT(source_key) DO NOTHING;
  IF FOUND THEN n:=n+1; ELSE skipped:=skipped+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('inserted',n,'skipped',skipped);
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_import(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_import(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.company_ledger_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '仅公司财务和管理员可查看总账' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'review_count',(SELECT count(*) FROM public.company_ledger_entries WHERE status='review'),
  'currencies',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'income',income,'expense',expense,'net',income-expense,'count',entry_count) ORDER BY currency),'[]'::jsonb)
   FROM (SELECT currency,coalesce(sum(amount) FILTER(WHERE direction='in'),0) income,coalesce(sum(amount) FILTER(WHERE direction='out'),0) expense,count(*) entry_count
    FROM public.company_ledger_entries WHERE status='confirmed' GROUP BY currency) q),
  'by_kind',(SELECT coalesce(jsonb_agg(jsonb_build_object('entry_kind',entry_kind,'count',n) ORDER BY entry_kind),'[]'::jsonb) FROM (SELECT entry_kind,count(*) n FROM public.company_ledger_entries WHERE status='review' GROUP BY entry_kind) z));
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_summary() TO authenticated;

CREATE OR REPLACE FUNCTION public.company_ledger_set_status(p_id uuid,p_status text,p_kind text DEFAULT NULL,p_note text DEFAULT NULL,p_date date DEFAULT NULL,p_amount numeric DEFAULT NULL,p_account text DEFAULT NULL,p_description text DEFAULT NULL,p_counterparty text DEFAULT NULL,p_category text DEFAULT NULL,p_voucher text DEFAULT NULL,p_pair text DEFAULT NULL)
RETURNS public.company_ledger_entries LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.company_ledger_entries%ROWTYPE;
BEGIN
 IF NOT public._is_finance() THEN RAISE EXCEPTION '仅公司财务和管理员可操作总账' USING ERRCODE='42501'; END IF;
 IF p_status NOT IN ('review','confirmed','void') THEN RAISE EXCEPTION '状态无效'; END IF;
 IF p_status='confirmed' AND coalesce(p_kind,(SELECT entry_kind FROM public.company_ledger_entries WHERE id=p_id))='unclassified' THEN RAISE EXCEPTION '请先选择账务性质'; END IF;
 UPDATE public.company_ledger_entries SET status=p_status,
  entry_kind=coalesce(p_kind,entry_kind),review_note=coalesce(p_note,review_note),entry_date=coalesce(p_date,entry_date),amount=coalesce(p_amount,amount),
  account_name=coalesce(p_account,account_name),description=coalesce(p_description,description),counterparty=coalesce(p_counterparty,counterparty),category=coalesce(p_category,category),voucher_ref=coalesce(p_voucher,voucher_ref),pair_key=coalesce(p_pair,pair_key)
 WHERE id=p_id RETURNING * INTO r;
 IF r.id IS NULL THEN RAISE EXCEPTION '找不到这条流水'; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.company_ledger_set_status(uuid,text,text,text,date,numeric,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.company_ledger_set_status(uuid,text,text,text,date,numeric,text,text,text,text,text,text) TO authenticated;

COMMIT;
