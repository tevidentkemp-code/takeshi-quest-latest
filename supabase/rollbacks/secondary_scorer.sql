-- Roll back clients first. Invalidates all pairings and discards ONLY ephemeral
-- secondary mailbox data. Existing SC-004 grants, games and results are untouched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION public.sq_secondary_scorer(text,uuid,text,jsonb);
DROP FUNCTION private.sq_secondary_scorer_impl(text,uuid,text,jsonb);
DROP FUNCTION private.sq_secondary_valid_action(jsonb,jsonb);
DROP FUNCTION private.sq_secondary_valid_view(jsonb,uuid,integer);
DROP TABLE private.sq_secondary_receipts;
DROP TABLE private.sq_secondary_sessions;
COMMIT;
