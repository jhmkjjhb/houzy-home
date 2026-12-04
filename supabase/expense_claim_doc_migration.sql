-- 监理请款必须带工人的请款单（2026-12-04 重做）
-- 工人 / 师傅写明做了哪些活、数量、金额、日期、签名；单据类型 'claim'。可重复执行。
BEGIN;
DO $$ DECLARE c text; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.renovation_expenses'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%doc_type%' LOOP
    EXECUTE format('ALTER TABLE public.renovation_expenses DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.renovation_expenses ADD CONSTRAINT renovation_expenses_doc_type_check CHECK (doc_type IN ('invoice','receipt','voucher','claim'));

CREATE OR REPLACE FUNCTION public._expense_supervisor_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.doc_type IS DISTINCT FROM 'claim' AND EXISTS (SELECT 1 FROM profiles WHERE id = NEW.created_by AND role = 'supervisor') THEN
    RAISE EXCEPTION '监理请款要上传工人的请款单（单据类型选「工人请款单」）';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_supervisor_claim ON public.renovation_expenses;
CREATE TRIGGER expense_supervisor_claim BEFORE INSERT ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_supervisor_claim();
COMMIT;
