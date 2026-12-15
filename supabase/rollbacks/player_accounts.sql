-- Keep write holds active. Restore the previous Edge and web assets before
-- reopening old registration. Retain private ownership records for recovery.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  tag text;
BEGIN
  FOREACH tag IN ARRAY ARRAY['SQ_INVITES','SQ_BIND','SQ_REGISTER','SQ_PLAYER_LINKS'] LOOP
    IF tag='SQ_INVITES' AND strpos(src,tag||'_BEGIN')=0 THEN CONTINUE; END IF;
    IF array_length(string_to_array(src,tag||'_BEGIN'),1)<>2 OR array_length(string_to_array(src,tag||'_END'),1)<>2
      THEN RAISE EXCEPTION 'unexpected command, restore reviewed preimage'; END IF;
    src:=regexp_replace(src,'-- '||tag||'_BEGIN.*?-- '||tag||'_END','','s');
  END LOOP;
  EXECUTE src;
END $patch$;
COMMIT;
