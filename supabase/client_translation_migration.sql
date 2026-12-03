-- Cache AI translations for customer renovation pages and cap public usage.
BEGIN;

CREATE TABLE IF NOT EXISTS public.client_translation_cache (
 source_hash text PRIMARY KEY CHECK (source_hash ~ '^[a-f0-9]{64}$'),
 english text NOT NULL CHECK (length(english) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.client_translation_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_translation_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.client_translation_cache TO service_role;

CREATE TABLE IF NOT EXISTS public.client_translation_usage (
 usage_day date NOT NULL,
 token_hash text NOT NULL CHECK (token_hash = '*' OR token_hash ~ '^[a-f0-9]{64}$'),
 calls integer NOT NULL DEFAULT 0,
 characters integer NOT NULL DEFAULT 0,
 PRIMARY KEY (usage_day, token_hash)
);
ALTER TABLE public.client_translation_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_translation_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.client_translation_usage TO service_role;

CREATE OR REPLACE FUNCTION public.client_translation_reserve(p_token_hash text, p_characters integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
        used_token integer; calls_token integer; used_global integer;
BEGIN
 IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
    OR p_characters IS NULL OR p_characters NOT BETWEEN 1 AND 1800 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('client_translation_usage'));
 SELECT characters, calls INTO used_token, calls_token FROM public.client_translation_usage
   WHERE usage_day=d AND token_hash=p_token_hash;
 SELECT characters INTO used_global FROM public.client_translation_usage
   WHERE usage_day=d AND token_hash='*';
 IF coalesce(used_token,0)+p_characters>12000 OR coalesce(calls_token,0)>=80
    OR coalesce(used_global,0)+p_characters>200000 THEN RETURN false; END IF;
 INSERT INTO public.client_translation_usage(usage_day,token_hash,calls,characters)
 VALUES(d,p_token_hash,1,p_characters)
 ON CONFLICT(usage_day,token_hash) DO UPDATE SET calls=client_translation_usage.calls+1,
   characters=client_translation_usage.characters+EXCLUDED.characters;
 INSERT INTO public.client_translation_usage(usage_day,token_hash,calls,characters)
 VALUES(d,'*',1,p_characters)
 ON CONFLICT(usage_day,token_hash) DO UPDATE SET calls=client_translation_usage.calls+1,
   characters=client_translation_usage.characters+EXCLUDED.characters;
 RETURN true;
END;$$;
REVOKE ALL ON FUNCTION public.client_translation_reserve(text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.client_translation_reserve(text,integer) TO service_role;
COMMIT;
