-- v3.08: approval is a property of a server-verified link. No account data in public tables.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure)
     IS DISTINCT FROM '7ce39b7f133be029434b967ec358d553'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='private.sq_match_invite(text,jsonb,uuid,uuid)'::regprocedure)
     IS DISTINCT FROM 'b8ffda4d020c9b5da31eb73593a72fe8'
 THEN RAISE EXCEPTION 'Unexpected live command or invitation version'; END IF;
END $$;
CREATE TABLE private.sq_entry_restore (name text primary key, ddl text not null);
INSERT INTO private.sq_entry_restore SELECT proname,pg_get_functiondef(oid) FROM pg_proc WHERE oid IN
 ('public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)'::regprocedure,
  'private.sq_match_invite(text,jsonb,uuid,uuid)'::regprocedure);
CREATE TABLE private.sq_applications(
 id uuid primary key default gen_random_uuid(), actor uuid NOT NULL, request_id uuid UNIQUE NOT NULL,
 details jsonb NOT NULL, invited_by uuid, requested timestamptz NOT NULL DEFAULT now(),
 decision text CHECK(decision IN ('approved','refused')), decided_at timestamptz, decided_by uuid
);
CREATE UNIQUE INDEX sq_waiting_actor ON private.sq_applications(actor) WHERE decision IS NULL;
CREATE UNIQUE INDEX sq_waiting_name ON private.sq_applications(lower(trim(details->>'name'))) WHERE decision IS NULL;
ALTER TABLE private.sq_match_invites ADD COLUMN invited_by uuid;
CREATE TABLE private.sq_provisional_games(
 game_id uuid primary key, match_id uuid NOT NULL, game_number int NOT NULL,
 played timestamptz NOT NULL DEFAULT clock_timestamp(), snapshot jsonb NOT NULL, stats jsonb,
 totals integer[] NOT NULL, kind text NOT NULL, win_indexes integer[] NOT NULL, single_game boolean NOT NULL
);
CREATE TABLE private.sq_provisional_turns(
 game_id uuid REFERENCES private.sq_provisional_games ON DELETE CASCADE, player uuid,
 round_number int, go_number int, started timestamptz, ended timestamptz,
 PRIMARY KEY(game_id,player,round_number,go_number)
);
CREATE TABLE private.sq_hosts(scope uuid PRIMARY KEY, actor uuid NOT NULL);
DO $$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['sq_applications','sq_provisional_games','sq_provisional_turns','sq_hosts','sq_entry_restore'] LOOP
   EXECUTE format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY',n);
   EXECUTE format('REVOKE ALL ON private.%I FROM PUBLIC,anon,authenticated,service_role',n);
 END LOOP;
END $$;

CREATE FUNCTION private.sq_approved(actor uuid,sid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT FROM private.sq_player_links l JOIN public.players p ON p.id=l.player_id
   JOIN auth.users u ON u.id=l.user_id JOIN auth.sessions s ON s.user_id=u.id
   WHERE l.user_id=actor AND s.id=sid AND NOT l.paused AND p.deleted_at IS NULL
     AND (s.not_after IS NULL OR s.not_after>now()) AND u.deleted_at IS NULL
     AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE
     AND (u.banned_until IS NULL OR u.banned_until<=now()))
