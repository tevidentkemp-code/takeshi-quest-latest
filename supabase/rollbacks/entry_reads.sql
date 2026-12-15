-- Requires separate approval. Reopens the previous browser-read paths.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE t text;
BEGIN
 IF NOT EXISTS(SELECT FROM pg_db_role_setting s,unnest(setconfig) x WHERE x='pgrst.db_pre_request=public.sq_require_player'
   AND setrole='authenticator'::regrole) THEN RAISE EXCEPTION 'Unexpected read hook'; END IF;
 FOR t IN SELECT tablename FROM pg_policies WHERE schemaname='public' AND policyname='sq_link_required' LOOP
   EXECUTE format('DROP POLICY IF EXISTS sq_member_select ON public.%I',t);
   EXECUTE format('DROP POLICY sq_link_required ON public.%I',t);
 END LOOP;
END $$;
ALTER ROLE authenticator RESET pgrst.db_pre_request;
DROP FUNCTION public.sq_require_player();
DROP FUNCTION private.sq_can_read();
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
COMMIT;
