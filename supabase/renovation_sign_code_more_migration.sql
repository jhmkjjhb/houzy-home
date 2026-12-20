-- Short codes for the other three signing links: contract, custom-order confirmation and worker/factory sign-off.
-- Same /s/?<code> address as additions and deductions. Each page keeps its own check (owner phone last 4,
-- or the separately sent 4-digit code) before showing anything. Old long links keep working.
-- Run after renovation_sign_code_migration. Safe to re-run.
BEGIN;

ALTER TABLE public.renovation_contract_esigns ADD COLUMN IF NOT EXISTS sign_code text NOT NULL DEFAULT public._reno_sign_code();
ALTER TABLE public.renovation_custom_confirmations ADD COLUMN IF NOT EXISTS sign_code text NOT NULL DEFAULT public._reno_sign_code();
ALTER TABLE public.renovation_party_signoffs ADD COLUMN IF NOT EXISTS sign_code text NOT NULL DEFAULT public._reno_sign_code();
CREATE UNIQUE INDEX IF NOT EXISTS renovation_contract_esigns_sign_code_idx ON public.renovation_contract_esigns(sign_code);
CREATE UNIQUE INDEX IF NOT EXISTS renovation_custom_confirmations_sign_code_idx ON public.renovation_custom_confirmations(sign_code);
CREATE UNIQUE INDEX IF NOT EXISTS renovation_party_signoffs_sign_code_idx ON public.renovation_party_signoffs(sign_code);

-- Returns only what the long link already carried. Contracts are signed while the project is still a draft,
-- so the draft rule applies to additions and deductions only, as on their own pages.
CREATE OR REPLACE FUNCTION public.renovation_sign_code_resolve(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('kind',x.kind,'id',x.id,'sign',x.signing_token) FROM (
  SELECT 'addition' kind,a.id,a.signing_token FROM renovation_additions a JOIN renovation_projects p ON p.id=a.project_id WHERE a.sign_code=p_code AND p.state<>'draft'
  UNION ALL
  SELECT 'deduction',d.id,d.signing_token FROM renovation_deductions d JOIN renovation_projects p ON p.id=d.project_id WHERE d.sign_code=p_code AND p.state<>'draft'
  UNION ALL
  SELECT 'contract',e.id,e.signing_token FROM renovation_contract_esigns e WHERE e.sign_code=p_code
  UNION ALL
  SELECT 'custom',c.id,c.signing_token FROM renovation_custom_confirmations c WHERE c.sign_code=p_code
  UNION ALL
  SELECT 'party',s.id,s.signing_token FROM renovation_party_signoffs s WHERE s.sign_code=p_code
 ) x LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.renovation_sign_code_resolve(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.renovation_sign_code_resolve(text) TO anon,authenticated;

COMMIT;
NOTIFY pgrst,'reload schema';