$$;
REVOKE ALL ON FUNCTION private.sq_approved(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- The temporary identity exists only inside an approved host's invitation.
CREATE FUNCTION private.sq_entry_profile(pid uuid, host uuid, mid uuid)
RETURNS SETOF public.players LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT * FROM public.players p WHERE p.id=pid AND p.deleted_at IS NULL
 UNION ALL
 SELECT (jsonb_populate_record(NULL::public.players,a.details||jsonb_build_object('id',pid))).*
 FROM private.sq_applications a WHERE a.id=pid AND a.invited_by=host
 AND (a.decision IS NULL OR (a.decision='refused' AND EXISTS(
 SELECT FROM private.sc004_controllers c WHERE c.match_id=mid AND c.roster @> jsonb_build_array(jsonb_build_object('id',pid)))))
$$;

CREATE FUNCTION private.sq_effective_roster(rows_json jsonb) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_agg(CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',null,'name','Guest '||ord,'sq_guest',true)
     WHEN item->>'id' IS NULL THEN item||'{"sq_guest":true}'::jsonb ELSE item END ORDER BY ord)
 FROM jsonb_array_elements(rows_json) WITH ORDINALITY r(item,ord)
 LEFT JOIN private.sq_applications a ON a.id=(item->>'id')::uuid AND a.decision IS DISTINCT FROM 'approved'
$$;

-- Keep provisional scores out of games, public history, high scores and derived views.
-- Run on completion and again after the last applicant has a decision.
CREATE FUNCTION private.sq_release_game(gid uuid) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE g private.sq_provisional_games; lineup jsonb; t private.sq_provisional_turns;
 m text; practice boolean; i int; pid uuid; payload jsonb; current_rows jsonb;
BEGIN
 SELECT * INTO g FROM private.sq_provisional_games WHERE game_id=gid FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(g.snapshot->'players') r
    JOIN private.sq_applications a ON a.id=(r->>'id')::uuid WHERE a.decision IS NULL)
 THEN RETURN false; END IF;
 lineup:=private.sq_effective_roster(g.snapshot->'players');
 m:=g.kind;
 IF m='official' AND (SELECT count(DISTINCT r->>'id') FROM jsonb_array_elements(lineup) r)<2 THEN m:='practice'; END IF;
 practice:=m IN ('practice','vs_shadow');
 payload:=g.snapshot||jsonb_build_object('players',lineup,'mode',m,'gameMode',m,'is_practice',practice);
 INSERT INTO public.games(id,match_id,game_number,state,stats,totals,finished,mode,is_practice,created_at)
 VALUES(gid,g.match_id,g.game_number,payload,g.stats,g.totals,true,CASE WHEN m='turbo' THEN 'unofficial' ELSE m END,practice,g.played);
 IF m<>'turbo' THEN
   FOR i IN 0..jsonb_array_length(lineup)-1 LOOP
     pid:=(lineup->i->>'id')::uuid;
     IF pid IS NULL OR g.totals[i+1]<=0 THEN CONTINUE; END IF;
     IF m='official' THEN
       INSERT INTO public.high_scores_sp(name,score,ts,player_id,game_id) VALUES(lineup->i->>'name',g.totals[i+1],g.played,pid,gid);
     ELSE
       INSERT INTO public.high_scores(name,score,ts,player_id,game_id) VALUES(lineup->i->>'name',g.totals[i+1],g.played,pid,gid);
     END IF;
   END LOOP;
 END IF;
 FOR t IN SELECT * FROM private.sq_provisional_turns WHERE game_id=gid LOOP
   IF lineup @> jsonb_build_array(jsonb_build_object('id',t.player)) THEN
     PERFORM public.log_player_go(gid,t.player,t.round_number,t.go_number,t.started,t.ended);
   END IF;
 END LOOP;
 SELECT private.sq_effective_roster(c.roster) INTO current_rows FROM private.sc004_controllers c WHERE c.match_id=g.match_id;
 -- Only publish wins at release. Map winners into the current throw order by original identity.
 IF NOT g.single_game THEN
   UPDATE public.matches m SET wins=(
     SELECT jsonb_agg(coalesce((m.wins->>(cur.ord::int-1))::int,0)+CASE WHEN EXISTS(
       SELECT FROM jsonb_array_elements(g.snapshot->'players') WITH ORDINALITY old(item,ord)
       WHERE (old.ord::int-1)=ANY(g.win_indexes)
         AND coalesce(old.item->>'id',lower(old.item->>'name'))=coalesce(cur.item->>'id',lower(cur.item->>'name'))
     ) THEN 1 ELSE 0 END ORDER BY cur.ord)
     FROM private.sc004_controllers c CROSS JOIN LATERAL jsonb_array_elements(c.roster) WITH ORDINALITY cur(item,ord)
     WHERE c.match_id=g.match_id
   ) WHERE m.id=g.match_id;
 END IF;
 UPDATE public.matches SET players=current_rows, total_games=greatest(total_games,g.game_number),
   mode=CASE WHEN m='turbo' THEN 'unofficial' ELSE m END,is_practice=practice,
   history=history||jsonb_build_array(jsonb_build_object('game_id',gid,'totals',to_jsonb(g.totals),'mode',m))
 WHERE id=g.match_id;
 UPDATE public.match_players SET player_id=(current_rows->player_index->>'id')::uuid,
   player_name=current_rows->player_index->>'name' WHERE match_id=g.match_id;
 DELETE FROM private.sq_provisional_games WHERE game_id=gid;
 RETURN true;
