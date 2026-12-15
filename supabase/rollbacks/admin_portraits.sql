BEGIN;
DO $$ DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM private.sq_portrait_restore LOOP
 IF r.installed IS DISTINCT FROM (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid WHERE p.proname=r.name AND n.nspname IN ('private','public')) THEN RAISE EXCEPTION 'Newer definition for %',r.name; END IF;
 EXECUTE r.ddl;
 END LOOP;
END $$;
-- Private data is retained and inaccessible to clients after rollback.
COMMIT;
