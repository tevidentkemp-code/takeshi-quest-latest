/** node --test tools/ui-smoke/secondary-scorer-db.test.mjs
 * Isolated PostgreSQL execution. PGlite serializes clients, so the concurrent
 * callers below exercise both arrival orders, not multi-backend lock timing.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const script = async path => db.exec(await readFile(new URL(path, import.meta.url), 'utf8'));
const migration = '../../supabase/migrations/20261212210000_secondary_scorer.sql';
const secret = () => randomBytes(32).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
const query = async (text, args = []) => (await db.query(text, args)).rows[0];
const check = (result, code) => assert.deepEqual(result, {ok:false, code});
before(async () => {
  await script('./secondary-scorer-fixture.sql');
  await script(migration);
});
after(() => db.close());

async function fixture(mode='official', single=false) {
  const match=randomUUID(), game=randomUUID(), controller='sqmc1_'+randomBytes(32).toString('base64url');
  const owner=secret(), guest=secret(), invite=secret();
  const state={game, rev:randomUUID(), player:0, round:0, dart:0, name:'Test', target:'10', type:'number',
    previous:null, undo:false, skip:true};
  let seq=0;
  await query('insert into public.matches(id,target_wins) values ($1,2)',[match]);
  await query('insert into private.sc004_controllers(match_id,token_hash,mode,single_game,roster) values ($1,$2,$3,$4,$5)',
    [match,hash(controller),mode,single,JSON.stringify([{name:'Test'},{name:'Peer'}])]);
  await query('insert into private.sc004_slots(game_id,match_id,game_number) values($1,$2,1)',[game,match]);
  const call=async (action,token,body={},role='anon')=>db.transaction(async tx=>{
    await tx.exec(role==='authenticated'?'set local role authenticated':'set local role anon');
    return (await tx.query('select public.sq_secondary_scorer($1,$2,$3,$4::jsonb) as result',
      [action,match,token,JSON.stringify(body)])).rows[0].result;
  });
  const issue=fields=>call('invite',controller,{owner,invite,state,...fields});
  const join=(token=guest)=>call('join',invite,{guest:token});
  const poll=body=>call('guest',guest,body);
  const host=(view=state,ack=null)=>call('owner',owner,{seq:++seq,state:view,ack});
  const command=(tick,fields={})=>({id:randomUUID(),tick,code:'S',count:1,game,rev:state.rev,player:0,round:0,dart:0,...fields});
  const pair=async ()=>{
    const issued=await issue();
    assert.equal(issued.ok,true,JSON.stringify(issued));
    assert.equal(issued.connected,false);
    const result=await join();
    assert.equal(result.ok,true,JSON.stringify(result));
    assert.deepEqual(result.state,state);
    return result;
  };
  return {match,game,controller,owner,guest,invite,state,call,issue,join,poll,host,command,pair};
}

test('the only public interface is the scoped RPC; no raw session credentials at rest or in responses', async ()=>{
  const f=await fixture();
  const joined=await f.pair();
  assert.deepEqual(await query(`select
    (select prosecdef from pg_proc where oid='public.sq_secondary_scorer(text,uuid,text,jsonb)'::regprocedure) as exposed_definer,
    has_schema_privilege('anon','private','usage') as private_anon,
    has_schema_privilege('authenticated','private','usage') as private_auth,
    has_table_privilege('anon','private.sq_secondary_sessions','select') as session,
    has_table_privilege('authenticated','private.sq_secondary_receipts','insert') as receipt,
    has_function_privilege('anon','private.sq_secondary_valid_view(jsonb,uuid,integer)','execute') as helper,
    (select bool_and(relrowsecurity) from pg_class where relname in ('sq_secondary_sessions','sq_secondary_receipts')) as rls`),
    {exposed_definer:false,private_anon:false,private_auth:false,session:false, receipt:false, helper:false, rls:true});
  const row=await query('select * from private.sq_secondary_sessions where match_id=$1',[f.match]);
  const owner=await f.host();
  const guest=await f.call('guest',f.guest,{},'authenticated');
  assert.equal(guest.ok,true);
  for(const token of [f.invite,f.guest,f.owner,f.controller]) {
    assert.equal(JSON.stringify(row).includes(token),false);
    assert.equal(JSON.stringify([joined,owner,guest]).includes(token),false);
    assert.equal(JSON.stringify([joined,owner,guest]).includes(hash(token)),false);
  }
});

test('scope, secret separation, allowlists, invitation consumption, lost reply, revoke and expiry', async ()=>{
  const f=await fixture(), other=await fixture();
  check(await f.call('invite',other.controller,{owner:f.owner,invite:f.invite,state:f.state}),'denied');
  check(await f.issue({state:{...f.state,game:other.game}}),'invalid');
  check(await f.issue({state:{...f.state,history:[]}}),'invalid');
  check(await f.issue({state:{...f.state,player:3}}),'invalid');
  check(await f.issue({state:{...f.state,rev:null}}),'invalid');
  assert.equal((await f.issue()).ok,true);
  check(await f.call('join',secret(),{guest:f.guest}),'denied');
  const joins=await Promise.all([f.join(),f.join(secret())]);
  assert.equal(joins[0].ok,true);
  check(joins[1],'denied');
  assert.equal((await f.join()).ok,true);
  check(await f.call('guest',f.invite),'denied');
  check(await f.call('owner',f.guest),'denied');
  check(await f.call('revoke',f.guest),'denied');
  check(await other.call('guest',f.guest),'denied');
  check(await f.poll({state:f.state}),'invalid');
  check(await f.call('change_mode',f.guest),'invalid');
  assert.equal((await f.call('revoke',f.owner)).ok,true);
  check(await f.poll(),'denied');
  check(await f.join(),'denied');
  assert.equal((await other.issue()).ok,true);
  await query("update private.sq_secondary_sessions set expires_at=now()-interval '1 second' where match_id=$1",[other.match]);
  check(await other.join(),'denied');
  check(await other.host(),'denied');
});

test('one in-flight command, exact replay, collision, matching owner ACK, old ID after a second ACK',async ()=>{
  const f=await fixture();
  const {tick}=await f.pair();
  const command=f.command(tick);
  const [first,second]=await Promise.all([f.poll({command}),f.poll({command:f.command(tick)})]);
  assert.equal(first.ok,true);
  assert.equal(first.command,null);
  check(second,'busy');
  assert.equal((await f.poll({command})).ok,true);
  check(await f.poll({command:{...command,code:'T'}}),'stale');
  assert.deepEqual((await f.host()).command,command);
  const next={...f.state,rev:randomUUID(),dart:1,previous:'S',undo:true};
  const ack={id:command.id,ok:true,code:'accepted'};
  check(await f.host(next,{...ack,id:randomUUID()}),'stale');
  check(await f.host(f.state,ack),'stale');
  assert.equal((await f.host(next,ack)).command,null);
  assert.equal((await f.host(next,ack)).ok,true);
  const confirmed=await f.poll();
  assert.deepEqual(confirmed.state,next);
  assert.deepEqual(confirmed.ack,{...ack,rev:next.rev});
  const secondCmd=f.command(confirmed.tick,{rev:next.rev,dart:1,code:'Undo'});
  assert.equal((await f.poll({command:secondCmd})).ok,true);
  assert.deepEqual((await f.host(next)).command,secondCmd);
  const corrected={...f.state,rev:randomUUID()};
  const secondAck={...ack,id:secondCmd.id};
  assert.equal((await f.host(corrected,secondAck)).ok,true);
  assert.deepEqual((await f.poll({command})).ack,confirmed.ack);
  assert.equal((await f.host(corrected)).command,null);
  assert.equal((await f.poll()).ack.id,secondCmd.id);
  check(await f.poll({command:{...command,rev:corrected.rev}}),'stale');
});

test('position/revision, unsupported actions, owner ordering and local-vs-remote arbitration',async ()=>{
  const f=await fixture();
  let {tick}=await f.pair();
  for(const fields of [{player:1},{round:1},{dart:1},{game:randomUUID()},{rev:randomUUID()},{tick:tick-1501},{tick:tick+5000}]) {
    check(await f.poll({command:f.command(tick,fields)}),'stale');
  }
  check(await f.poll({command:f.command(tick,{code:'Undo'})}),'invalid');
  check(await f.poll({command:f.command(tick,{admin:true})}),'invalid');
  const command=f.command(tick);
  assert.equal((await f.poll({command})).ok,true);
  const local={...f.state,player:1,rev:randomUUID(),name:'Peer'};
  const reply=await f.host(local);
  assert.equal(reply.command,null);
  assert.deepEqual(reply.ack,{id:command.id,ok:false,code:'stale',rev:local.rev});
  check(await f.call('owner',f.owner,{seq:1,state:f.state}),'stale');
  check(await f.host({...local,dart:2}),'stale');
  assert.deepEqual((await f.poll()).state,local);
  const g=await fixture();
  ({tick}=await g.pair());
  assert.equal((await g.host({...local,game:g.game})).ok,true);
  check(await g.poll({command:g.command(tick)}),'stale');
});

test('canonical controls and quick entry stay within the visible target, permissions and dart count',async ()=>{
  const sets=[
    ['number',0,['S','D','T','T3','D2','Miss','Miss3','BounceOut','Skip'],['Miss2','Inner','1','Undo','BounceOut2','D4','save']],
    ['number',1,['D2','T','Miss2','Undo'],['Skip','D3','S0','Miss3','Undo2','skip','']],
    ['doubles',2,['1','20','Miss','BounceOut'],['D','Inner','0','21','T','01','Skip']],
    ['triples',0,['15','3','Miss3'],['T','Inner','0','21','D','Skip','3x']],
    ['bull',0,['Outer','Inner','Miss3','BounceOut'],['T','19','Inner2','Outer3','Skip','Miss2','Miss0']]
  ];
  for (const [type,dart,accept,reject] of sets) {
    const f=await fixture();
    Object.assign(f.state,{type,dart,skip:type==='number'&&dart===0,undo:dart!==0});
    await f.pair();
    // This tests the actual validator used by the RPC without consuming the
    // public command budget when exercising every physical sector.
    const valid=async label=>{
      const [code,n]=label.match(/^([A-Za-z]+)([0-9])$/)?.slice(1) || [label,1];
      const command={code,count:Number(n)};
      return (await query('select private.sq_secondary_valid_action($1,$2) as valid',[command,f.state])).valid;
    };
    for (const label of accept) assert.equal(await valid(label),true,type+' '+label);
    for (const label of reject) assert.equal(await valid(label),false,type+' '+label);
    if (type==='doubles'||type==='triples') {
      for(let i=1;i<=20;i++) assert.equal(await valid(String(i)),true);
      assert.equal((await query('select private.sq_secondary_valid_action($1,$2) as valid',
        [{code:'20',count:2},f.state])).valid,false);
    }
  }
});

test('refresh/paused owner flush, stale clock, disconnect, expiry and emergency hold',async ()=>{
  const f=await fixture();
  const {tick}=await f.pair();
  const cmd=f.command(tick);
  assert.equal((await f.poll({command:cmd})).ok,true);
  assert.equal((await f.host(null)).command,null);
  const paused=await f.poll();
  assert.equal(paused.state,null);
  assert.equal(paused.ack.ok,false);
  check(await f.poll({command:f.command(paused.tick)}),'paused');
  const next={...f.state,rev:randomUUID()};
  assert.equal((await f.host(next)).ok,true);
  await query("update private.sq_secondary_sessions set guest_seen=now()-interval '5 seconds' where match_id=$1",[f.match]);
  assert.equal((await f.host(next)).connected,false);
  check(await f.poll({command:f.command(tick,{rev:next.rev})}),'paused');
  const synced=await f.poll();
  assert.deepEqual(synced.state,next);
  await query("update private.sq_secondary_sessions set owner_seen=now()-interval '4 seconds' where match_id=$1",[f.match]);
  const lost=await f.poll();
  assert.equal(lost.connected,false);
  assert.equal(lost.state,null);
  check(await f.poll({command:f.command(lost.tick,{rev:next.rev})}),'paused');
  const recovery=await f.host(next);
  const recent=f.command(recovery.tick,{rev:next.rev});
  assert.equal((await f.poll({command:recent})).ok,true);
  await query("update private.sq_secondary_sessions set pending=jsonb_set(pending,'{tick}',to_jsonb($2::bigint)) where match_id=$1",
    [f.match,recovery.tick-2000]);
  const rejected=await f.host(next);
  assert.equal(rejected.command,null);
  assert.equal(rejected.ack.id,recent.id);
  assert.equal(rejected.ack.ok,false);
  await query('update private.sc004_write_control set held=true,held_at=now()');
  check(await f.poll(),'paused');
  check(await f.host(next),'paused');
  await query('update private.sc004_write_control set held=false,held_at=null');
  assert.equal((await f.poll()).ok,true);
  await query("update private.sq_secondary_sessions set expires_at=now()-interval '1 second' where match_id=$1",[f.match]);
  check(await f.poll(),'denied');
  check(await f.host(next),'denied');
});

test('one active guest: replacement, superseded invites and invalid retries cannot consume guest budget',async ()=>{
  const f=await fixture();
  await f.pair();
  for(let i=0;i<24;i++) check(await f.join(secret()),'denied');
  assert.equal((await f.poll()).ok,true);
  await query("update private.sq_secondary_sessions set issued_at=now()-interval '3 minutes' where match_id=$1",[f.match]);
  check(await f.join(),'denied');
  assert.equal((await f.poll()).ok,true);
  const invite=secret(), owner=secret(), guest=secret();
  assert.equal((await f.issue({invite,owner})).ok,true);
  check(await f.poll(),'denied');
  check(await f.host(),'denied');
  check(await f.join(),'denied');
  check(await f.call('revoke',f.owner),'denied');
  assert.equal((await f.call('join',invite,{guest})).ok,true);
  assert.equal((await f.call('revoke',f.controller)).ok,true);
  check(await f.call('guest',guest),'denied');
});

test('rate limits are independent and recover after the fixed window',async ()=>{
  const f=await fixture();
  const {tick}=await f.pair();
  for(let i=0;i<10;i++) check(await f.poll({command:f.command(tick,{code:'edit'})}),'invalid');
  check(await f.poll({command:f.command(tick)}),'rate');
  assert.equal((await f.host()).ok,true);
  await query('update private.sq_secondary_sessions set guest_calls=20,window_start=clock_timestamp() where match_id=$1',[f.match]);
  check(await f.poll(),'rate');
  assert.equal((await f.host()).ok,true);
  await query("update private.sq_secondary_sessions set window_start=now()-interval '1 second' where match_id=$1",[f.match]);
  assert.equal((await f.poll()).ok,true);
  assert.equal((await f.poll({command:f.command(tick)})).ok,true);
});

test('SC-004 expiry, revocation, controller rotation and cleanup all fail closed',async ()=>{
  for(const change of ["expires_at=now()-interval '1 minute'","revoked_at=now()","token_hash=repeat('f',64)"]){
    const f=await fixture();
    await f.pair();
    await query('update private.sc004_controllers set '+change+' where match_id=$1',[f.match]);
    check(await f.host(),'denied');
    check(await f.poll(),'denied');
  }
  const f=await fixture();
  await f.pair();
  await query("update private.sc004_slots set status='cleaned' where match_id=$1",[f.match]);
  check(await f.poll(),'denied');
  check(await f.host(),'denied');
});

test('a series retains the same pairing across games but only the latest pending slot can score',async ()=>{
  const f=await fixture();
  await f.pair();
  await query("update private.sc004_slots set status='completed' where game_id=$1",[f.game]);
  assert.equal((await f.poll()).state,null);
  assert.equal((await f.host(null)).paired,true);
  const newGame=randomUUID(), next={...f.state,game:newGame,rev:randomUUID()};
  await query('insert into private.sc004_slots(game_id,match_id,game_number) values($1,$2,2)',[newGame,f.match]);
  check(await f.host(f.state),'invalid');
  const {tick}=await f.host(next);
  assert.deepEqual((await f.poll()).state,next);
  check(await f.poll({command:f.command(tick)}),'stale');
  const second=f.command(tick,{game:newGame,rev:next.rev});
  assert.equal((await f.poll({command:second})).ok,true);
  assert.deepEqual((await f.host(next)).command,second);
  await query("update public.matches set wins='[2,0]' where id=$1",[f.match]);
  check(await f.poll(),'denied');
  check(await f.host(next),'denied');
  assert.equal(await query('select 1 from private.sq_secondary_receipts where match_id=$1',[f.match]),undefined);
});

test('all SC-004 match modes use the same mailbox with no mutation of parent data',async ()=>{
  for(const mode of ['official','practice','turbo','vs_shadow']){
    const f=await fixture(mode,true);
    const read=()=>query(`select to_jsonb(m) as match,to_jsonb(c) as controller,to_jsonb(q) as slot
      from public.matches m join private.sc004_controllers c on m.id=c.match_id
      join private.sc004_slots q on q.match_id=m.id where m.id=$1`,[f.match]);
    const before=await read();
    const {tick}=await f.pair();
    const command=f.command(tick,{code:'Miss',count:3});
    assert.equal((await f.poll({command})).ok,true);
    assert.deepEqual((await f.host()).command,command);
    assert.deepEqual(await read(),before);
    await query("update private.sc004_slots set status='completed' where game_id=$1",[f.game]);
    check(await f.poll(),'denied');
    check(await f.host(),'denied');
  }
});

test('rollback and reinstall preserve SC-004 and match rows',async ()=>{
  const f=await fixture();
  await f.pair();
  const counts=()=>query(`select (select count(*) from public.matches) as matches,
    (select count(*) from private.sc004_controllers) as controllers,
    (select count(*) from private.sc004_slots) as slots`);
  const before=await counts();
  await script('../../supabase/rollbacks/secondary_scorer.sql');
  assert.deepEqual(await counts(),before);
  assert.deepEqual(await query(`select to_regclass('private.sq_secondary_sessions') as relay,
    to_regprocedure('public.sq_secondary_scorer(text,uuid,text,jsonb)') as rpc`),{relay:null,rpc:null});
  await script(migration);
  check(await f.poll(),'denied');
  assert.equal((await f.pair()).connected,true);
});