END $$;
CREATE FUNCTION private.sq_review(body jsonb, reviewer uuid, sid uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r private.sq_applications; answer text:=body->>'decision'; items jsonb; gid uuid;
BEGIN
 PERFORM public.sq_sc004_admin(jsonb_build_object('operation','status','request_id',gen_random_uuid()),reviewer,sid,NULL);
 IF body->>'operation'='applications' THEN
   SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.details->>'name','email',u.email,
     'host',p.name,'requested',a.requested) ORDER BY a.requested)
   INTO items FROM private.sq_applications a LEFT JOIN auth.users u ON u.id=a.actor
   LEFT JOIN private.sq_player_links l ON l.user_id=a.invited_by LEFT JOIN public.players p ON p.id=l.player_id
   WHERE a.decision IS NULL;
   RETURN jsonb_build_object('ok',true,'items',coalesce(items,'[]'::jsonb));
 END IF;
 IF coalesce((SELECT held FROM private.sc004_write_control WHERE singleton),true) THEN RAISE sqlstate '55000'; END IF;
 IF answer IS NULL OR answer NOT IN ('approved','refused') THEN RAISE invalid_parameter_value; END IF;
 PERFORM pg_advisory_xact_lock(674007,1);
 SELECT * INTO STRICT r FROM private.sq_applications WHERE id=(body->>'application')::uuid FOR UPDATE;
 IF r.decision IS NOT NULL THEN
   IF r.decision<>answer THEN RAISE unique_violation; END IF;
   RETURN '{"ok":true}'::jsonb;
 END IF;
 PERFORM pg_advisory_xact_lock(674005,hashtext(r.actor::text));
 IF answer='approved' THEN
   IF NOT EXISTS(SELECT FROM auth.users WHERE id=r.actor AND deleted_at IS NULL AND email_confirmed_at IS NOT NULL
       AND is_anonymous IS FALSE AND (banned_until IS NULL OR banned_until<=now())) THEN RAISE insufficient_privilege; END IF;
   PERFORM pg_advisory_xact_lock(hashtext(lower(trim(r.details->>'name'))));
   IF EXISTS(SELECT FROM public.players WHERE lower(name)=lower(trim(r.details->>'name'))) THEN RAISE unique_violation; END IF;
   INSERT INTO public.players(id,name,initials,first_name,last_name,nickname,avatar_id)
     VALUES(r.id,trim(r.details->>'name'),r.details->>'initials',r.details->>'first_name',r.details->>'last_name',
       r.details->>'nickname',(r.details->>'avatar_id')::smallint);
   INSERT INTO private.sq_player_links(user_id,player_id) VALUES(r.actor,r.id);
 END IF;
 UPDATE private.sq_applications SET decision=answer,decided_at=clock_timestamp(),decided_by=reviewer,
   details=CASE WHEN answer='approved' THEN '{}'::jsonb ELSE jsonb_build_object('name',details->>'name') END
 WHERE id=r.id;
 FOR gid IN SELECT game_id FROM private.sq_provisional_games
    WHERE (snapshot->'players') @> jsonb_build_array(jsonb_build_object('id',r.id)) ORDER BY played,game_number
 LOOP PERFORM private.sq_release_game(gid); END LOOP;
 RETURN jsonb_build_object('ok',true,'decision',answer);
END $$;

