-- Temporary QR reservations. No grant on players, games, scores or controller credentials.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE private.sq_match_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_hash bytea NOT NULL,
  selected smallint NOT NULL CHECK (selected BETWEEN 0 AND 4),
  closed boolean NOT NULL DEFAULT false,
  accepting_until timestamptz NOT NULL DEFAULT now()+interval '15 seconds',
  expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes'
);
CREATE INDEX sq_invite_expiry ON private.sq_match_invites(expires_at);
CREATE TABLE private.sq_match_places (
  invite uuid NOT NULL REFERENCES private.sq_match_invites(id) ON DELETE CASCADE,
  seat smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  phone_hash bytea NOT NULL,
  player_id uuid,
  PRIMARY KEY(invite,seat), UNIQUE(invite,phone_hash), UNIQUE(invite,player_id)
);
ALTER TABLE private.sq_match_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sq_match_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sq_match_invites,private.sq_match_places FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.sq_match_invite(op text, body jsonb, actor uuid, sid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE
  room private.sq_match_invites%ROWTYPE;
  proof bytea := sha256(uuid_send((body->>'proof')::uuid));
  seat_no integer; target uuid; places jsonb; reserved integer;
BEGIN
  IF proof IS NULL THEN RAISE invalid_parameter_value; END IF;
  IF op='qr_open' THEN
    reserved := (body->>'selected')::int;
    IF reserved IS NULL OR reserved NOT BETWEEN 0 AND 4 THEN RAISE invalid_parameter_value; END IF;
    DELETE FROM private.sq_match_invites WHERE id IN
      (SELECT id FROM private.sq_match_invites WHERE expires_at<=now() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED);
    INSERT INTO private.sq_match_invites(host_hash,selected) VALUES(proof,reserved) RETURNING * INTO room;
    RETURN jsonb_build_object('ok',true,'invite',room.id);
  END IF;
  -- Serialise the last place, retries, and the host closing the code.
  SELECT * INTO room FROM private.sq_match_invites WHERE id=(body->>'invite')::uuid FOR UPDATE;
  IF NOT FOUND OR room.expires_at<=clock_timestamp() THEN
    RETURN jsonb_build_object('ok',true,'status','expired');
  END IF;
  IF op IN ('qr_read','qr_close') THEN
    IF room.host_hash<>proof THEN RAISE insufficient_privilege; END IF;
    IF NOT room.closed THEN
      UPDATE private.sq_match_invites SET closed=(op='qr_close'),
        accepting_until=clock_timestamp()+interval '15 seconds' WHERE id=room.id;
    END IF;
    SELECT jsonb_agg(jsonb_build_object('seat',s.seat,'profile',CASE WHEN p.id IS NOT NULL THEN
      jsonb_build_object('id',p.id,'name',p.name,'nickname',p.nickname,'initials',p.initials,'avatar_id',p.avatar_id)
      END) ORDER BY s.seat) INTO places FROM private.sq_match_places s
      LEFT JOIN public.players p ON p.id=s.player_id AND p.deleted_at IS NULL WHERE s.invite=room.id;
    RETURN jsonb_build_object('ok',true,'places',coalesce(places,'[]'::jsonb));
  END IF;
  SELECT seat INTO seat_no FROM private.sq_match_places WHERE invite=room.id AND phone_hash=proof;
  IF op='qr_claim' THEN
    IF seat_no IS NULL THEN
      IF room.closed OR room.accepting_until<=clock_timestamp() THEN
        RETURN jsonb_build_object('ok',true,'status','closed');
      END IF;
      SELECT room.selected+count(*)+1 INTO seat_no FROM private.sq_match_places WHERE invite=room.id;
      IF seat_no>5 THEN RETURN jsonb_build_object('ok',true,'status','full'); END IF;
      INSERT INTO private.sq_match_places(invite,seat,phone_hash) VALUES(room.id,seat_no,proof);
    END IF;
    RETURN jsonb_build_object('ok',true,'status','reserved','seat',seat_no);
  END IF;
  IF op<>'qr_finish' OR seat_no IS NULL THEN RAISE insufficient_privilege; END IF;
  target := (private.sq_player_account('link_status','{}',actor,sid)#>>'{profile,id}')::uuid;
  IF target IS NULL THEN RAISE insufficient_privilege; END IF;
  UPDATE private.sq_match_places SET player_id=target WHERE invite=room.id AND seat=seat_no
    AND (player_id IS NULL OR player_id=target);
  IF NOT FOUND THEN RAISE unique_violation; END IF;
  RETURN jsonb_build_object('ok',true,'status','registered','seat',seat_no);
END $fn$;
REVOKE ALL ON FUNCTION private.sq_match_invite(text,jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  anchor text := '-- SQ_PLAYER_LINKS_BEGIN';
BEGIN
  IF has_function_privilege('anon',rpc,'execute') OR has_function_privilege('authenticated',rpc,'execute')
    OR NOT has_function_privilege('service_role',rpc,'execute') OR strpos(src,'SQ_REGISTER_BEGIN')=0
    OR array_length(string_to_array(src,anchor),1)<>2 OR strpos(src,'SQ_INVITES_BEGIN')>0
    THEN RAISE EXCEPTION 'unexpected command or grants'; END IF;
  EXECUTE replace(src,anchor,$branch$-- SQ_INVITES_BEGIN
  IF p_action IN ('qr_open','qr_read','qr_claim','qr_finish','qr_close') THEN
    IF coalesce((SELECT held FROM private.sc004_write_control WHERE singleton),true)
      THEN RAISE EXCEPTION 'writes held' USING ERRCODE='55000'; END IF;
    RETURN private.sq_match_invite(p_action,p_body,p_admin_user,p_admin_session);
  END IF;
  -- SQ_INVITES_END
  $branch$||anchor);
END $patch$;
COMMIT;
