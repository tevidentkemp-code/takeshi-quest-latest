-- Install only after the signed-in client and the verified Edge function are live.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF EXISTS(SELECT FROM pg_db_role_setting s,unnest(setconfig) x WHERE x LIKE 'pgrst.db_pre_request=%')
 THEN RAISE EXCEPTION 'An API request hook is already installed'; END IF;
END $$;

CREATE FUNCTION private.sq_can_read() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.jwt()->'amr' @> '[{"method":"oauth"}]'::jsonb,false)
        AND private.sq_approved(auth.uid(),(auth.jwt()->>'session_id')::uuid)
$$;
REVOKE ALL ON FUNCTION private.sq_can_read() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.sq_can_read() TO anon,authenticated;

-- Data API also exposes views, including materialised standings with no RLS of their own.
CREATE FUNCTION public.sq_require_player() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.role()='service_role' THEN RETURN; END IF;
 -- Paired scoring validates the controller or invitation proof inside its dedicated RPC.
 IF current_setting('request.path',true)='/rpc/sq_secondary_scorer' THEN RETURN; END IF;
 IF NOT private.sq_can_read() THEN RAISE insufficient_privilege; END IF;
END $$;
REVOKE ALL ON FUNCTION public.sq_require_player() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sq_require_player() TO anon,authenticated,service_role;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['players','matches','match_players','match_tiebreaks','games','player_aliases',
   'player_bucket_map','player_match_stats','game_commentary','game_events','player_go_events',
   'player_round_highs','high_scores','high_scores_sp','training_sessions'] LOOP
   IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=format('public.%I',t)::regclass)
   THEN RAISE EXCEPTION 'Missing row security'; END IF;
   EXECUTE format('CREATE POLICY sq_link_required ON public.%I AS RESTRICTIVE FOR SELECT TO anon,authenticated USING ((select private.sq_can_read()))',t);
   IF t IN ('players','matches','match_players','match_tiebreaks','games','player_aliases','player_bucket_map','player_match_stats') THEN
     EXECUTE format('CREATE POLICY sq_member_select ON public.%I FOR SELECT TO authenticated USING (%s)',t,
       CASE WHEN t='players' THEN 'deleted_at IS NULL' ELSE 'true' END);
   END IF;
 END LOOP;
END $$;
ALTER ROLE authenticator SET pgrst.db_pre_request='public.sq_require_player';
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
COMMIT;
