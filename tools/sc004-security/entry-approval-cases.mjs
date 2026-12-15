// Run only in the disposable PostgreSQL fixture after both entry migrations.
// Requires synthetic auth.users, auth.sessions, enrolled admins and no real players.
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
export async function checkEntry(db){
  const info=(await db.query('select current_database() as db, (select count(*)::int from auth.users) as users')).rows[0];
  assert.match(info.db,/^fixture_[0-9]+$/);
  assert.equal(info.users,0);
  const actor=async(admin=false)=>{
    const u=uuid(), sid=uuid();
    await db.exec(`insert into auth.users(id,email) values ('${u}','test@example.test');insert into auth.sessions values ('${sid}','${u}',null);`);
    if(admin)await db.exec(`insert into private.sc004_admins values ('${u}',true,null);`);
    return [u,sid];
  };
  const call=async ([u,sid],action,body={},token=null,issue=null)=>(await db.query('select public.sq_sc004_command($1,$2,$3,$4,$5,$6) result',[action,token,{request_id:uuid(),...body},issue,u,sid])).rows[0].result;
  const host=await actor(),admin=await actor(true), id=uuid();
  const person={id,name:'Sam'};
  await db.exec(`insert into players(id,name) values ('${id}','Sam');insert into private.sq_player_links(user_id,player_id) values ('${host[0]}','${id}');`);
  const role=async(kind,[sub,session_id]=[])=>{
    await db.query('reset role');
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id,role:kind,amr:[{method:'oauth'}]})]);
    await db.query('set role '+kind);
    if(sub===host[0]||kind==='service_role')await db.query("select public.sq_require_player()");
    else await assert.rejects(db.query('select public.sq_require_player()'),{code:'42501'});
    if(kind!=='service_role')assert.equal((await db.query('select count(*)::int n from players')).rows[0].n,sub===host[0]?1:0);
    await db.query('reset role');
  };
  await role('anon');await role('authenticated',host);await role('authenticated',admin);await role('service_role');
  console.log('PASS read roles, live session requirement, approved roster only');
  const match={mode:'official',match_format:'series'}, hash=()=>randomBytes(32).toString('hex');
  const inviteHost=uuid();
  await assert.rejects(call([],'create_match',match,null,hash()),{code:'42501'});
  await assert.rejects(call(host,'admin_action',{operation:'applications'}),{code:'42501'});
  for(const answer of ['approved','refused']){
    const applicant=await actor(),name='Applicant '+answer,proof=uuid();
    const {invite}=await call(host,'qr_open',{proof:inviteHost,selected:1});
    await call([],'qr_claim',{proof,invite});
    const request=await call(applicant,'create_player',{name,invite,proof,avatar_id:1});
    assert(request.pending);
    assert((await call(applicant,'link_status')).pending);
    await assert.rejects(call(applicant,'create_match',match,null,hash()),{code:'42501'});
    await call(applicant,'qr_finish',{invite,proof});
    const [{profile}]=(await call(host,'qr_read',{invite,proof:inviteHost})).places;
    assert.equal(profile.id,request.id);
    const roster=[person,{id:request.id,name}];const token=hash();
    const m=await call(host,'create_match',{...match,roster},null,token);
    const match_id=m.match_id;
    const {game_id}=await call(host,'reserve_game',{match_id,game_number:1},token);
    const board=roster.map(()=>Array(14).fill({darts:[{kind:'S',points:1},null,null],roundTotal:1}));
    const payload={match_id,game_id,state:{mode:'official',players:m.roster,board},totals:[14,14],stats:{}};
    const rec=await call(host,'complete_game',payload,token);
    assert(rec.provisional);
    const event={match_id,game_id,event:{player_id:request.id,round_index:0,dart_index:0}};
    await assert.rejects(call(host,'append_event',event,token),{code:'42501'});
    assert.deepEqual((await db.query('select wins from matches where id=$1',[match_id])).rows[0].wins,[0,0]);
    assert.equal((await db.query('select count(*)::int n from games where id=$1',[game_id])).rows[0].n,0);
    const decision={operation:'review_application',application:request.id,decision:answer};
    await call(admin,'admin_action',decision);await call(admin,'admin_action',decision);
    const g=(await db.query('select mode,state from games where id=$1',[game_id])).rows[0];
    assert.deepEqual((await db.query('select wins from matches where id=$1',[match_id])).rows[0].wins,[1,1]);
    if(answer==='refused')await assert.rejects(call(host,'append_event',event,token),{code:'42501'});
    assert.equal(g.mode,answer==='approved'?'official':'practice');
    assert.equal(g.state.players[1].id,answer==='approved'?request.id:null);
    if(answer==='refused'){
      assert((await call(applicant,'link_status')).refused);
      await assert.rejects(call(applicant,'link_claim',{player_id:id,pin_verified:true}),{code:'42501'});
      assert((await call(applicant,'create_player',{name})).pending);
    }
    console.log('PASS',answer);
  }
  const invited=[];
  const {invite}=await call(host,'qr_open',{proof:inviteHost,selected:3});
  for(const name of ['Pending A','Pending B']){
    const member=await actor(),proof=uuid();
    await call([],'qr_claim',{invite,proof});
    const r=await call(member,'create_player',{name,invite,proof});
    await call(member,'qr_finish',{invite,proof});
    invited.push({id:r.id,name});
  }
  assert.equal((await call([],'qr_claim',{invite,proof:uuid()})).status,'full');
  const lineup=[person,...invited],key=hash();
  const game=await call(host,'create_match',{...match,roster:lineup},null,key);
  const match_id=game.match_id;
  const {game_id}=await call(host,'reserve_game',{match_id,game_number:1},key);
  const board=lineup.map(()=>Array(14).fill({darts:[{kind:'S',points:1},null,null],roundTotal:1}));
  const data={match_id,game_id,state:{mode:'official',players:game.roster,board},totals:[14,14,14],stats:{}};
  await call(admin,'admin_action',{operation:'review_application',application:invited[0].id,decision:'refused'});
  const result=await call(host,'complete_game',data,key);
  assert(result.provisional);
  await call(admin,'admin_action',{operation:'review_application',application:invited[1].id,decision:'approved'});
  const released=(await db.query('select mode,state from games where id=$1',[game_id])).rows[0];
  assert.equal(released.mode,'official');
  assert.equal(released.state.players[1].id,null);
  assert.equal(released.state.players[2].id,invited[1].id);
  await call(host,'complete_game',data,key);
  assert.equal((await db.query('select count(*)::int n from high_scores_sp where game_id=$1',[game_id])).rows[0].n,2);
  console.log('PASS two pending decisions, mid-game refusal, QR cap, idempotent release, two saved players still official');
}
