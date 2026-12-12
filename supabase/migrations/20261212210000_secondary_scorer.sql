-- A match-scoped input mailbox. Only the primary runs the scoring engine and
-- writes through SC-004. No grant, policy or function on existing objects changes.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE private.sq_secondary_sessions (
  match_id uuid PRIMARY KEY REFERENCES private.sc004_controllers(match_id) ON DELETE CASCADE,
  controller_hash text NOT NULL,
  owner_hash text NOT NULL,
  invite_hash text NOT NULL,
  guest_hash text,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  owner_seen timestamptz NOT NULL,
  guest_seen timestamptz,
  owner_seq bigint NOT NULL DEFAULT 0,
  view_state jsonb,
  pending jsonb,
  ack jsonb,
  window_start timestamptz NOT NULL,
  owner_calls integer NOT NULL DEFAULT 0,
  guest_calls integer NOT NULL DEFAULT 0,
  commands integer NOT NULL DEFAULT 0
);
CREATE INDEX sq_secondary_expiry ON private.sq_secondary_sessions(expires_at);
-- Retain only command fingerprints and decisions for this pairing. An old ID
-- cannot become fresh by submitting it again with a different position.
CREATE TABLE private.sq_secondary_receipts (
  match_id uuid REFERENCES private.sq_secondary_sessions(match_id) ON DELETE CASCADE,
  command_id uuid NOT NULL,
  fingerprint bytea NOT NULL,
  ack jsonb,
  PRIMARY KEY (match_id,command_id)
);
ALTER TABLE private.sq_secondary_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sq_secondary_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sq_secondary_sessions, private.sq_secondary_receipts
  FROM PUBLIC, anon, authenticated, service_role;

-- Explicit projection. Even a controller must never forward full state,
-- credentials, identities, history or executable instructions to the guest.
CREATE FUNCTION private.sq_secondary_valid_view(v jsonb, slot uuid, players integer)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN jsonb_typeof(v)='object' THEN
    v - ARRAY['game','rev','player','round','dart','name','target','type','previous','undo','skip'] = '{}'
    AND v->>'game' = slot::text
    AND v->>'rev' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    AND (v->'player')::text ~ '^[0-4]$' AND (v->>'player')::integer < players
    AND (v->'round')::text ~ '^[0-9]{1,3}$' AND (v->'dart')::text ~ '^[0-2]$'
    AND jsonb_typeof(v->'name')='string' AND length(v->>'name') BETWEEN 1 AND 80
    AND jsonb_typeof(v->'target')='string' AND length(v->>'target') BETWEEN 1 AND 32
    AND v->>'type' IN ('number','doubles','triples','bull')
    AND (v->'previous'='null'::jsonb OR (jsonb_typeof(v->'previous')='string'
      AND v->>'previous' ~ '^(S|D|T|Miss|BounceOut|Inner|Outer|[1-9]|1[0-9]|20)$'))
    AND jsonb_typeof(v->'undo')='boolean' AND jsonb_typeof(v->'skip')='boolean'
  ELSE false END
