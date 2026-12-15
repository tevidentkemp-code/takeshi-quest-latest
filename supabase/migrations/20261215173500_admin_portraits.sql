BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE private.sq_portraits(
 id int GENERATED ALWAYS AS IDENTITY (START WITH 33) PRIMARY KEY,
 special boolean NOT NULL, image text NOT NULL, UNIQUE(special, digest_key) ,
 digest_key bytea NOT NULL
);
CREATE TABLE private.sq_portrait_access(
 pid uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
 vvip boolean NOT NULL, assigned int, chosen int,
 CHECK(vvip OR assigned IS NULL)
);
CREATE TABLE private.sq_portrait_restore (name text PRIMARY KEY, ddl text NOT NULL, installed text);
REVOKE ALL ON private.sq_portraits,private.sq_portrait_access,private.sq_portrait_restore FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE private.sq_portraits ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sq_portrait_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sq_portrait_restore ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION private.sq_portrait_admin(b jsonb,u uuid,s uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE op text:=b->>'operation'; target_pid uuid; v boolean; pick int; own int; is_special boolean; img text; raw bytea; res jsonb; old_id int; prior private.sc004_admin_requests; rid uuid:=(b->>'request_id')::uuid;
BEGIN
 PERFORM public.sq_sc004_admin('{"operation":"status"}',u,s,NULL);
 IF op='portrait_list' THEN
   RETURN jsonb_build_object('ok',true,'portraits',coalesce((SELECT jsonb_agg(to_jsonb(p)-'digest_key' ORDER BY id) FROM private.sq_portraits p),'[]'),
      'access',coalesce((SELECT jsonb_object_agg(pid0.pid,to_jsonb(pid0)) FROM private.sq_portrait_access pid0 JOIN public.players pl ON pl.id=pid0.pid WHERE pl.deleted_at IS NULL),'{}'));
 END IF;
 IF coalesce((SELECT held FROM private.sc004_write_control WHERE singleton FOR SHARE),true) THEN RAISE sqlstate '55000'; END IF;
 IF op='portrait_add' THEN
   img:=b->>'image';
   IF jsonb_typeof(b->'special') IS DISTINCT FROM 'boolean' OR img IS NULL OR length(img)>90000 OR img !~ '^[a-zA-Z0-9+/]+=*$' THEN RAISE invalid_parameter_value; END IF;
   raw:=decode(img,'base64');
   IF length(raw)<30 OR ((substring(raw,1,4)<>decode('52494646','hex') OR substring(raw,9,8)<>decode('5745425056503820','hex')
      OR substring(raw,24,3)<>decode('9d012a','hex') OR substring(raw,27,4)<>decode('00010001','hex'))
     AND (substring(raw,1,3)<>decode('ffd8ff','hex') OR substring(raw,length(raw)-1,2)<>decode('ffd9','hex')
       OR position(decode('ffc00011080100010003','hex') in substring(raw,1,4096))=0)) THEN RAISE invalid_parameter_value; END IF;
   INSERT INTO private.sq_portraits(special,image,digest_key) VALUES((b->>'special')::boolean,img,sha256(raw))
     ON CONFLICT(special,digest_key) DO UPDATE SET image=excluded.image RETURNING id INTO pick;
   RETURN jsonb_build_object('ok',true,'id',pick);
 END IF;
 IF op='portrait_save' THEN
   PERFORM pg_advisory_xact_lock(hashtext(u::text||rid::text));
   SELECT * INTO prior FROM private.sc004_admin_requests WHERE user_id=u AND request_id=rid;
   IF FOUND THEN
     IF prior.payload<>b THEN RAISE unique_violation; END IF;
     RETURN prior.receipt;
   END IF;
 END IF;
 IF op='review_application' THEN
   target_pid:=(b->>'application')::uuid;
   PERFORM pg_advisory_xact_lock(674007,1);
   IF EXISTS(SELECT FROM private.sq_applications a WHERE a.id=target_pid AND decision IS NOT NULL) THEN RETURN private.sq_review(b,u,s); END IF;
   res:=private.sq_review(b,u,s);
 ELSE
   target_pid:=(b->>'player_id')::uuid;
 END IF;
 SELECT avatar_id INTO STRICT old_id FROM public.players WHERE id=target_pid AND deleted_at IS NULL FOR UPDATE;
 v:=(b->>'vvip')::boolean;
 pick:=(b->>'portrait')::int;
 IF v IS NULL OR pick IS NULL OR pick<1 THEN RAISE invalid_parameter_value; END IF;
 IF pick>32 THEN SELECT p.special INTO STRICT is_special FROM private.sq_portraits p WHERE id=pick;
 ELSE is_special:=pick NOT BETWEEN 10 AND 29; END IF;
 IF pick BETWEEN 30 AND 32 AND pick IS DISTINCT FROM old_id THEN RAISE insufficient_privilege; END IF;
 IF is_special AND NOT v AND NOT (pick=coalesce(old_id,0) AND NOT EXISTS(SELECT FROM private.sq_portrait_access a WHERE a.pid=target_pid AND a.vvip)) THEN RAISE insufficient_privilege; END IF;
 IF v THEN
   IF is_special THEN own:=pick;
   ELSE SELECT a.assigned INTO own FROM private.sq_portrait_access a WHERE a.pid=target_pid; END IF;
 END IF;
 IF op='portrait_save' THEN
   IF jsonb_typeof(b->'profile') IS DISTINCT FROM 'object' OR (b->'profile')-ARRAY['first_name','last_name','initials','nickname']<>'{}'::jsonb THEN RAISE invalid_parameter_value; END IF;
   res:=public.sq_sc004_admin(jsonb_build_object('operation','update_player','player_id',target_pid,'request_id',gen_random_uuid(),
      'profile',(b->'profile')||jsonb_build_object('avatar_id',CASE WHEN pick<=32 THEN pick ELSE 10 END)),u,s,NULL);
   IF res->>'ok' IS DISTINCT FROM 'true' THEN RAISE invalid_parameter_value; END IF;
 ELSE
   UPDATE public.players SET avatar_id=CASE WHEN pick<=32 THEN pick ELSE 10 END WHERE id=target_pid;
 END IF;
 INSERT INTO private.sq_portrait_access VALUES(target_pid,v,own,CASE WHEN pick>32 THEN pick END)
 ON CONFLICT ON CONSTRAINT sq_portrait_access_pkey DO UPDATE SET vvip=excluded.vvip,assigned=excluded.assigned,chosen=excluded.chosen;
 IF op='portrait_save' THEN
   INSERT INTO private.sc004_admin_requests(user_id,request_id,payload,receipt) VALUES(u,rid,b,res);
 END IF;
 RETURN res;
END $$;
REVOKE ALL ON FUNCTION private.sq_portrait_admin(jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $install$
DECLARE d text; a text; f record;
BEGIN
 FOR f IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE (n.nspname='private' AND p.proname IN ('sq_player_account','sq_review','sq_request','sq_entry_status')) OR (n.nspname='public' AND p.proname='sq_sc004_command') LOOP
 d:=pg_get_functiondef(f.oid);
 INSERT INTO private.sq_portrait_restore(name,ddl) VALUES(f.proname,d);
 IF f.proname='sq_sc004_command' THEN
 a:='RETURN private.sq_review(p_body,p_admin_user,p_admin_session);';
 d:=replace(d,a,$patch$IF p_body->>'decision'='approved' AND p_body->>'operation'='review_application' AND p_body?'portrait' THEN
 RETURN private.sq_portrait_admin(p_body,p_admin_user,p_admin_session); END IF;
 RETURN private.sq_review(p_body,p_admin_user,p_admin_session);$patch$);
 d:=replace(d,'-- SQ_INVITES_BEGIN',$patch$IF p_action='admin_action' AND p_body->>'operation' IN ('portrait_list','portrait_add','portrait_save') THEN
 RETURN private.sq_portrait_admin(p_body,p_admin_user,p_admin_session); END IF;
 -- SQ_INVITES_BEGIN$patch$);
 ELSIF f.proname='sq_entry_status' THEN
 d:=replace(d,$old$private.sq_player_account('link_status','{}',actor_id,sid)$old$,$new$private.sq_player_account('link_status',CASE WHEN op='link_status' THEN body ELSE '{}'::jsonb END,actor_id,sid)$new$);
 ELSIF f.proname='sq_request' THEN
 d:=replace(d,'IF body ? ''invite''',$patch$IF (body->>'avatar_id')::int NOT BETWEEN 10 AND 29 THEN RAISE insufficient_privilege; END IF;
 IF body ? 'invite'$patch$);
 ELSIF f.proname='sq_review' THEN
 d:=replace(d,'(r.details->>''avatar_id'')::smallint',$patch$CASE WHEN (r.details->>'avatar_id')::int BETWEEN 10 AND 29 THEN (r.details->>'avatar_id')::smallint ELSE 10 END$patch$);
 d:=replace(d,'''host'',p.name',$patch$'avatar',CASE WHEN (a.details->>'avatar_id')::int BETWEEN 10 AND 29 THEN (a.details->>'avatar_id')::int ELSE 10 END,'host',p.name$patch$);
 ELSE
 d:=replace(d,'UPDATE public.players SET first_name=NULL','DELETE FROM private.sq_portrait_access WHERE pid=profile.id; UPDATE public.players SET first_name=NULL');
 d:=replace(d,'avatar:=(body->>''avatar_id'')::smallint;',$patch$avatar:=(body->>'avatar_id')::smallint;
    IF body?'portrait' THEN
      DECLARE choice int:=(body->>'portrait')::int;
      BEGIN
        IF choice IS NULL OR NOT (choice BETWEEN 10 AND 29 OR choice=coalesce(profile.avatar_id,0) AND choice>0
          OR EXISTS(SELECT FROM private.sq_portraits WHERE id=choice AND NOT special)
          OR EXISTS(SELECT FROM private.sq_portrait_access a WHERE a.pid=profile.id AND a.vvip AND (choice BETWEEN 1 AND 9 OR EXISTS(SELECT FROM private.sq_portraits WHERE id=choice)))) THEN RAISE insufficient_privilege; END IF;
        avatar:=CASE WHEN choice>32 THEN 10 ELSE choice END;
        INSERT INTO private.sq_portrait_access(pid,vvip,chosen) VALUES(profile.id,false,CASE WHEN choice>32 THEN choice END)
          ON CONFLICT(pid) DO UPDATE SET chosen=excluded.chosen;
      END;
    ELSIF avatar NOT BETWEEN 10 AND 29 AND avatar IS DISTINCT FROM profile.avatar_id THEN RAISE insufficient_privilege;
    ELSIF avatar IS DISTINCT FROM profile.avatar_id THEN UPDATE private.sq_portrait_access SET chosen=NULL WHERE pid=profile.id;
    END IF;$patch$);
 d:=replace(d,'SELECT * INTO profile FROM public.players WHERE id=(result',$patch$IF body->>'portraits'='true' THEN
      result:=result||jsonb_build_object('portraits',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'image',p.image) ORDER BY p.id)
        FROM private.sq_portraits p WHERE NOT p.special OR EXISTS(SELECT FROM private.sq_portrait_access a JOIN public.players pl ON pl.id=a.pid
         WHERE pl.deleted_at IS NULL AND (a.chosen=p.id OR a.pid=(result#>>'{profile,id}')::uuid AND a.vvip))),'[]'),
        'display',coalesce((SELECT jsonb_object_agg(a.pid,a.chosen) FROM private.sq_portrait_access a JOIN public.players pl ON pl.id=a.pid WHERE a.chosen IS NOT NULL AND pl.deleted_at IS NULL),'{}'),
        'choices',coalesce((SELECT jsonb_agg(id ORDER BY id) FROM private.sq_portraits WHERE NOT special OR EXISTS(SELECT FROM private.sq_portrait_access WHERE pid=(result#>>'{profile,id}')::uuid AND vvip)),'[]'),
        'vvip',(SELECT vvip FROM private.sq_portrait_access WHERE pid=(result#>>'{profile,id}')::uuid AND vvip));
    END IF;
    SELECT * INTO profile FROM public.players WHERE id=(result$patch$);
 END IF;
 IF d=(SELECT ddl FROM private.sq_portrait_restore WHERE name=f.proname) THEN RAISE EXCEPTION 'portrait source mismatch %',f.proname; END IF;
 IF (f.proname='sq_player_account' AND (strpos(d,'sq_portraits')=0 OR strpos(d,'choice int')=0 OR strpos(d,'DELETE FROM private.sq_portrait_access')=0))
 OR (f.proname='sq_sc004_command' AND (strpos(d,'portrait_list')=0 OR strpos(d,'portrait_admin')=0 OR strpos(d,'p_body?''portrait''')=0))
 OR (f.proname='sq_review' AND (strpos(d,'''avatar'',CASE')=0 OR strpos(d,'THEN (r.details')=0)) THEN RAISE invalid_parameter_value; END IF;
 EXECUTE d;
 UPDATE private.sq_portrait_restore SET installed=md5(pg_get_functiondef(f.oid)) WHERE name=f.proname;
 END LOOP;
 IF (SELECT count(*) FROM private.sq_portrait_restore)<>5 THEN RAISE invalid_parameter_value; END IF;
END $install$;
COMMIT;
