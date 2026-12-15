import {test, before, after} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createSc004Handler} from '../../supabase/functions/_shared/sc004-handler.mjs';
const db = new PGlite();
const deleted=[];
let failDeletion=false;
const pin = process.env.SQ_FRIENDS_PLAYER_PIN ?? '0123';
const sql = file => readFileSync('supabase/migrations/'+file+'.sql','utf8');
function person(method='oauth') {
  const id=uuid(),email=id+'@gmail.com';
  const providerData=method==='oauth'?{email,identities:[{provider:'google',user_id:id,identity_data:{email,email_verified:true}}]}:{};
  return {id,session:uuid(),method,providerData};
}
const a=person(), b=person(), admin=person('password'), guest=person(), target=uuid();
function token(user) {
  const payload = {sub:user.id,session_id:user.session,iss:'fixture',role:'authenticated',
    amr:[{method:user.method}],exp:Math.floor(Date.now()/1000)+600};
  return 'fixture.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.sig';
}
async function run(actor, action, body={}, request_id=uuid(), held=false, friendsPin=pin) {
  const bearer = actor && token(actor);
  const handler = createSc004Handler({
    friendsPin,expectedAuthIssuer:'fixture',mutationsEnabled:()=>!held,
    getUser:async jwt=>({data:{user:actor && jwt===bearer ?
      {id:actor.id,is_anonymous:false,email_confirmed_at:'verified',...actor.providerData} : null}}),
    deleteAuthUser:async id=>{
      if(failDeletion) throw Error('offline');
      deleted.push(id);
      await db.query('delete from auth.users where id=$1',[id]);
    },
    command:async p=>{
      if(p.p_action==='link_claim' && ('pin' in p.p_body || typeof p.p_body.pin_verified!=='boolean'))
        throw new Error('unexpected claim payload');
      return (await db.query('select public.sq_sc004_command($1,$2,$3,$4,$5,$6) as r',
      [p.p_action,p.p_token_hash,p.p_body,p.p_issue_hash,p.p_admin_user,p.p_admin_session])).rows[0].r;
    }
  });
  const response=await handler(new Request('https://example.test/',{method:'POST',headers:{
    'content-type':'application/json',...(actor?{authorization:'Bearer '+bearer}:{})},
    body:JSON.stringify({action,body,request_id})}));
  return {status:response.status,...await response.json()};
}
before(async()=>{
  // Exercise the actual dispatcher through the end of registration. No gameplay fixtures needed.
  const base=sql('20261003161850_sc004_scoped_authority_additive');
  const prefix=base.slice(base.indexOf('CREATE OR REPLACE FUNCTION public.sq_sc004_command('),base.indexOf("  IF p_action = 'create_match' THEN"));
  const status=base.slice(base.indexOf('CREATE OR REPLACE FUNCTION public.sq_sc004_admin('),
    base.indexOf("  IF rid IS NULL",base.indexOf("  IF op='status' THEN")));
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA private; CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,is_anonymous boolean default false,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
    CREATE TABLE public.players(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,avatar_id smallint,initials text,first_name text,last_name text,nickname text,deleted_at timestamptz);
    CREATE TABLE private.sc004_admins(user_id uuid PRIMARY KEY,enabled boolean,revoked_at timestamptz);
    CREATE TABLE private.sc004_controllers(id uuid); CREATE TABLE private.sc004_slots(id uuid);
    CREATE TABLE private.sc004_public_requests(request_id uuid PRIMARY KEY,action text,body jsonb,receipt jsonb);
    CREATE TABLE private.sc004_write_control(singleton boolean,held boolean);
    INSERT INTO private.sc004_write_control VALUES(true,false);
    CREATE TABLE public.matches(id uuid); CREATE TABLE public.games(id uuid);
    CREATE TABLE private.sc004_admin_requests(id uuid);
    ${status} RAISE invalid_parameter_value; END $f$;
    ${prefix}
    IF p_action='admin_action' THEN RETURN public.sq_sc004_admin(p_body,p_admin_user,p_admin_session,p_issue_hash); END IF;
    RAISE invalid_parameter_value; END $f$;
    REVOKE ALL ON FUNCTION public.sq_sc004_command FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.sq_sc004_command TO service_role;`);
  await db.exec(sql('20261214201435_player_ownership'));
  await db.exec(sql('20261214201928_verified_registration'));
  await db.exec(sql('20261214205700_match_invitations'));
  await db.exec(base.slice(base.indexOf('CREATE OR REPLACE FUNCTION private.sc004_rename_json('),
    base.indexOf('CREATE OR REPLACE FUNCTION private.sc004_rename_player(')));
  await db.exec(`
    ALTER TABLE private.sc004_controllers ADD match_id uuid, ADD expires_at timestamptz, ADD revoked_at timestamptz, ADD roster jsonb;
    ALTER TABLE public.games ADD state jsonb, ADD match_id uuid, ADD finished boolean;
    ALTER TABLE public.matches ADD players jsonb;
    CREATE TABLE public.match_players(match_id uuid,player_index int,player_id uuid,player_name text);
    CREATE TABLE public.high_scores(player_id uuid,name text,score int);
    CREATE TABLE public.high_scores_sp(LIKE public.high_scores);
    CREATE TABLE public.game_events(player_id text,player_name text);
    CREATE TABLE public.game_events_archive(LIKE public.game_events);
    CREATE TABLE public.match_tiebreaks(winner_player_id uuid,winner_player_name text,loser_player_id uuid,loser_player_name text);
    CREATE TABLE public.game_commentary(game_id uuid,player_name text,line text);
    CREATE TABLE public.player_match_stats(player_name text,opponent_name jsonb);
    CREATE TABLE public.training_sessions(player_name text,player_key text);
    CREATE TABLE public.player_round_highs(saved_player_id uuid,display_name text);
    CREATE TABLE public.player_bucket_map(LIKE public.player_round_highs);
    CREATE TABLE public.player_aliases(saved_player_id uuid,alias text);`);
  await db.exec(sql('20261215014500_personal_hub'));
  for(const u of [a,b,admin,guest]){
    await db.query('insert into auth.users(id,email) values($1,$2)',[u.id,u.id+'@example.test']);
    await db.query('insert into auth.sessions values($1,$2,null)',[u.session,u.id]);
  }
  await db.query('insert into private.sc004_admins values($1,true,null)',[admin.id]);
  await db.query("insert into public.players(id,name) values($1,'Existing')",[target]);
});
after(()=>db.close());
test('only verified live sessions, enrolled password admins, no client authority',async()=>{
  assert.equal((await run(null,'link_status')).status,401);
  const google={...a,method:'oauth',providerData:{}};
  for(const method of ['otp','password','magiclink','email/signup']) {
    assert.equal((await run({...a,method},'link_status')).needsGoogle,true);
    assert.equal((await run({...a,method},'create_player',{name:'Unverified'})).status,403);
  }
  assert.equal((await run(google,'link_status')).needsGoogle,true);
  assert.equal((await run(google,'link_claim',{player_id:target})).status,403);
  assert.equal((await run(google,'create_player',{name:'No code'})).status,403);
  assert.equal((await run({...a,session:uuid()},'link_status')).status,403);
  assert.equal((await run(a,'link_claim',{user_id:b.id})).status,400);
  assert.equal((await run({...admin,method:'oauth'},'admin_action',{operation:'status'})).status,401);
  assert.equal((await run({...a,method:'password'},'admin_action',{operation:'status'})).status,403);
  assert.equal((await run(a,'link_claim',{player_id:target},uuid(),true)).status,503);
  assert.equal((await run(a,'link_status',{},uuid(),true)).ok,true);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    try { await assert.rejects(db.query('select * from private.sq_player_links'),{code:'42501'}); }
    finally { await db.exec('reset role'); }
  }
});
test('Google confirmation requires matching authoritative provider data',async()=>{
  const login=(email,hd,verified=true)=>({...a,method:'oauth',providerData:{
    email,app_metadata:{provider:'google'},identities:[{provider:'google',user_id:a.id,
      identity_data:{email,email_verified:verified,hd}}]}});
  for(const user of [login('a@gmail.com'),login('a@team.test','team.test')]){
    assert.ok(!(await run(user,'link_status')).needsGoogle);
    assert.equal((await run(user,'link_claim',{player_id:target,pin:'000000'})).linked,false);
  }
  const mismatch=login('a@gmail.com');
  mismatch.providerData.email='other@gmail.com';
  for(const user of [mismatch,login('a@other.test'),login('a@gmail.com',null,false)]){
    assert.equal((await run(user,'link_status')).needsGoogle,true);
    assert.equal((await run(user,'link_claim',{player_id:target})).status,403);
  }
});
test('verified Google still requires active admin enrolment on every request',async()=>{
  const google=actor=>({...actor,method:'oauth',providerData:{
    email:'admin@gmail.com',app_metadata:{provider:'email'},identities:[
      {provider:'email'},{provider:'google',user_id:actor.id,identity_data:{email:'admin@gmail.com',email_verified:true}}
    ]}});
  assert.equal((await run(google(a),'admin_action',{operation:'status'})).status,403);
  assert.equal((await run(google(admin),'admin_action',{operation:'status'})).status,200);
  assert.equal((await run({...google(admin),session:uuid()},'admin_action',{operation:'status'})).status,403);
  assert.equal((await run({...google(admin),method:'otp'},'admin_action',{operation:'status'})).status,401);
  await db.query('update private.sc004_admins set enabled=false where user_id=$1',[admin.id]);
  assert.equal((await run(google(admin),'admin_action',{operation:'status'})).status,403);
  await db.query('update private.sc004_admins set enabled=true where user_id=$1',[admin.id]);
});
test('shared PIN is server-only, rejects client authority, throttles each account separately and fails closed',async()=>{
  const body={player_id:target,pin};
  assert.equal((await run(a,'link_claim',body,uuid(),false,'')).status,503);
  assert.equal((await run(a,'link_claim',body,uuid(),false,'12345')).status,503);
  assert.equal((await run(a,'link_claim',{player_id:target,pin_verified:true})).status,400);
  assert.equal((await run(null,'link_claim',body)).status,401);
  assert.equal((await run(admin,'link_issue',{player_id:target})).status,400);
  assert.equal((await run(admin,'link_pin_list')).status,400);
  assert.deepEqual((await run(a,'link_choices')).items,[{id:target,name:'Existing'}]);
  const wrong=pin==='0000'?'0001':'0000';
  for(let i=1;i<=5;i++){
    const result=await run(b,'link_claim',{player_id:target,pin:wrong});
    if(i<5) assert.equal(result.linked,false);
    else assert.equal(result.status,429);
  }
  assert.equal((await run(b,'link_claim',body)).status,429);
  assert.equal((await run(b,'link_status')).profile,null);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    try { await assert.rejects(db.exec('select * from private.sq_link_attempts'),{code:'42501'}); }
    finally { await db.exec('reset role'); }
  }
});
test('friends can reuse one code but cannot take a linked player or unlink another account',async()=>{
  const claim=actor=>run(actor,'link_claim',{player_id:target,pin});
  const unlink=(actor,link_id)=>run(actor,'link_remove',{link_id});
  assert.equal((await claim(a)).linked,true);
  await db.exec("update private.sq_link_attempts set expires_at=now()-interval '1 minute'");
  assert.equal((await claim(b)).status,409);
  const returning=await run(a,'link_status');
  assert.equal(returning.profile.id,target);
  assert.equal(returning.legacy,true);
  assert.deepEqual((await run(b,'link_choices')).items,[]);
  assert.equal((await unlink(b,returning.linkId)).status,409);
  assert.equal((await unlink(a,returning.linkId)).ok,true);
  assert.equal((await run(a,'link_status')).profile,null);
  assert.equal((await claim(b)).linked,true);
  assert.equal((await unlink(b,(await run(b,'link_status')).linkId)).ok,true);
  assert.equal((await claim(a)).linked,true);
  assert.equal((await unlink(a,returning.linkId)).status,409);
  assert.equal((await run(a,'link_status')).profile.id,target);
  assert.equal((await db.query('select count(*) n from private.sq_link_attempts')).rows[0].n,0);
});
test('registration requires verification, is atomic and cannot replay another user’s receipt',async()=>{
  const request=uuid(), profile={name:'New Player',initials:'NP',avatar_id:5};
  const create=(actor,body=profile,rid=request)=>run(actor,'create_player',body,rid);
  assert.equal((await create(null)).status,401);
  assert.equal((await create(a)).status,409);
  await db.query('update auth.users set email_confirmed_at=null where id=$1',[b.id]);
  assert.equal((await create(b)).status,403);
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[b.id]);
  const saved=await create(b);
  assert.ok(saved.id);
  assert.equal((await run(b,'link_status')).profile.id,saved.id);
  assert.deepEqual(await create(b),saved);
  assert.equal((await create(guest)).status,409);
  assert.equal((await create(b,{name:'Extra'},uuid())).status,409);
  assert.equal((await create(guest,{name:'existing'},uuid())).status,409);
  assert.equal((await run(guest,'link_status')).profile,null);
  assert.equal((await db.query('select count(*) n from public.players')).rows[0].n,2);
});
test('QR respects existing selections, repeat scans, host close, ownership and expiry',async()=>{
  for(const op of ['qr_open','qr_read','qr_close']){
    assert.equal((await run(null,op,{proof:uuid(),selected:1})).status,401);
  }
  const open=async selected=>{
    const proof=uuid();
    const {invite}=await run(a,'qr_open',{proof,selected});
    return {invite,proof};
  };
  assert.equal((await run(a,'qr_open',{proof:uuid(),selected:5})).status,400);
  assert.equal((await run(a,'qr_open',{proof:uuid(),selected:1},uuid(),true)).status,503);
  for(const selected of [0,1,2,3,4]){
    const host=await open(selected), phone={invite:host.invite,proof:uuid()};
    assert.equal((await run(null,'qr_claim',phone)).seat,selected+1);
    assert.equal((await run(null,'qr_claim',phone)).seat,selected+1);
    const scans=await Promise.all(Array.from({length:6},()=>run(null,'qr_claim',{...phone,proof:uuid()})));
    assert.equal(scans.filter(x=>x.status==='reserved').length,4-selected);
    assert.equal(scans.filter(x=>x.status==='full').length,2+selected);
    assert.equal((await run(a,'qr_read',phone)).status,403);
    assert.equal((await run(a,'qr_close',phone)).status,403);
    assert.equal((await run(a,'qr_close',host)).places.length,5-selected);
    assert.equal((await run(null,'qr_claim',{...phone,proof:uuid()})).status,'closed');
    assert.equal((await run(null,'qr_finish',phone)).status,401);
    assert.equal((await run(guest,'qr_finish',phone)).status,403);
    assert.equal((await run(a,'qr_finish',{...phone,proof:uuid()})).status,403);
    assert.equal((await run(a,'qr_finish',phone)).status,'registered');
    assert.equal((await run(b,'qr_finish',phone)).status,409);
    const {places}=await run(a,'qr_read',host);
    assert.equal(places[0].profile.id,target);
    assert.ok(!JSON.stringify(places).includes('email'));
    await db.query("update private.sq_match_invites set expires_at=now() where id=$1",[host.invite]);
    assert.equal((await run(null,'qr_claim',phone)).status,'expired');
  }
  for(const role of ['anon','authenticated']) {
    await db.exec('set role '+role);
    try { await assert.rejects(db.exec('select * from private.sq_match_invites'),{code:'42501'}); }
    finally { await db.exec('reset role'); }
  }
});
test('own edits, pause, history choices, retry and separate administration',async()=>{
  for (const history of ['anon','keep']) {
    const u=person();
    const name='Fixture '+history;
    await db.query('insert into auth.users(id) values($1)',[u.id]);
    await db.query('insert into auth.sessions values($1,$2,null)',[u.session,u.id]);
    if(history==='keep') await db.query('insert into private.sc004_admins values($1,true,null)',[u.id]);
    const p=await run(u,'create_player',{name});
    assert.equal(p.ok,true,JSON.stringify(p));
    const link_id=(await run(u,'link_status')).linkId;
    const change={link_id,first_name:'New'+history,last_name:'Score',nickname:'Ace',avatar_id:32};
    await db.query('insert into public.games(state) values($1)',[{players:[{id:p.id,name,nickname:'Old'},'Rival',name],totals:[17,44,55]}]);
    await db.query('insert into public.high_scores values($1,$2,17)',[p.id,name]);
    assert.equal((await run(u,'hub_edit',{...change,link_id:uuid()})).status,403);
    assert.equal((await run(u,'hub_edit',{...change,avatar_id:33})).status,400);
    assert.equal((await run(u,'hub_edit',change)).ok,true);
    const label=change.first_name+' S';
    assert.equal((await run(u,'link_status')).profile.name,label);
    assert.equal((await run(u,'hub_pause',{link_id,paused:true})).ok,true);
    assert.equal((await run(u,'link_status')).profile,null);
    assert.equal((await run(u,'hub_edit',change)).ok,false);
    assert.equal((await run(u,'hub_pause',{link_id,paused:false})).ok,true);
    assert.equal((await run(u,'hub_delete',{link_id,confirm:'DELETE'})).ok,false);
    const del={link_id,confirm:'DELETE',history};
    failDeletion=history==='anon';
    if(failDeletion){
      assert.equal((await run(u,'hub_delete',del)).code,'deletion_pending');
      assert.equal((await run(u,'link_status')).deletionPending,true);
      assert.equal((await run(u,'create_player',{name:'Again'})).ok,false);
      failDeletion=false;
    }
    assert.equal((await run(u,'hub_delete',del)).ok,true);
    assert.equal(deleted.includes(u.id),history==='anon');
    const {state}=(await db.query("select state from public.games where state#>>'{players,0,id}'=$1",[p.id])).rows[0];
    assert.deepEqual(state.totals,[17,44,55]);
    assert.equal(state.players[1],'Rival');
    const display=state.players[0].name;
    assert.equal(state.players[2],display);
    if(history==='keep') assert.equal(display,label);
    else {assert.match(display,/^Former player /);assert.equal(state.players[0].nickname,undefined);}
    assert.deepEqual((await db.query('select name,score from public.high_scores where player_id=$1',[p.id])).rows,[{name:display,score:17}]);
  }
});

test('recovery removes hooks without losing profiles or links',async()=>{
  await db.exec(readFileSync('supabase/rollbacks/player_accounts.sql','utf8'));
  assert.equal((await db.query('select count(*) n from private.sq_player_links')).rows[0].n,2);
  assert.equal((await run(a,'link_status')).status,400);
});
