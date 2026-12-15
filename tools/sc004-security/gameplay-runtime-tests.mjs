import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto,randomUUID} from 'node:crypto';
const root=process.cwd();
const code=await Promise.all(['src/services/sc004-client.js','src/services/sc004-gameplay.js','src/game/engine.js'].map(p=>fs.readFile(root+'/'+p,'utf8')));
const memory=new Map(), calls=[], matches=new Map(), accepted=new Map();
let drop=false,serial=10,lostAction='';
const uuid=()=>`00000000-0000-4000-8000-${String(++serial).padStart(12,'0')}`;
const pA={id:'00000000-0000-4000-8000-000000000201',name:'A'},pB={id:'00000000-0000-4000-8000-000000000202',name:'B'};
const elements=new Map();
const document={readyState:'loading',body:{appendChild(e){elements.set(e.id,e);}},getElementById:id=>elements.get(id)||null,createElement:()=>({style:{},remove(){elements.delete(this.id);},setAttribute(){},appendChild(){},textContent:''}),addEventListener(){}};
const sandbox={document,console,URL,AbortController,Response,atob,setTimeout,clearTimeout,crypto:{...webcrypto,randomUUID},localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},SQ_SECURITY_CONFIG:{supabaseUrl:'https://fixture.invalid',publicKey:'sb_publishable_fixture'},save(){},toast(){},__sqRealPlayersOnly:players=>players.filter(p=>!p.isShadow),__sqRealOnlyTotals:(totals,players)=>totals.filter((_,i)=>!players[i].isShadow),__sqRealOnlyBoard:(board,players)=>structuredClone(board.filter((_,i)=>!players[i].isShadow)),__sqIsShadowPlayer:p=>!!p.isShadow,__sqIsVsShadowRuntime:()=>sandbox.state.match.practiceType==='vsShadow',__sqComputeGameMode:()=>sandbox.state.expectedMode,totalScoreForPlayer:i=>sandbox.state.score[i].reduce((sum,r)=>sum+r.roundTotal,0),addEventListener(){}};
sandbox.window=sandbox;
sandbox.SQ_PLAYER={token:async()=>'fixture-session'};
sandbox.fetch=async(url,options)=>{
 const {action,body}=JSON.parse(options.body);calls.push({action,body,headers:options.headers});let result;
 if(action==='create_match'){const mid=uuid();result={ok:true,match_id:mid,roster:body.roster.map(p=>({id:p.id||null,name:p.name})),mode:body.mode,expires_at:'2099-01-01T00:00:00Z',capability:'sqmc1_'+ 'A'.repeat(43)};matches.set(mid,result);}
 else if(action==='renew')result={ok:true,match_id:body.match_id,expires_at:'2099-01-02T00:00:00Z'};
 else if(action==='update_roster'){result={ok:true,match_id:body.match_id,roster:body.roster.map(p=>({id:p.id||null,name:p.name})),mode:matches.get(body.match_id).mode};matches.get(body.match_id).roster=result.roster;}
 else if(action==='reset_game')result={ok:true,match_id:body.match_id,game_id:body.game_id,status:'pending'};
 else if(action==='reserve_game'){const m=matches.get(body.match_id);m.slots??=new Map();if(!m.slots.has(body.game_number))m.slots.set(body.game_number,uuid());result={ok:true,match_id:body.match_id,game_id:m.slots.get(body.game_number),game_number:body.game_number,status:'pending'};}
 else if(action==='complete_game'){result=accepted.get(body.game_id)||{ok:true,id:body.game_id,game_id:body.game_id,match_id:body.match_id,created_at:'2026-10-03T18:00:00Z'};accepted.set(body.game_id,result);if(drop){drop=false;throw new Error('deliberately dropped committed response');}}
 else result={ok:true};
 if(action===lostAction){lostAction='';throw new Error('lost response');}
 return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
};
vm.createContext(sandbox);vm.runInContext(code[0],sandbox);vm.runInContext(code[1],sandbox);
const start=code[2].indexOf('function __sqBuildCompletedGamePayload(){'),end=code[2].indexOf('async function recordFullGameToSupabase',start);vm.runInContext(code[2].slice(start,end),sandbox);
const board=()=>Array.from({length:14},()=>({darts:[null,null,null],roundTotal:0,pins:{preserve:'current metadata'}}));
function state(mode,players=[pA,pB],match={}){sandbox.state={players:structuredClone(players),expectedMode:mode,score:players.map(board),history:[],match:{mode:'match',targetWins:3,history:[],wins:[0,0],...match}};return sandbox.state;}
const tests=[];async function check(name,fn){try{await fn();tests.push({name,status:'PASS'});}catch(error){tests.push({name,status:'FAIL',error:error.message});}}
await check('server initiation and reservation precede current-game authority',async()=>{const st=state('official');assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),false);await sandbox.SQ_GAMEPLAY.prepareNewGame();assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),true);assert.equal(st.match.id,st.__sqGameControl.match_id);assert.equal(calls[0].action,'create_match');assert.equal(calls[1].action,'reserve_game');assert.equal(calls[0].body.match_format,'series');assert.equal('capability'in st.match,false);});
await check('canonical completion preserves full board metadata and decider winner',async()=>{const st=sandbox.state;st.score[0][0]={darts:[{kind:'S',points:10},null,null],roundTotal:10,pins:{preserve:'current metadata'}};st.score[1][0]=structuredClone(st.score[0][0]);st._decider={resolved:true,winner:1};const payload=sandbox.__sqBuildCompletedGamePayload();assert.deepEqual(JSON.parse(JSON.stringify(payload.state.board)),st.score);assert.deepEqual(Array.from(payload.winner_indexes),[1]);});
await check('lost completion response freezes board and retains identical durable retry',async()=>{const st=sandbox.state;const before=JSON.stringify(st.score);drop=true;await assert.rejects(sandbox.SQ_GAMEPLAY.completeCurrentGame(sandbox.__sqBuildCompletedGamePayload));assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),false);assert.equal(sandbox.SQ_GAMEPLAY.canDiscard(),false);await assert.rejects(sandbox.SQ_GAMEPLAY.prepareNewGame());assert.equal(JSON.stringify(st.score),before);const entries=sandbox.SQ_SECURITY.pendingCompletions();assert.equal(entries.length,1);const first=calls.filter(x=>x.action==='complete_game').at(-1);await sandbox.SQ_GAMEPLAY.completeCurrentGame(sandbox.__sqBuildCompletedGamePayload);const second=calls.filter(x=>x.action==='complete_game').at(-1);assert.equal(JSON.stringify(first.body),JSON.stringify(second.body));assert.equal(sandbox.SQ_SECURITY.pendingCompletions().length,0);assert.equal(accepted.size,1);});
await check('accepted retry preserves registered visits after the active board changes', async () => {
  const st = state('official');
  await sandbox.SQ_GAMEPLAY.prepareNewGame();
  const gameId = st.__sqGameControl.game_id;
  st.history = [0,1,2].map(dartIndex => ({player:0,round:0,dartIndex,
    recorded_at:new Date(Date.UTC(2026,9,4,12,0,dartIndex)).toISOString()}));
  drop = true;
  await assert.rejects(sandbox.SQ_GAMEPLAY.completeCurrentGame(sandbox.__sqBuildCompletedGamePayload));
  state('practice',[pB]);
  await sandbox.SQ_RETRY_PENDING();
  await sandbox.SQ_RETRY_PENDING();
  const visits = calls.filter(call => call.action==='log_go' && call.body.game_id===gameId);
  assert.equal(visits.length,1);
  assert.equal(visits[0].body.player_id,pA.id);
  assert.equal(visits[0].body.started_at,st.history[0].recorded_at);
  assert.equal(visits[0].body.ended_at,st.history[2].recorded_at);
});
await check('guest Practice match preserves series format and target wins',async()=>{const st=state('practice',[pA,{name:'Guest'}]);await sandbox.SQ_GAMEPLAY.prepareNewGame();const start=calls.filter(x=>x.action==='create_match').at(-1);assert.equal(start.body.mode,'practice');assert.equal(start.body.match_format,'series');assert.equal(start.body.target_wins,3);assert.equal(st.match.__sqServerSingle,false);});
await check('Turbo Tournament provenance remains in canonical completed envelope',async()=>{state('turbo',[pA,pB],{mode:'official',targetWins:1,tournament:true,tournamentType:'turbo',tournamentRules:{strictTimer:true,throwLimitSeconds:20,startTarget:'17'}});await sandbox.SQ_GAMEPLAY.prepareNewGame();const p=sandbox.__sqBuildCompletedGamePayload();assert.equal(p.state.tournament,true);assert.equal(p.state.tournamentType,'turbo');assert.equal(p.state.startTarget,'17');assert.equal(p.state.tournamentRules.throwLimitSeconds,20);});
await check('Vs Shadow issuance and completion contain only the real player',async()=>{const st=state('practice',[pA,{name:'Shadow',isShadow:true}],{mode:'practice',practiceType:'vsShadow',targetWins:3});await sandbox.SQ_GAMEPLAY.prepareNewGame();const start=calls.filter(x=>x.action==='create_match').at(-1);assert.equal(start.body.mode,'vs_shadow');assert.equal(start.body.match_format,'single');assert.equal(start.body.roster.length,1);const p=sandbox.__sqBuildCompletedGamePayload();assert.equal(p.state.mode,'practice');assert.equal(p.state.gameMode,'practice');assert.equal(p.state.players.length,1);assert.equal(p.state.board.length,1);assert.equal(p.totals.length,1);assert.equal(st.__sqGameControl.roster.length,1);});
vm.runInContext(code[2].slice(code[2].indexOf('function __sqComputeGameMode(){'),start),sandbox);
await check('guest collisions, cold saved identities and first-to 2 / 4 use explicit setup choices',async()=>{
  sandbox.__sqFindSavedPlayerMetaByName = () => pA;
  state('practice',[{...pA,type:'guest'},pB],{targetWins:2});
  await sandbox.SQ_GAMEPLAY.prepareNewGame();
  const guests = calls.filter(c=>c.action==='create_match').at(-1).body;
  assert.equal(guests.mode,'practice');
  assert.equal(guests.roster[0].id,undefined);
  assert.equal(guests.target_wins,2);
  sandbox.__sqFindSavedPlayerMetaByName = () => null;
  state('official',[pA,pB],{targetWins:4});
  await sandbox.SQ_GAMEPLAY.prepareNewGame();
  const saved = calls.filter(c=>c.action==='create_match').at(-1).body;
  assert.equal(saved.mode,'official');
  assert.equal(saved.target_wins,4);
});
await check('lost reservation restores the same match and slot and blocks a zero-row board',async()=>{
  const st=state('official');
  st.score=[[],[]];
  let cache;
  sandbox.save=()=>{cache=structuredClone(sandbox.state);};
  lostAction='reserve_game';
  await assert.rejects(sandbox.SQ_GAMEPLAY.prepareNewGame({starting:true}));
  assert.equal(cache.match.id,st.match.id);
  assert.equal(cache.__sqStartPending,true);
  const count=matches.size;
  sandbox.state=cache;
  delete sandbox.state.__sqSecurityPreparing;
  await sandbox.SQ_GAMEPLAY.prepareNewGame({starting:true});
  assert.equal(matches.size,count);
  assert.equal(sandbox.state.__sqGameControl.game_id,matches.get(st.match.id).slots.get(1));
  assert.equal(elements.has('sqStartStatus'),false);
  delete sandbox.state.__sqStartPending;
  assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),false);
});
await check('End Game keeps the series and its current slot available for Next Game',async()=>{
  const st=state('official');
  const before=await sandbox.SQ_GAMEPLAY.prepareNewGame();
  assert.equal(await sandbox.SQ_GAMEPLAY.endGame(),true);
  const after=await sandbox.SQ_GAMEPLAY.prepareNewGame();
  assert.equal(after.game_id,before.game_id);
  assert.equal(st.match.id,before.match_id);
  assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),true);
});
for (const action of ['renew','update_roster']) {
  await check('completion survives lost '+action+' before submission',async()=>{
    const st=state('official');
    const slot=await sandbox.SQ_GAMEPLAY.prepareNewGame();
    st.finished=true;
    lostAction=action;
    await assert.rejects(sandbox.SQ_GAMEPLAY.completeCurrentGame(sandbox.__sqBuildCompletedGamePayload));
    assert.equal(sandbox.SQ_GAMEPLAY.canDiscard(),false);
    assert.equal(sandbox.SQ_SECURITY.pendingCompletions()[0].game_id,slot.game_id);
    assert.equal(sandbox.SQ_GAMEPLAY.canThrow(),false);
    await sandbox.SQ_RETRY_PENDING();
    assert.equal(sandbox.SQ_SECURITY.pendingCompletions().length,0);
    assert.equal(st.__sqAcceptedGameReceipt.game_id,slot.game_id);
    assert.equal(calls.filter(c=>c.action==='complete_game'&&c.body.game_id===slot.game_id).length,1);
  });
}
const output={scope:'Production source runtime recovery/canonical-envelope assertions with an explicit local transport double; not SEC-05 real-platform acceptance',passed:tests.filter(x=>x.status==='PASS').length,failed:tests.filter(x=>x.status==='FAIL').length,tests};console.log(JSON.stringify(output,null,2));await fs.writeFile(root+'/tools/sc004-security/gameplay-runtime-results.json',JSON.stringify(output,null,2)+'\n');if(output.failed)process.exitCode=1;
