-- Existing service-only dispatcher supplies the Auth-verified subject and session.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE private.sq_player_links (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  player_id uuid NOT NULL UNIQUE REFERENCES public.players(id),
  link_id uuid NOT NULL DEFAULT gen_random_uuid(),
  linked_at timestamptz NOT NULL DEFAULT now(),
  existing_player boolean NOT NULL DEFAULT false
);
-- Limit retries by signed-in account across all profiles. No PIN is stored here.
CREATE TABLE private.sq_link_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  failures smallint NOT NULL CHECK (failures BETWEEN 1 AND 5),
  expires_at timestamptz NOT NULL
);
ALTER TABLE private.sq_player_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sq_link_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sq_player_links,private.sq_link_attempts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.sq_player_account(op text, body jsonb, actor uuid, sid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE
  target uuid; profile jsonb; items jsonb; link_id_value uuid;
  attempts smallint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
    WHERE u.id=actor AND s.id=sid AND (s.not_after IS NULL OR s.not_after>now())
      AND u.is_anonymous IS FALSE AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN
    RAISE insufficient_privilege;
  END IF;
  IF op='link_choices' THEN
    SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) ORDER BY p.name) INTO items
    FROM public.players p WHERE p.deleted_at IS NULL AND NOT EXISTS
      (SELECT 1 FROM private.sq_player_links l WHERE l.player_id=p.id OR l.user_id=actor);
    RETURN jsonb_build_object('ok',true,'items',coalesce(items,'[]'::jsonb));
  END IF;
  IF op IN ('link_claim','link_remove') THEN
    PERFORM pg_advisory_xact_lock(674005,hashtext(actor::text));
  END IF;
  IF op='link_remove' THEN
    -- Disallow retries against a different or more recent link, even for the same player.
    DELETE FROM private.sq_player_links WHERE user_id=actor AND link_id=(body->>'link_id')::uuid;
    IF NOT FOUND THEN RAISE unique_violation; END IF;
    RETURN jsonb_build_object('ok',true);
  ELSIF op='link_claim' THEN
    DELETE FROM private.sq_link_attempts WHERE user_id=actor AND expires_at<=clock_timestamp();
    IF EXISTS(SELECT 1 FROM private.sq_link_attempts WHERE user_id=actor AND failures>=5)
      THEN RETURN jsonb_build_object('ok',false,'code','rate_limited'); END IF;
    IF (body->'pin_verified') IS DISTINCT FROM 'true'::jsonb THEN
      INSERT INTO private.sq_link_attempts AS t(user_id,failures,expires_at)
        VALUES(actor,1,clock_timestamp()+interval '15 minutes')
        ON CONFLICT(user_id) DO UPDATE SET failures=t.failures+1 RETURNING failures INTO attempts;
      -- Return normally so failed attempts commit.
      IF attempts>=5 THEN RETURN jsonb_build_object('ok',false,'code','rate_limited'); END IF;
      RETURN jsonb_build_object('ok',true,'linked',false);
    END IF;
    target := (body->>'player_id')::uuid;
    PERFORM 1 FROM public.players WHERE id=target AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR EXISTS(SELECT 1 FROM private.sq_player_links WHERE player_id=target OR user_id=actor)
      THEN RAISE unique_violation; END IF;
    INSERT INTO private.sq_player_links(user_id,player_id,existing_player) VALUES(actor,target,true);
    DELETE FROM private.sq_link_attempts WHERE user_id=actor;
    RETURN jsonb_build_object('ok',true,'linked',true);
  ELSIF op<>'link_status' THEN RAISE invalid_parameter_value;
  END IF;
  SELECT jsonb_build_object('id',p.id,'name',p.name,'initials',p.initials,'nickname',p.nickname,'avatar_id',p.avatar_id),l.link_id
    INTO profile,link_id_value FROM private.sq_player_links l JOIN public.players p ON p.id=l.player_id
    WHERE l.user_id=actor AND p.deleted_at IS NULL;
  IF profile IS NULL AND EXISTS (SELECT 1 FROM private.sq_player_links WHERE user_id=actor)
    THEN RAISE insufficient_privilege; END IF;
  RETURN jsonb_build_object('ok',true,'profile',profile,'linkId',link_id_value,'legacy',
    EXISTS(SELECT 1 FROM private.sq_player_links WHERE user_id=actor AND existing_player)
    AND (SELECT count(*) FROM public.players WHERE lower(trim(name))=lower(trim(profile->>'name')))=1);
END $fn$;
REVOKE ALL ON FUNCTION private.sq_player_account(text,jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Keep the deployed game logic verbatim. Abort on drift instead of replacing
-- the whole command from a potentially outdated migration.
DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  anchor text := 'IF p_action NOT IN (''list_roster'',''resume'',''resume_training'',''admin_action'') AND';
BEGIN
  IF has_function_privilege('anon',rpc,'execute') OR has_function_privilege('authenticated',rpc,'execute')
    OR NOT has_function_privilege('service_role',rpc,'execute')
    OR array_length(string_to_array(src,anchor),1)<>2 THEN RAISE EXCEPTION 'unexpected command or grants'; END IF;
  EXECUTE replace(src,anchor,$branch$-- SQ_PLAYER_LINKS_BEGIN
  IF p_action IN ('link_status','link_choices','link_claim','link_remove') THEN
    IF p_action IN ('link_claim','link_remove') AND
      coalesce((SELECT held FROM private.sc004_write_control WHERE singleton),true)
      THEN RAISE EXCEPTION 'writes held' USING ERRCODE='55000'; END IF;
    RETURN private.sq_player_account(p_action,p_body,p_admin_user,p_admin_session);
  END IF;
  -- SQ_PLAYER_LINKS_END
  $branch$||anchor);
END $patch$;
COMMIT;