$$;
REVOKE ALL ON FUNCTION private.sq_secondary_valid_view(jsonb,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.sq_secondary_valid_action(cmd jsonb, v jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_typeof(cmd->'code')='string' AND (cmd->'count')::text IN ('1','2','3')
    AND (cmd->>'count')::integer + (v->>'dart')::integer <= 3
    AND CASE cmd->>'code'
      WHEN 'Undo' THEN cmd->>'count'='1' AND v->'undo'='true'
      WHEN 'Skip' THEN cmd->>'count'='1' AND v->'skip'='true'
      WHEN 'BounceOut' THEN cmd->>'count'='1'
      WHEN 'Miss' THEN cmd->>'count'='1' OR (cmd->>'count')::integer + (v->>'dart')::integer = 3
      ELSE CASE v->>'type'
        WHEN 'number' THEN cmd->>'code' IN ('S','D','T')
        WHEN 'bull' THEN cmd->>'count'='1' AND cmd->>'code' IN ('Inner','Outer')
        ELSE cmd->>'count'='1' AND cmd->>'code' ~ '^([1-9]|1[0-9]|20)$'
      END
    END
$$;
REVOKE ALL ON FUNCTION private.sq_secondary_valid_action(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- VOLATILE RPC, called with POST bodies only. Match IDs and API keys alone
-- never authorise a call. SHA-256 is the exact SC-004 controller digest.
CREATE FUNCTION private.sq_secondary_scorer_impl(p_action text,p_match uuid,p_secret text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $rpc$
DECLARE
  denied constant jsonb := '{"ok":false,"code":"denied"}';
  invalid constant jsonb := '{"ok":false,"code":"invalid"}';
  stale constant jsonb := '{"ok":false,"code":"stale"}';
  limited constant jsonb := '{"ok":false,"code":"rate"}';
  paused constant jsonb := '{"ok":false,"code":"paused"}';
  pos_keys constant text[] := ARRAY['game','rev','player','round','dart'];
  uid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  s private.sq_secondary_sessions;
  c private.sc004_controllers;
  receipt private.sq_secondary_receipts;
  secret_hash text;
  guest_digest text;
  ts timestamptz;
  tick bigint;
  slot uuid;
  status text;
  finished boolean;
  controller boolean;
  is_owner boolean;
  live boolean;
  v jsonb;
  cmd jsonb;
  decision jsonb;
  digest bytea;
  previous jsonb;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('invite','owner','join','guest','revoke')
    OR p_match IS NULL OR p_secret IS NULL OR octet_length(p_secret)>64
    OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR octet_length(p_body::text)>2048 THEN
    RETURN invalid;
  END IF;
  controller := p_secret ~ '^sqmc1_[A-Za-z0-9_-]{43}$';
  is_owner := p_action IN ('invite','owner','revoke');
  IF (controller AND p_action NOT IN ('invite','revoke'))
    OR (NOT controller AND (p_action='invite' OR p_secret !~ '^[a-f0-9]{64}$')) THEN
    RETURN denied;
  END IF;
  secret_hash := encode(sha256(convert_to(p_secret,'UTF8')),'hex');

  IF p_action='join' THEN
    IF p_body - 'guest' <> '{}' OR jsonb_typeof(p_body->'guest') IS DISTINCT FROM 'string'
      OR p_body->>'guest' !~ '^[a-f0-9]{64}$' THEN RETURN denied; END IF;
    guest_digest:=encode(sha256(convert_to(p_body->>'guest','UTF8')),'hex');
  END IF;

  -- No unauthenticated row locks or write amplification. Acquire the controller
  -- before the mailbox, matching SC-004's lock order. Recheck after any wait.
  IF controller THEN
    SELECT * INTO c FROM private.sc004_controllers
      WHERE match_id=p_match AND token_hash=secret_hash FOR UPDATE;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM private.sq_secondary_sessions x WHERE x.match_id=p_match
      AND (p_action<>'join' OR (x.issued_at>clock_timestamp()-interval '120 seconds'
        AND (x.guest_hash IS NULL OR x.guest_hash=guest_digest)))
      AND secret_hash=CASE WHEN is_owner THEN x.owner_hash WHEN p_action='join' THEN x.invite_hash ELSE x.guest_hash END)
    THEN RETURN denied; END IF;
    SELECT * INTO c FROM private.sc004_controllers WHERE match_id=p_match FOR SHARE;
  END IF;
  IF c.match_id IS NULL OR c.revoked_at IS NOT NULL OR (c.expires_at>private.sc004_controller_now()) IS NOT TRUE
    THEN RETURN denied; END IF;
  SELECT * INTO s FROM private.sq_secondary_sessions WHERE match_id=p_match FOR UPDATE;
  ts := clock_timestamp();
  tick := floor(extract(epoch FROM ts)*1000)::bigint;
  IF NOT controller AND (s.match_id IS NULL OR s.controller_hash<>c.token_hash
    OR secret_hash IS DISTINCT FROM CASE WHEN is_owner THEN s.owner_hash WHEN p_action='join' THEN s.invite_hash ELSE s.guest_hash END)
    THEN RETURN denied; END IF;
  IF p_action='join' AND (s.issued_at<=ts-interval '120 seconds'
    OR guest_digest IN (s.invite_hash,s.owner_hash)
    OR (s.guest_hash IS NOT NULL AND guest_digest<>s.guest_hash)) THEN RETURN denied; END IF;
  IF p_action='revoke' THEN
    DELETE FROM private.sq_secondary_sessions WHERE match_id=p_match;
    RETURN jsonb_build_object('ok',true,'connected',false,'paired',false,'tick',tick);
  END IF;
  IF (SELECT held FROM private.sc004_write_control WHERE singleton) IS NOT FALSE THEN RETURN paused; END IF;

  SELECT q.game_id,q.status INTO slot,status FROM private.sc004_slots q
    WHERE q.match_id=p_match ORDER BY q.game_number DESC LIMIT 1;
  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements_text(m.wins) w WHERE w::integer>=m.target_wins)
    INTO finished FROM public.matches m WHERE m.id=p_match;
  IF slot IS NULL OR status='cleaned' OR finished IS NOT FALSE OR (c.single_game AND status='completed')
    OR (s.match_id IS NOT NULL AND (s.expires_at<=ts OR s.controller_hash<>c.token_hash)) THEN
    DELETE FROM private.sq_secondary_sessions WHERE match_id=p_match;
    IF p_action<>'invite' OR status IS DISTINCT FROM 'pending' OR finished IS NOT FALSE THEN RETURN denied; END IF;
    s := NULL;
  END IF;

  IF is_owner THEN
    v := nullif(p_body->'state','null'::jsonb);
    IF NOT (p_body ? 'state') OR (v IS NOT NULL AND
      (status<>'pending' OR private.sq_secondary_valid_view(v,slot,jsonb_array_length(c.roster)) IS NOT TRUE))
      THEN RETURN invalid; END IF;
  END IF;
  IF p_action='invite' THEN
    IF v IS NULL OR p_body - ARRAY['invite','owner','state'] <> '{}'
      OR jsonb_typeof(p_body->'owner') IS DISTINCT FROM 'string'
      OR jsonb_typeof(p_body->'invite') IS DISTINCT FROM 'string'
      OR p_body->>'invite' !~ '^[a-f0-9]{64}$' OR p_body->>'owner' !~ '^[a-f0-9]{64}$'
      OR p_body->'invite'=p_body->'owner' THEN RETURN invalid; END IF;
    IF s.issued_at>ts-interval '1 second' THEN RETURN limited; END IF;
    IF s.invite_hash=encode(sha256(convert_to(p_body->>'invite','UTF8')),'hex')
      OR s.owner_hash=encode(sha256(convert_to(p_body->>'owner','UTF8')),'hex') THEN RETURN denied; END IF;
    -- Bounded opportunistic cleanup for abandoned matches. No cron required.
    DELETE FROM private.sq_secondary_sessions WHERE match_id=p_match OR match_id IN
      (SELECT match_id FROM private.sq_secondary_sessions WHERE expires_at<=ts
       ORDER BY expires_at LIMIT 8 FOR UPDATE SKIP LOCKED);
    INSERT INTO private.sq_secondary_sessions
      (match_id,controller_hash,owner_hash,invite_hash,issued_at,expires_at,owner_seen,view_state,window_start)
    VALUES (p_match,c.token_hash,encode(sha256(convert_to(p_body->>'owner','UTF8')),'hex'),
      encode(sha256(convert_to(p_body->>'invite','UTF8')),'hex'),ts,ts+interval '120 seconds',ts,v,ts)
    RETURNING * INTO s;
  ELSE
    IF ts>=s.window_start+interval '1 second' THEN
      s.window_start:=ts; s.owner_calls:=0; s.guest_calls:=0; s.commands:=0;
    END IF;
    IF is_owner THEN s.owner_calls:=s.owner_calls+1; ELSE s.guest_calls:=s.guest_calls+1; END IF;
    IF p_action='guest' AND p_body ? 'command' THEN s.commands:=s.commands+1; END IF;
    IF s.owner_calls>20 OR s.guest_calls>20 OR s.commands>10 THEN RETURN limited; END IF;
    UPDATE private.sq_secondary_sessions SET window_start=s.window_start,owner_calls=s.owner_calls,
      guest_calls=s.guest_calls,commands=s.commands WHERE match_id=p_match;
  END IF;

  live := s.owner_seen > ts-interval '3 seconds';
  IF p_action='join' THEN
    IF NOT live OR s.view_state IS NULL OR status<>'pending' OR s.view_state->>'game'<>slot::text
      THEN RETURN paused; END IF;
    -- A lost join response can be recovered by the identical invite+guest pair
    -- only. No session key is ever sent back to either browser.
    s.guest_hash:=guest_digest;
    s.expires_at:=s.issued_at+interval '6 hours';
    s.guest_seen:=ts;
  ELSIF p_action='owner' THEN
    IF p_body - ARRAY['state','seq','ack'] <> '{}' OR ((p_body->'seq')::text ~ '^[0-9]{1,16}$') IS NOT TRUE
      THEN RETURN invalid; END IF;
    IF (p_body->>'seq')::bigint<=s.owner_seq THEN RETURN stale; END IF;
    s.owner_seq:=(p_body->>'seq')::bigint;
    previous:=s.view_state;
    IF previous IS DISTINCT FROM v AND previous->>'rev'=v->>'rev' THEN RETURN stale; END IF;
    s.view_state:=v;
    s.owner_seen:=ts;
    decision:=nullif(p_body->'ack','null'::jsonb);
    IF decision IS NOT NULL THEN
      IF jsonb_typeof(decision)<>'object' OR decision - ARRAY['id','ok','code'] <> '{}'
        OR jsonb_typeof(decision->'ok') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(decision->'code') IS DISTINCT FROM 'string'
        OR decision->>'code' !~ '^[A-Za-z0-9_-]{1,32}$'
        OR (decision->>'id' ~ uid_pattern) IS NOT TRUE THEN RETURN invalid; END IF;
      IF decision->>'id'=s.ack->>'id' THEN
        IF decision IS DISTINCT FROM s.ack - 'rev' THEN RETURN stale; END IF;
        decision:=NULL;
      ELSIF decision->>'id' IS DISTINCT FROM s.pending->>'id'
        OR (decision->'ok'='true' AND v->>'rev'=s.pending->>'rev') THEN
        RETURN stale;
      END IF;
    END IF;
    IF decision IS NULL AND s.pending IS NOT NULL AND
      (previous IS DISTINCT FROM v OR v IS NULL OR NOT live OR tick-(s.pending->>'tick')::bigint>1500) THEN
      decision:=jsonb_build_object('id',s.pending->>'id','ok',false,'code','stale');
    END IF;
    IF decision IS NOT NULL THEN
      s.ack:=decision || jsonb_build_object('rev',v->>'rev');
      UPDATE private.sq_secondary_receipts SET ack=s.ack
        WHERE match_id=p_match AND command_id=(decision->>'id')::uuid;
      s.pending:=NULL;
    END IF;
  ELSIF p_action='guest' THEN
    IF p_body - 'command' <> '{}' THEN RETURN invalid; END IF;
    cmd:=p_body->'command';
    IF cmd IS NOT NULL THEN
      IF jsonb_typeof(cmd)<>'object' OR NOT (cmd ?& pos_keys)
        OR (cmd->>'id' ~ uid_pattern) IS NOT TRUE
        OR ((cmd->'tick')::text ~ '^[0-9]{1,16}$') IS NOT TRUE
        OR cmd - pos_keys - ARRAY['id','tick','code','count'] <> '{}' THEN RETURN invalid; END IF;
      digest:=sha256(convert_to(cmd::text,'UTF8'));
      SELECT * INTO receipt FROM private.sq_secondary_receipts
        WHERE match_id=p_match AND command_id=(cmd->>'id')::uuid;
      IF FOUND THEN
        IF receipt.fingerprint<>digest THEN RETURN stale; END IF;
      ELSE
        IF NOT live OR s.view_state IS NULL OR status<>'pending' OR s.view_state->>'game'<>slot::text
          OR s.guest_seen<=ts-interval '4 seconds' THEN RETURN paused; END IF;
        IF tick-(cmd->>'tick')::bigint NOT BETWEEN 0 AND 1500
          OR cmd - ARRAY['id','tick','code','count'] IS DISTINCT FROM
             s.view_state - ARRAY['name','target','type','previous','undo','skip'] THEN RETURN stale; END IF;
        IF private.sq_secondary_valid_action(cmd,s.view_state) IS NOT TRUE THEN RETURN invalid; END IF;
        IF s.pending IS NOT NULL THEN RETURN '{"ok":false,"code":"busy"}'; END IF;
        INSERT INTO private.sq_secondary_receipts(match_id,command_id,fingerprint)
          VALUES (p_match,(cmd->>'id')::uuid,digest);
        s.pending:=cmd;
      END IF;
    END IF;
    s.guest_seen:=ts;
  END IF;

  UPDATE private.sq_secondary_sessions SET owner_seen=s.owner_seen,guest_seen=s.guest_seen,
    guest_hash=s.guest_hash,expires_at=s.expires_at,owner_seq=s.owner_seq,view_state=s.view_state,
    pending=s.pending,ack=s.ack WHERE match_id=p_match;
  RETURN jsonb_build_object(
    'ok',true,'tick',tick,'paired',s.guest_hash IS NOT NULL,
    'connected',CASE WHEN is_owner THEN coalesce(s.guest_seen>ts-interval '4 seconds',false) ELSE live END,
    'state',CASE WHEN status='pending' AND s.view_state->>'game'=slot::text AND (live OR is_owner) THEN s.view_state END,
    'command',CASE WHEN is_owner THEN s.pending END,
    'commandAgeMs',CASE WHEN is_owner THEN tick-(s.pending->>'tick')::bigint END,
    'ack',coalesce(receipt.ack,s.ack));
EXCEPTION WHEN data_exception THEN
  -- Malformed fields never expose private table values or parser diagnostics.
  RETURN invalid;
END
$rpc$;
REVOKE ALL ON FUNCTION private.sq_secondary_scorer_impl(text,uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.sq_secondary_scorer_impl(text,uuid,text,jsonb) TO anon,authenticated;

-- Only the invoker wrapper is exposed to PostgREST. The SQL-standard body
-- resolves the private function at definition time, without granting USAGE
-- on private or making any SC-004 object accessible to API roles.
CREATE FUNCTION public.sq_secondary_scorer(p_action text,p_match uuid,p_secret text,p_body jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
RETURN private.sq_secondary_scorer_impl($1,$2,$3,$4);
REVOKE ALL ON FUNCTION public.sq_secondary_scorer(text,uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sq_secondary_scorer(text,uuid,text,jsonb) TO anon,authenticated;
COMMIT;
