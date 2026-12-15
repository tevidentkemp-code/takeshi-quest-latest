-- Recovery only. Restores collection and the former read permissions. Requires separate explicit approval.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $change$
DECLARE
  rpc regprocedure := 'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure;
  old_line text := $old$    -- Retired visit endpoint. Accept old clients without persisting identifiers.$old$;
  new_line text := $new$    INSERT INTO public.app_logons(day,device_id) VALUES((clock_timestamp() AT TIME ZONE 'UTC')::date,(p_body->>'device_id')::uuid::text) ON CONFLICT(day,device_id) DO NOTHING;$new$;
  body text;
  ddl text;
BEGIN
  SELECT prosrc, pg_get_functiondef(oid) INTO STRICT body, ddl FROM pg_proc WHERE oid = rpc;
  IF md5(body) <> 'bef7ec9d588b149089554177341e6c5e'
     OR array_length(string_to_array(body,old_line),1) IS DISTINCT FROM 2
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='players'
          AND policyname='players_select_anon' AND roles='{anon}' AND cmd='SELECT' AND qual='(deleted_at IS NULL)') THEN
    RAISE EXCEPTION 'Unexpected dispatcher or roster policy. No change applied.';
  END IF;
  EXECUTE replace(ddl,old_line,new_line);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=rpc) IS DISTINCT FROM '9e725f4d3f5648854a0737e9f1867a62'
    OR has_function_privilege('anon',rpc,'EXECUTE') OR has_function_privilege('authenticated',rpc,'EXECUTE')
    OR NOT has_function_privilege('service_role',rpc,'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected command signature or privileges';
  END IF;
END
$change$;
GRANT SELECT ON public.app_logons, public.players_archive TO anon, authenticated;
ALTER POLICY players_select_anon ON public.players USING (true);
COMMIT;
