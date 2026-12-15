-- Before any live requests, after read rollback only. If there are requests, keep
-- the hold, preserve the review queue and use a forward repair. No score deletion.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE copy text;
BEGIN
 IF EXISTS(SELECT FROM private.sq_applications) OR EXISTS(SELECT FROM private.sq_provisional_games)
 OR EXISTS(SELECT FROM private.sq_hosts) OR to_regprocedure('public.sq_require_player()') IS NOT NULL THEN
 RAISE EXCEPTION 'Retain live data. Forward repair required'; END IF;
 FOR copy IN SELECT ddl FROM private.sq_entry_restore LOOP EXECUTE copy; END LOOP;
END $$;
DROP FUNCTION private.sq_review(jsonb,uuid,uuid),private.sq_request(jsonb,uuid),private.sq_approved(uuid,uuid),
 private.sq_entry_profile(uuid,uuid,uuid),private.sq_entry_status(text,jsonb,uuid,uuid),
 private.sq_effective_roster(jsonb),private.sq_release_game(uuid);
ALTER TABLE private.sq_match_invites DROP COLUMN invited_by;
DROP TABLE private.sq_provisional_turns,private.sq_provisional_games,private.sq_applications,private.sq_hosts,private.sq_entry_restore;
COMMIT;
