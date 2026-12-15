-- Preserve accepted games and all controller checks. Classify by distinct saved IDs.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $patch$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  src text := pg_get_functiondef(rpc);
  anchor text;
  obj text;
  definition text;
  settings text[];
  predicate text;
BEGIN
  IF has_function_privilege('anon',rpc,'execute') OR has_function_privilege('authenticated',rpc,'execute')
    OR NOT has_function_privilege('service_role',rpc,'execute') OR strpos(src,'SQ_PAIRS_BEGIN')>0
    THEN RAISE EXCEPTION 'unexpected command or grants'; END IF;
  FOREACH anchor IN ARRAY ARRAY[
    'IF mode=''official'' OR jsonb_typeof(item->''name'')',
    'PERFORM private.sc004_validate_rules(',
    'IF c.mode=''official'' THEN c.mode:=''practice''; END IF;',
    '-- Only current snapshots change.',
    'INSERT INTO public.games(id,match_id,game_number,state,stats,totals,finished,mode,is_practice)'
  ] LOOP
    IF array_length(string_to_array(src,anchor),1) IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'unexpected match command at %',anchor;
    END IF;
  END LOOP;
  src:=replace(src,'IF mode=''official'' OR jsonb_typeof(item->''name'')','IF jsonb_typeof(item->''name'')');
  src:=replace(src,'PERFORM private.sc004_validate_rules(',$create$-- SQ_PAIRS_BEGIN
    IF mode='official' AND (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(roster) p)<2 THEN
      RAISE invalid_parameter_value;
    END IF;
    -- SQ_PAIRS_END
    PERFORM private.sc004_validate_rules($create$);
  src:=replace(src,'IF c.mode=''official'' THEN c.mode:=''practice''; END IF;','-- SQ_PAIRS_GUEST');
  src:=replace(src,'-- Only current snapshots change.',$update$-- SQ_PAIRS_UPDATE_BEGIN
    IF c.mode='official' OR (c.mode='practice' AND c.rules->>'gameFormat'='match_play'
        AND c.rules->>'gameVariant'='classic' AND NOT c.single_game) THEN
      c.mode:=CASE WHEN (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(roster) p)>=2
        THEN 'official' ELSE 'practice' END;
    END IF;
    -- SQ_PAIRS_UPDATE_END
    -- Only current snapshots change.$update$);
  src:=replace(src,anchor,$save$-- SQ_PAIRS_SAVE_BEGIN
  IF c.mode='official' THEN
    IF (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(c.roster) p)<2 THEN
      RAISE invalid_parameter_value;
    END IF;
    -- Keep board positions, names and totals. Distinguish new guests from legacy null IDs.
    SELECT jsonb_set(clean_state,'{players}',jsonb_agg(CASE WHEN p->>'id' IS NULL
      THEN p || '{"sq_guest":true}'::jsonb ELSE p END ORDER BY idx))
      INTO clean_state FROM jsonb_array_elements(c.roster) WITH ORDINALITY r(p,idx);
  END IF;
  -- SQ_PAIRS_SAVE_END
  $save$||anchor);
  EXECUTE src;

  -- Keep the complete game visible, but never attribute guest rows by name.
  FOREACH obj IN ARRAY ARRAY['v_player_game_scores_official_clean','v_player_round_scores_mode_clean',
    'v_round_high_scores_official_clean_app','v_ach_david_goliath'] LOOP
    SELECT pg_get_viewdef(c.oid,false),c.reloptions INTO STRICT definition,settings
      FROM pg_class c WHERE c.oid=format('public.%I',obj)::regclass AND c.relkind='v';
    IF obj='v_round_high_scores_official_clean_app' THEN
      anchor:='WHERE ((g.finished IS TRUE)';
      predicate:=$expr$(g.state_json->'players'->((player_board.p_idx-1)::integer)->>'sq_guest') IS DISTINCT FROM 'true'$expr$;
    ELSE
      anchor:='WHERE ((NULLIF(btrim((p.player_obj';
      predicate:=$expr$(p.player_obj->>'sq_guest') IS DISTINCT FROM 'true'$expr$;
    END IF;
    IF array_length(string_to_array(definition,anchor),1) IS DISTINCT FROM 2 OR strpos(definition,'sq_guest')>0
      THEN RAISE EXCEPTION 'unexpected score view %',obj; END IF;
    EXECUTE format('CREATE OR REPLACE VIEW public.%I %s AS %s',obj,
      CASE WHEN settings IS NULL THEN '' ELSE 'WITH ('||array_to_string(settings,',')||')' END,
      replace(definition,anchor,'WHERE '||predicate||' AND '||substr(anchor,7)));
  END LOOP;
END $patch$;
COMMIT;
