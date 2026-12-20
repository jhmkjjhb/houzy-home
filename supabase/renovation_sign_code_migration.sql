-- Short codes for addition and deduction signing links: houzyhome.com/s/?Ab3kP9xQ2m
-- instead of two 36-character ids. The code is as secret as the old link and opens the same page,
-- which still asks for the owner's phone last 4 digits before showing amounts or accepting a signature.
-- Old long links keep working. Run after renovation_signing_phone_check. Safe to re-run.
BEGIN;

-- 10 letters/digits taken from a random uuid (about 56 random bits); no symbols, so chat apps link the whole address.
CREATE OR REPLACE FUNCTION public._reno_sign_code() RETURNS text LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT left(translate(encode(uuid_send(gen_random_uuid()),'base64'),'+/','xy'),10);
$$;

ALTER TABLE public.renovation_additions ADD COLUMN IF NOT EXISTS sign_code text NOT NULL DEFAULT public._reno_sign_code();
ALTER TABLE public.renovation_deductions ADD COLUMN IF NOT EXISTS sign_code text NOT NULL DEFAULT public._reno_sign_code();
CREATE UNIQUE INDEX IF NOT EXISTS renovation_additions_sign_code_idx ON public.renovation_additions(sign_code);
CREATE UNIQUE INDEX IF NOT EXISTS renovation_deductions_sign_code_idx ON public.renovation_deductions(sign_code);

-- Returns only what the long link already carried; no customer, project or money data.
CREATE OR REPLACE FUNCTION public.renovation_sign_code_resolve(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('kind',x.kind,'id',x.id,'sign',x.signing_token) FROM (
  SELECT 'addition' kind,a.id,a.signing_token,a.project_id FROM renovation_additions a WHERE a.sign_code=p_code
  UNION ALL
  SELECT 'deduction',d.id,d.signing_token,d.project_id FROM renovation_deductions d WHERE d.sign_code=p_code
 ) x JOIN renovation_projects p ON p.id=x.project_id WHERE p.state<>'draft' LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.renovation_sign_code_resolve(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.renovation_sign_code_resolve(text) TO anon,authenticated;

COMMIT;
NOTIFY pgrst,'reload schema';
