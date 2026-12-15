BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE private.sq_player_links ADD COLUMN paused boolean NOT NULL DEFAULT false;
-- A failed Auth request must be retryable without reopening registration or touching another link.
CREATE TABLE private.sq_hub_deletions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  link_id uuid
);
ALTER TABLE private.sq_hub_deletions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sq_hub_deletions FROM PUBLIC,anon,authenticated,service_role;

-- Older scorecards contain name-only players. Keep slot order, IDs, totals and opponents intact.
CREATE FUNCTION private.sq_hub_roster(roster jsonb, pid uuid, prior text, replacement text, scrub boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $fn$
  SELECT CASE WHEN jsonb_typeof(roster)='array' THEN coalesce((
    SELECT jsonb_agg(CASE
      WHEN jsonb_typeof(item)='string' AND lower(item#>>'{}')=lower(prior) THEN to_jsonb(replacement)
      WHEN jsonb_typeof(item)='object' AND (coalesce(item->>'id',item->>'player_id')=pid::text
          OR (NOT (item ?| ARRAY['id','player_id']) AND lower(item->>'name')=lower(prior))) THEN
        (CASE WHEN scrub THEN item-ARRAY['avatar_id','initials','nickname','first_name','last_name'] ELSE item END)
          || jsonb_build_object('name',replacement)
      ELSE item END ORDER BY n)
    FROM jsonb_array_elements(roster) WITH ORDINALITY r(item,n)
  ),roster) ELSE roster END
$fn$;
REVOKE ALL ON FUNCTION private.sq_hub_roster(jsonb,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.sq_hub_rename(pid uuid, prior text, replacement text, scrub boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(lower(replacement)));
  -- Never invoke the administrator merge operation for a self-service edit.
  IF EXISTS(SELECT 1 FROM public.players WHERE id<>pid AND lower(trim(name)) IN (lower(prior),lower(replacement)))
    OR EXISTS(SELECT 1 FROM public.player_aliases WHERE saved_player_id<>pid AND lower(alias)=lower(replacement))
    OR EXISTS(SELECT 1 FROM public.match_players WHERE (player_id IS DISTINCT FROM pid AND lower(player_name)=lower(replacement) AND lower(prior)<>lower(replacement))
       OR (player_id<>pid AND lower(player_name)=lower(prior)))
    OR EXISTS(SELECT 1 FROM public.match_players mp JOIN public.matches m ON mp.match_id=m.id
      WHERE mp.player_id IS NULL AND lower(mp.player_name)=lower(prior)
        AND m.players->mp.player_index->'id'='null'::jsonb)
    OR EXISTS(SELECT 1 FROM public.high_scores WHERE player_id<>pid AND lower(name)=lower(prior))
    OR EXISTS(SELECT 1 FROM public.high_scores_sp WHERE player_id<>pid AND lower(name)=lower(prior))
    THEN RAISE unique_violation; END IF;
  IF EXISTS(SELECT 1 FROM private.sc004_controllers c JOIN public.games g ON g.match_id=c.match_id
    WHERE c.revoked_at IS NULL AND c.expires_at>now() AND NOT g.finished
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.roster) p WHERE p->>'id'=pid::text OR lower(p->>'name')=lower(prior)))
    THEN RAISE EXCEPTION 'match in progress' USING ERRCODE='55000'; END IF;
  -- The existing players trigger also maintains name-only high scores and match_players.
  UPDATE public.players SET name=replacement WHERE id=pid;
  UPDATE public.match_players SET player_name=replacement WHERE player_id=pid OR (player_id IS NULL AND lower(player_name)=lower(prior));
  UPDATE public.high_scores SET name=replacement WHERE player_id=pid OR (player_id IS NULL AND lower(name)=lower(prior));
  UPDATE public.high_scores_sp SET name=replacement WHERE player_id=pid OR (player_id IS NULL AND lower(name)=lower(prior));
  UPDATE public.games SET state=jsonb_set(state,'{players}',private.sq_hub_roster(state->'players',pid,prior,replacement,scrub))
    WHERE state->'players' IS DISTINCT FROM private.sq_hub_roster(state->'players',pid,prior,replacement,scrub);
  UPDATE public.matches SET players=private.sq_hub_roster(players,pid,prior,replacement,scrub)
    WHERE players IS DISTINCT FROM private.sq_hub_roster(players,pid,prior,replacement,scrub);
  UPDATE private.sc004_controllers SET roster=private.sq_hub_roster(roster,pid,prior,replacement,scrub)
    WHERE roster IS DISTINCT FROM private.sq_hub_roster(roster,pid,prior,replacement,scrub);
  UPDATE public.game_events SET player_name=replacement WHERE player_id=pid::text OR lower(player_name)=lower(prior);
  UPDATE public.game_events_archive SET player_name=replacement WHERE player_id=pid::text OR lower(player_name)=lower(prior);
  UPDATE public.match_tiebreaks SET winner_player_name=replacement WHERE winner_player_id=pid OR lower(winner_player_name)=lower(prior);
  UPDATE public.match_tiebreaks SET loser_player_name=replacement WHERE loser_player_id=pid OR lower(loser_player_name)=lower(prior);
  UPDATE public.game_commentary SET player_name=replacement WHERE lower(player_name)=lower(prior);
  IF scrub THEN
    UPDATE public.game_commentary c SET line='Archived commentary'
      WHERE strpos(lower(c.line),lower(prior))>0 AND (c.player_name=replacement OR EXISTS(
        SELECT 1 FROM public.games g WHERE g.id=c.game_id
          AND strpos(g.state->>'players',replacement)>0));
    DELETE FROM public.player_aliases WHERE saved_player_id=pid;
  END IF;
  UPDATE public.player_match_stats SET player_name=replacement WHERE lower(player_name)=lower(prior);
  UPDATE public.player_match_stats SET opponent_name=private.sc004_rename_json(opponent_name,prior,replacement,pid,pid,'name')
    WHERE strpos(lower(opponent_name::text),lower(prior))>0;
  UPDATE public.training_sessions SET player_name=replacement,
    player_key=CASE WHEN lower(player_key)=lower(prior) THEN lower(replacement) ELSE player_key END WHERE lower(player_name)=lower(prior);
  UPDATE public.player_round_highs SET display_name=replacement WHERE saved_player_id=pid;
  UPDATE public.player_bucket_map SET display_name=replacement WHERE saved_player_id=pid;
END
$fn$;
REVOKE ALL ON FUNCTION private.sq_hub_rename(uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.sq_player_account(text,jsonb,uuid,uuid) RENAME TO sq_player_link_v1;
CREATE FUNCTION private.sq_player_account(op text, body jsonb, actor uuid, sid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE
  result jsonb; binding private.sq_player_links; profile public.players; pending private.sq_hub_deletions;
  first_val text; last_val text; nick text; label text; avatar smallint; anonymous_history boolean;
  enrolled boolean;
BEGIN
  IF op NOT IN ('link_status','link_choices') THEN
    PERFORM pg_advisory_xact_lock(674005,hashtext(actor::text));
  END IF;
  result:=private.sq_player_link_v1('link_status','{}',actor,sid);
  SELECT * INTO pending FROM private.sq_hub_deletions WHERE user_id=actor;
  IF FOUND THEN
    IF op='link_status' THEN RETURN jsonb_build_object('ok',true,'deletionPending',true,'linkId',pending.link_id); END IF;
    IF op='hub_delete' AND body->>'confirm'='DELETE' AND pending.link_id IS NOT DISTINCT FROM (body->>'link_id')::uuid
      THEN RETURN jsonb_build_object('ok',true,'removeLogin',true); END IF;
    RAISE insufficient_privilege;
  END IF;
  IF op='link_status' THEN
    IF EXISTS(SELECT 1 FROM private.sq_player_links WHERE user_id=actor AND paused)
      THEN RETURN result||'{"profile":null,"paused":true}'::jsonb; END IF;
    IF result#>>'{profile,id}' IS NOT NULL THEN
      SELECT * INTO profile FROM public.players WHERE id=(result#>>'{profile,id}')::uuid;
      result:=jsonb_set(result,'{profile}',(result->'profile')||jsonb_build_object('first_name',profile.first_name,'last_name',profile.last_name));
    END IF;
    RETURN result;
  ELSIF op IN ('link_choices','link_claim','link_remove') THEN
    RETURN private.sq_player_link_v1(op,body,actor,sid);
  END IF;
  SELECT * INTO binding FROM private.sq_player_links WHERE user_id=actor FOR UPDATE;
  IF binding.link_id IS DISTINCT FROM (body->>'link_id')::uuid OR (binding.link_id IS NULL AND op<>'hub_delete')
    THEN RAISE insufficient_privilege; END IF;
  IF op='hub_pause' AND jsonb_typeof(body->'paused')='boolean' THEN
    UPDATE private.sq_player_links SET paused=(body->>'paused')::boolean WHERE user_id=actor;
  ELSIF op='hub_edit' AND NOT binding.paused THEN
    SELECT * INTO STRICT profile FROM public.players WHERE id=binding.player_id AND deleted_at IS NULL FOR UPDATE;
    first_val:=trim(body->>'first_name'); last_val:=trim(body->>'last_name'); nick:=trim(body->>'nickname');
    IF EXISTS(SELECT 1 FROM unnest(ARRAY['first_name','last_name','nickname']) k
      WHERE jsonb_typeof(body->k) IS DISTINCT FROM 'string' OR length(body->>k)>80 OR (body->>k)~'[[:cntrl:]<>]')
      OR first_val='' OR jsonb_typeof(body->'avatar_id') IS DISTINCT FROM 'number'
      OR (body->>'avatar_id') !~ '^([1-9]|[12][0-9]|3[0-2])$' THEN RAISE invalid_parameter_value; END IF;
    avatar:=(body->>'avatar_id')::smallint;
    label:=profile.name;
    IF first_val<>coalesce(nullif(profile.first_name,''),profile.name) OR last_val<>coalesce(profile.last_name,'') THEN
      label:=trim(first_val||' '||upper(left(last_val,1)));
    END IF;
    IF length(label)>80 OR lower(label) IN ('shadow','vs shadow') THEN RAISE invalid_parameter_value; END IF;
    IF label<>profile.name THEN PERFORM private.sq_hub_rename(profile.id,profile.name,label,false); END IF;
    UPDATE public.players SET first_name=first_val,last_name=nullif(last_val,''),nickname=nullif(nick,''),avatar_id=avatar,
      initials=upper(left(first_val,1)||left(last_val,1)) WHERE id=profile.id;
  ELSIF op='hub_delete' AND body->>'confirm'='DELETE' AND body->>'history' IN ('keep','anon') THEN
    IF binding.link_id IS NOT NULL THEN
      SELECT * INTO STRICT profile FROM public.players WHERE id=binding.player_id FOR UPDATE;
      anonymous_history:=body->>'history'='anon';
      IF anonymous_history THEN
        PERFORM private.sq_hub_rename(profile.id,profile.name,'Former player '||upper(left(gen_random_uuid()::text,8)),true);
      END IF;
      UPDATE public.players SET first_name=NULL,last_name=NULL,nickname=NULL,avatar_id=NULL,initials=NULL,
        deleted_at=CASE WHEN anonymous_history THEN now() ELSE deleted_at END WHERE id=profile.id;
      DELETE FROM private.sq_player_links WHERE user_id=actor;
    END IF;
    SELECT EXISTS(SELECT 1 FROM private.sc004_admins WHERE user_id=actor) INTO enrolled;
    IF NOT enrolled THEN INSERT INTO private.sq_hub_deletions VALUES(actor,binding.link_id); END IF;
    RETURN jsonb_build_object('ok',true,'removeLogin',NOT enrolled);
  ELSE RAISE invalid_parameter_value;
  END IF;
  RETURN jsonb_build_object('ok',true);
END
$fn$;
REVOKE ALL ON FUNCTION private.sq_player_account(text,jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $patch$
DECLARE def text;
BEGIN
  def:=pg_get_functiondef('public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure);
  def:=replace(def,$a$'link_status','link_choices','link_claim','link_remove'$a$,
    $a$'link_status','link_choices','link_claim','link_remove','hub_pause','hub_edit','hub_delete'$a$);
  def:=replace(def,$a$IN ('link_claim','link_remove') AND$a$,
    $a$IN ('link_claim','link_remove','hub_pause','hub_edit','hub_delete') AND$a$);
  def:=replace(def,$a$PERFORM private.sq_player_account('link_status',p_body,p_admin_user,p_admin_session);$a$,
    $a$IF private.sq_player_account('link_status',p_body,p_admin_user,p_admin_session) ? 'deletionPending'
       THEN RAISE insufficient_privilege; END IF;$a$);
  IF def NOT LIKE '%deletionPending%' OR regexp_count(def,'hub_delete')<>2 THEN RAISE EXCEPTION 'dispatcher changed'; END IF;
  EXECUTE def;
END
$patch$;
COMMIT;