CREATE FUNCTION private.sq_request(body jsonb, applicant uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r private.sq_applications; inviter uuid;
BEGIN
 IF body ? 'invite' OR body ? 'proof' THEN
   SELECT i.invited_by INTO inviter FROM private.sq_match_invites i JOIN private.sq_match_places p ON p.invite=i.id
     WHERE i.id=(body->>'invite')::uuid AND p.phone_hash=sha256(uuid_send((body->>'proof')::uuid))
       AND i.expires_at>now() AND p.player_id IS NULL;
   IF inviter IS NULL THEN RAISE insufficient_privilege; END IF;
 END IF;
 SELECT * INTO r FROM private.sq_applications WHERE actor=applicant AND decision IS NULL;
 IF NOT FOUND THEN
   IF (SELECT count(*) FROM private.sq_applications WHERE actor=applicant AND requested>now()-interval '24 hours')>=5
     THEN RETURN '{"ok":false,"code":"rate_limited"}'::jsonb; END IF;
   INSERT INTO private.sq_applications(actor,request_id,details,invited_by)
     VALUES(applicant,(body->>'request_id')::uuid,body-'request_id'-'invite'-'proof',inviter) RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('ok',true,'pending',true,'id',r.id);
END $$;

CREATE FUNCTION private.sq_entry_status(op text, body jsonb, actor_id uuid,sid uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r private.sq_applications; existing jsonb;
BEGIN
 IF op='link_claim' THEN PERFORM pg_advisory_xact_lock(674005,hashtext(actor_id::text)); END IF;
 existing:=private.sq_player_account('link_status','{}',actor_id,sid);
 IF existing->'profile' IS NULL OR existing->'profile'='null'::jsonb THEN
   SELECT * INTO r FROM private.sq_applications WHERE actor=actor_id ORDER BY requested DESC LIMIT 1;
   IF FOUND AND (r.decision IS NULL OR r.decision='refused') THEN
     IF op='link_status' THEN RETURN existing||jsonb_build_object('pending',r.decision IS NULL,'refused',r.decision IS NOT DISTINCT FROM 'refused'); END IF;
     IF op IN ('link_claim','link_choices') THEN RAISE insufficient_privilege; END IF;
   END IF;
 END IF;
 IF op='link_status' THEN RETURN existing; END IF;
 RETURN private.sq_player_account(op,body,actor_id,sid);
END $$;
REVOKE ALL ON FUNCTION private.sq_request(jsonb,uuid),private.sq_review(jsonb,uuid,uuid),
 private.sq_entry_profile(uuid,uuid,uuid),private.sq_entry_status(text,jsonb,uuid,uuid),
 private.sq_effective_roster(jsonb),private.sq_release_game(uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $patch$
DECLARE d text;
BEGIN
 SELECT ddl INTO STRICT d FROM private.sq_entry_restore WHERE name='sq_match_invite';
 d:=replace(d,'INSERT INTO private.sq_match_invites(host_hash,selected) VALUES(proof,reserved)',
   'INSERT INTO private.sq_match_invites(host_hash,selected,invited_by) VALUES(proof,reserved,actor)');
 d:=replace(d,'IF room.host_hash<>proof','IF room.invited_by IS DISTINCT FROM actor OR room.host_hash<>proof');
 d:=replace(d,'CASE WHEN p.id IS NOT NULL THEN',$pending$CASE WHEN a.id IS NOT NULL THEN
   a.details||jsonb_build_object('id',a.id,'pending',true)
   WHEN p.id IS NOT NULL THEN$pending$);
 d:=replace(d,'LEFT JOIN public.players p ON p.id=s.player_id',
   'LEFT JOIN private.sq_applications a ON a.id=s.player_id AND a.decision IS NULL AND a.invited_by=room.invited_by LEFT JOIN public.players p ON p.id=s.player_id');
 d:=replace(d,'IF target IS NULL THEN RAISE insufficient_privilege;', $temp$IF target IS NULL AND room.invited_by IS NOT NULL THEN
   UPDATE private.sq_applications SET invited_by=room.invited_by WHERE actor=sq_match_invite.actor AND decision IS NULL
     AND (invited_by IS NULL OR invited_by=room.invited_by) RETURNING id INTO target;
   END IF;
   IF target IS NULL THEN RAISE insufficient_privilege;$temp$);
 d:=replace(d,'WHERE actor=sq_match_invite.actor','WHERE sq_applications.actor=sq_match_invite.actor');
 EXECUTE d;
 SELECT ddl INTO STRICT d FROM private.sq_entry_restore WHERE name='sq_sc004_command';
 d:=replace(d,'-- SQ_INVITES_BEGIN',$gate$
 IF p_action='admin_action' AND p_body->>'operation' IN ('applications','review_application') THEN
    RETURN private.sq_review(p_body,p_admin_user,p_admin_session);
 END IF;
 IF p_action NOT IN ('admin_action','link_status','link_choices','link_claim','link_remove','hub_edit','hub_pause','hub_delete','qr_claim','qr_finish','create_player','visit') THEN
   IF NOT private.sq_approved(p_admin_user,p_admin_session) THEN RAISE insufficient_privilege; END IF;
   IF EXISTS(SELECT FROM private.sq_hosts WHERE scope=coalesce((p_body->>'match_id')::uuid,(p_body->>'training_id')::uuid)
     AND actor<>p_admin_user) THEN RAISE insufficient_privilege; END IF;
 END IF;
 -- SQ_INVITES_BEGIN$gate$);
 d:=replace(d,'RETURN private.sq_player_account(p_action,p_body,p_admin_user,p_admin_session);',
   'RETURN private.sq_entry_status(p_action,p_body,p_admin_user,p_admin_session);');
 d:=replace(d,'''request_id'',''name'',''initials'',''first_name'',''last_name'',''nickname'',''avatar_id''',
   '''request_id'',''name'',''initials'',''first_name'',''last_name'',''nickname'',''avatar_id'',''invite'',''proof''');
 d:=overlay(d placing $register$RETURN private.sq_request(p_body,p_admin_user);
 END IF;
 $register$ FROM strpos(d,'-- Deliberately INSERT-only') FOR strpos(d,'IF p_action = ''create_match'' THEN')-strpos(d,'-- Deliberately INSERT-only'));
 d:=replace(d,'SELECT * INTO saved FROM public.players WHERE id = (item->>''id'')::uuid AND deleted_at IS NULL;',
    'SELECT * INTO saved FROM private.sq_entry_profile((item->>''id'')::uuid,p_admin_user,NULL);');
 d:=replace(d,'SELECT * INTO saved FROM public.players WHERE id=(item->>''id'')::uuid AND deleted_at IS NULL;',
    'SELECT * INTO saved FROM private.sq_entry_profile((item->>''id'')::uuid,p_admin_user,mid);');
 d:=replace(d,'VALUES(mid,1,roster,','VALUES(mid,1,private.sq_effective_roster(roster),');
 d:=replace(d,'UPDATE public.matches SET players=roster,','UPDATE public.matches SET players=private.sq_effective_roster(roster),');
 d:=replace(d,'VALUES(mid,i,(roster->i->>''id'')::uuid,roster->i->>''name'')',
    'VALUES(mid,i,(private.sq_effective_roster(roster)->i->>''id'')::uuid,private.sq_effective_roster(roster)->i->>''name'')');
 d:=replace(d,'INSERT INTO private.sc004_requests(request_id,issue_hash,receipt)', 'INSERT INTO private.sq_hosts VALUES(mid,p_admin_user);
    INSERT INTO private.sc004_requests(request_id,issue_hash,receipt)');
 d:=replace(d,'RETURN private.sc004_training(p_action,p_token_hash,p_body,p_issue_hash);',$training$
   receipt:=private.sc004_training(p_action,p_token_hash,p_body,p_issue_hash);
   IF p_action='create_training' THEN
     INSERT INTO private.sq_hosts VALUES((receipt->>'training_id')::uuid,p_admin_user) ON CONFLICT DO NOTHING;
   END IF;
   RETURN receipt;$training$);
 d:=replace(d,'RETURN private.sc004_append_event(c,s,p_body);',$event$
    IF EXISTS(SELECT FROM private.sq_provisional_games WHERE game_id=gid)
      OR EXISTS(SELECT FROM private.sq_applications WHERE id=(p_body#>>'{event,player_id}')::uuid AND decision='refused')
    THEN RAISE insufficient_privilege; END IF;
    RETURN private.sc004_append_event(c,s,p_body);$event$);
 d:=replace(d,'IF EXISTS(SELECT 1 FROM public.player_go_events WHERE game_id=gid',$turn$
    IF EXISTS(SELECT FROM private.sq_provisional_games WHERE game_id=gid FOR UPDATE) THEN
       INSERT INTO private.sq_provisional_turns VALUES(gid,uid,(p_body->>'round_number')::int,(p_body->>'go_number')::int,
         (p_body->>'started_at')::timestamptz,(p_body->>'ended_at')::timestamptz) ON CONFLICT DO NOTHING;
       RETURN '{"ok":true}'::jsonb;
    END IF;
    IF EXISTS(SELECT FROM private.sq_applications WHERE id=uid AND decision='refused') THEN RETURN '{"ok":true}'::jsonb; END IF;
    IF EXISTS(SELECT 1 FROM public.player_go_events WHERE game_id=gid$turn$);
 d:=replace(d,'  INSERT INTO public.games(id,match_id,game_number,state,stats,totals,finished,mode,is_practice)',$hold$
  IF EXISTS(SELECT FROM jsonb_array_elements(c.roster) x JOIN private.sq_applications a ON a.id=(x->>'id')::uuid
       WHERE a.decision IS DISTINCT FROM 'approved') THEN
    PERFORM pg_advisory_xact_lock(674007,1);
    INSERT INTO private.sq_provisional_games(game_id,match_id,game_number,snapshot,stats,totals,kind,win_indexes,single_game)
       VALUES(gid,mid,s.game_number,clean_state,p_body->'stats',totals,c.mode,winners,c.single_game);
    receipt:=jsonb_build_object('ok',true,'id',gid,'game_id',gid,'match_id',mid,'game_number',s.game_number,
       'created_at',clock_timestamp(),'provisional',NOT private.sq_release_game(gid));
    UPDATE private.sc004_slots SET status='completed',payload=p_body,receipt=cmd.receipt WHERE game_id=gid;
    RETURN receipt;
  END IF;
  INSERT INTO public.games(id,match_id,game_number,state,stats,totals,finished,mode,is_practice)$hold$);
 IF strpos(d,'private.sq_release_game(gid)')=0 OR strpos(d,'INSERT INTO public.players(')>0
    OR strpos(d,'private.sq_request(p_body')=0 OR strpos(d,'private.sq_entry_profile(')=0
 THEN RAISE EXCEPTION 'Missing required approval path'; END IF;
 EXECUTE d;
END $patch$;
COMMIT;
