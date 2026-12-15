-- Keep existing profile validation, uniqueness, idempotency and write holds.
-- Authorise before reading a receipt and bind the new ID in the same transaction.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  gate text := 'IF p_action = ''create_player'' THEN';
  bind text := 'INSERT INTO private.sc004_public_requests VALUES(rid,p_action,p_body-''request_id'',receipt);';
BEGIN
  IF strpos(src,'SQ_PLAYER_LINKS_BEGIN')=0 OR strpos(src,'SQ_REGISTER_BEGIN')>0
    OR array_length(string_to_array(src,gate),1)<>2
    OR strpos(split_part(split_part(src,gate,2),'IF p_action = ''create_match'' THEN',1),bind)=0
    THEN RAISE EXCEPTION 'unexpected registration path'; END IF;
  src:=replace(src,gate,gate||$guard$
    -- SQ_REGISTER_BEGIN
    PERFORM pg_advisory_xact_lock(674005,hashtext(p_admin_user::text));
    PERFORM private.sq_player_account('link_status',p_body,p_admin_user,p_admin_session);
    IF EXISTS(SELECT 1 FROM private.sq_player_links WHERE user_id=p_admin_user)
      OR EXISTS(SELECT 1 FROM private.sc004_public_requests WHERE request_id=rid) THEN
      SELECT r.receipt INTO receipt FROM private.sc004_public_requests r
        JOIN private.sq_player_links l ON l.player_id::text=r.receipt->>'id'
        WHERE l.user_id=p_admin_user AND r.request_id=rid AND r.action=p_action AND r.body=p_body-'request_id';
      IF FOUND THEN RETURN receipt; END IF;
      RAISE unique_violation;
    END IF;
    -- SQ_REGISTER_END$guard$);
  src:=overlay(src placing $bind$-- SQ_BIND_BEGIN
    INSERT INTO private.sq_player_links(user_id,player_id) VALUES(p_admin_user,saved.id);
    -- SQ_BIND_END
    $bind$ from strpos(src,bind) for 0);
  EXECUTE src;
END $patch$;
COMMIT;
