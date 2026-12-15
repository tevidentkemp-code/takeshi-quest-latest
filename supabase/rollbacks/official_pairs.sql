-- Run before the player_accounts rollback under a write hold, after finishing
-- any live mixed matches. Retain the guest filter to protect accepted history.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  tag text;
BEGIN
  IF strpos(src,'-- SQ_PAIRS_GUEST')=0 OR has_function_privilege('anon',rpc,'execute')
    OR has_function_privilege('authenticated',rpc,'execute')
    THEN RAISE EXCEPTION 'unexpected command or grants'; END IF;
  FOREACH tag IN ARRAY ARRAY['SQ_PAIRS','SQ_PAIRS_UPDATE','SQ_PAIRS_SAVE'] LOOP
    IF array_length(string_to_array(src,tag||'_BEGIN'),1) IS DISTINCT FROM 2
      OR array_length(string_to_array(src,tag||'_END'),1) IS DISTINCT FROM 2
      THEN RAISE EXCEPTION 'unexpected command, restore reviewed preimage'; END IF;
    src:=regexp_replace(src,'-- '||tag||'_BEGIN.*?-- '||tag||'_END','','s');
  END LOOP;
  src:=replace(src,'-- SQ_PAIRS_GUEST','IF c.mode=''official'' THEN c.mode:=''practice''; END IF;');
  src:=replace(src,'IF jsonb_typeof(item->''name'') IS DISTINCT FROM ''string'' OR length(trim(coalesce(item->>''name'',''''))) NOT BETWEEN 1 AND 80
           OR lower','IF mode=''official'' OR jsonb_typeof(item->''name'') IS DISTINCT FROM ''string'' OR length(trim(coalesce(item->>''name'',''''))) NOT BETWEEN 1 AND 80
           OR lower');
  IF strpos(src,'IF mode=''official'' OR jsonb_typeof(item->''name'')')=0 THEN
    RAISE EXCEPTION 'unexpected guest branch'; END IF;
  EXECUTE src;
END $patch$;
COMMIT;
