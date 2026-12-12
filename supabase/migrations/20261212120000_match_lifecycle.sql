-- Preserve existing signatures, access grants, search paths and function attributes.
-- Stop on drift. This migration changes no historic results or identities.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $migration$
DECLARE
  patch record;
  definition text;
  original text;
  edited text;
  old_text text;
  new_text text;
  legacy_lookup constant text := 'IF uid IS NULL THEN SELECT id INTO uid FROM public.players WHERE name=nm';
  guarded_lookup constant text := $lookup$IF uid IS NULL AND item->'id' IS DISTINCT FROM 'null'::jsonb
          AND item->'player_id' IS DISTINCT FROM 'null'::jsonb
          AND coalesce(item->>'type', '') <> 'guest'
        THEN SELECT id INTO uid FROM public.players WHERE name=nm$lookup$;
  undo constant boolean := false;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.match_players_autolink()'::regprocedure,
     '890d31c6dd90320518bba9e6fc425da6', '    select p.id into new.player_id',
     $guest$    -- Explicit guests in the match roster must stay unlinked.
    if exists (
      select 1 from public.matches m where m.id = new.match_id
        and m.players -> new.player_index -> 'id' = 'null'::jsonb
        and m.players -> new.player_index ->> 'name' = new.player_name
    ) then
      return new;
    end if;
    select p.id into new.player_id$guest$),
    ('public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure,
     '55bae2ce936f48fc0410e02b0e72e190', 'NOT IN (1,3,5)', 'NOT IN (1,2,3,4,5)'),
    ('public.sq_sc004_admin(jsonb,uuid,uuid,text)'::regprocedure,
     'f1af256a2caf459146313f4016200848', 'NOT IN (1,3,5)', 'NOT IN (1,2,3,4,5)')
  ) AS patches(fn, baseline, before_text, after_text)
  LOOP
    SELECT pg_get_functiondef(oid), prosrc INTO STRICT definition, original
      FROM pg_proc WHERE oid = patch.fn;
    old_text := CASE WHEN undo THEN patch.after_text ELSE patch.before_text END;
    new_text := CASE WHEN undo THEN patch.before_text ELSE patch.after_text END;
    edited := replace(original, old_text, new_text);
    -- Legacy strings can still resolve by name. An explicit null ID denotes
    -- a guest, even if a saved player now has that name.
    IF patch.fn = 'public.sq_sc004_admin(jsonb,uuid,uuid,text)'::regprocedure THEN
      old_text := CASE WHEN undo THEN guarded_lookup ELSE legacy_lookup END;
      new_text := CASE WHEN undo THEN legacy_lookup ELSE guarded_lookup END;
      IF array_length(string_to_array(edited, old_text), 1) <> 2 THEN
        RAISE EXCEPTION 'Unexpected legacy roster lookup';
      END IF;
      edited := replace(edited, old_text, new_text);
    END IF;
    IF edited = original OR md5(CASE WHEN undo THEN edited ELSE original END) <> patch.baseline
       OR array_length(string_to_array(definition, original), 1) <> 2 THEN
      RAISE EXCEPTION 'Unexpected match function version for %', patch.fn;
    END IF;
    EXECUTE replace(definition, original, edited);
    IF (SELECT prosrc FROM pg_proc WHERE oid = patch.fn) IS DISTINCT FROM edited THEN
      RAISE EXCEPTION 'Match function verification failed for %', patch.fn;
    END IF;
  END LOOP;
END
$migration$;
COMMIT;
