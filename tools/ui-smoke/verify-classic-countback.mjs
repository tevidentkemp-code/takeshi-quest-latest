// Run from repo root after npm run materialize. No network or real player data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {test} from 'node:test';
import {currentGameWinnerIndex, projectedMatchCompletion, scorecardRows} from '../../src/live-game/postgame-flow.mjs';

const read = path => readFileSync(path,'utf8');
const core = read('src/legacy/scripts/inline-005.js');
function part(text, first, next) {
  const a=text.indexOf(first), b=text.indexOf(next,a+first.length);
  assert.ok(a>=0 && b>a, first+' .. '+next);
  return text.slice(a,b);
}
const section = (a,b) => part(core,a,b);
const engine = [
  core.match(/^const ROUNDS = .*$/m)[0],
  section('const totalScoreForPlayer =','function getGameLog('),
  section('function logCompletedGame(','function logCompletedMatch('),
  section('function __sqClassicCountbackGame()', 'function openDeciderShootoutDialog('),
  section('function __sqIsVsShadowRuntime()', '\n}')+'\n}',
  section('function updateUI() {','function __sqGameRenderFailsafe('),
  section('function recordThrow(spec)', 'function __sqDmdPlayMissXXX('),
  section('function updateLeaderboardTable()', 'function showLeaderboard()'),
  section('function __sqComputeGameMode(', 'const lbTable ='),
  section('function __sqNewGamePlayerCountAllowed()', 'function restartGame()'),
  section('function swapPlayers(i, j)', '/*****************'),
].join('\n');
const tvSource=read('src/live-game/tv-mode.js'), viewer=read('assets/tv/arcade.js');
const tv = [
  part(tvSource,'function playerName(', 'function modeUnsupported('),
  part(tvSource,'function displayDart(', 'function sync()'),
].join('\n');
const viewerRender=part(viewer, 'const esc=', 'function sidePanel(');
const noop=()=>{};
const copy = value => JSON.parse(JSON.stringify(value));
const element=()=>({style:{},classList:{add:noop},addEventListener:noop,setAttribute:noop,
  appendChild:noop,querySelector:()=>null,querySelectorAll:()=>[],focus:noop});
const scripts = [read('src/services/sc004-gameplay.js'),read('src/legacy/scripts/inline-041.js'),engine,tv]
  .map(s=>new vm.Script(s));

async function game(names='AB', match={}, guestFrom=Infinity){
  const players=[...names].map((name,i)=>i<guestFrom?{id:randomUUID(),name}:{type:'guest',name});
  const history=[], sent=[], games=[], modals=[];
  const s={
    state:{players,history,score:[],match:{mode:'match',gameFormat:'match_play',gameVariant:'classic',
      targetWins:2,history:[],wins:players.map(()=>0), ...match}},
    document:{readyState:'loading',body:{dataset:{},appendChild:noop},addEventListener:noop,
      createElement:()=>{const el=element();modals.push(el);return el;},
      getElementById:()=>element(),querySelector:()=>null,querySelectorAll:()=>[]},
    setTimeout:noop,clearTimeout:noop,crypto:{randomUUID},localStorage:{},addEventListener:noop,
    STORAGE_KEY:'fixture',MAX_ROUNDS:14,tbody:null,_tsOverride:null,cache:null,pace:null,
    __sqShowGameLoadOverlay:noop,__sqHideGameLoadOverlay:noop,__sqAfterPaint:noop,
    __sqHandleFinalBullFirstDart:()=>true,__sqAdvanceActiveCatchUp:()=>false,
    __sqAdvanceAmendedInitialRound:()=>false,__sqBeginCatchUpAfterTableRound:()=>false,
    __sqAbsencePlayerKey:()=>'',__sqReapplyFinalBullCutoffs:noop,__sqRememberInitialRoundComplete:noop,
    __sqComputeInitialsFromName:name=>name,__sqSetHalloweenLabel:noop,__sqHalloweenNickname:()=>null,
    __sqPlayerPretty:p=>p.name,__sqNameParts:name=>({first:name,last:''}),
    __sqLiveRoundView:()=>({scoringRound:13}),__sqFinalBullReturnTimerActive:()=>false,
    __sqSkippedRoundState:()=>false,__sqV3FormData:()=>({heat:50}),
    __sqTvModeSync:()=>{if(s.state.finished && !s.firstTV) s.firstTV=copy(s.snapshot());},
    safeSave:(_,st)=>{s.saved=JSON.stringify(st);},getGameLog:()=>games,setGameLog:noop,
    cloudSaveHighScoresForGame:noop,showLeaderboard:noop,logCompletedMatch:noop,show:noop,toast:noop,
    openDeciderShootoutDialog:()=>{s.shootouts++;},shootouts:0,games,sent,modals,
    createSc004Client:()=>({
      pendingCompletions:()=>[],hasController:()=>true,retryGoEvents:async()=>{},
      createMatch:async(data,key,issued)=>issued({...data,match_id:randomUUID()}),
      command:async(action,id,body)=>action==='resume' ?
        {games:[{game_id:s.state.__sqGameControl.game_id,status:'pending'}]} :
        {...body,status:'pending',game_id:randomUUID(),mode:'official'},
      completeGame:async(id,body)=>{
        sent.push(copy(body));
        if(s.drop) throw new Error('deliberate fixture disconnect');
        return {game_id:body.game_id};
      },
    })
  };
  s.window=s;
  vm.createContext(s);
  for(const script of scripts) script.runInContext(s);
  assert.equal(await s.startNewGame(true),true);
  assert.equal(s.state.players.map(p=>p.name).join(''),names,'cork order');
  return s;
}

// Each string lists scoring darts, with all other slots filled by misses.
function play(s,hits={}){
  const st=s.state;
  for(let round=0;round<14;round++) for(const p of st.players){
    const darts=(hits[p.name]||[]).filter(x=>Number(x.slice(1))===round+10);
    for(let d=0;d<3;d++) s.recordThrow({kind:darts[d]?.[0]||'Miss'});
  }
  assert.equal(st.finished,true);
  assert.equal(st.history.length,42*st.players.length);
}

function check(s,name,criterion,totals){
  const st=s.state, i=st.players.findIndex(p=>p.name===name);
  assert.equal(s.shootouts,0);
  assert.equal(st._decider?.winner,i);
  assert.equal(st._decider.criterion,criterion);
  assert.equal(currentGameWinnerIndex(st),i);
  assert.equal(st.players[scorecardRows(st)[0].index].name,name);
  assert.deepEqual(scorecardRows(st).filter(row=>row.winner).map(row=>row.index),[i]);
  assert.equal(s.unresolvedDrawPlayers().length,0);
  const payload=copy(s.__sqBuildCompletedGamePayload());
  assert.deepEqual(payload.totals,totals);
  assert.deepEqual(payload.winner_indexes,[i]);
  assert.deepEqual(payload.state.board,copy(st.score));
  assert.ok(!('_decider' in payload.state));
  const markup=s.modals.find(el=>el.className?.includes('modal-gamecomplete'))?.innerHTML;
  assert.ok(markup?.includes('Countback · '+criterion));
  assert.ok(!markup.includes('startDecider'));
  assert.ok(markup.includes('title="'+name+'"'));
  const frame=s.firstTV;
  assert.equal(frame.deciderWinner,i);
  assert.equal(frame.countback,criterion);
  const html=vm.runInNewContext(viewerRender+'\ncentrePanel("Bull",true) + leaderboard()',
    {state:frame,names:frame.names,targets:frame.targets,controls:false});
  assert.ok(html.includes('data-game-winner="'+i+'"') && html.includes('Countback · '+criterion));
  assert.ok(!html.includes('Shootout required'));
  assert.equal(Number(html.match(/data-player="(\d+)"/)[1]),i);
  assert.equal(html.match(/ leading"/g)?.length,1);
}

const rounds={A:['S10','S11','S12'],B:['T11']};
const triples={A:['S10','S10','S10'],B:['T10']};
for(let n=2;n<=5;n++){
  const seats='ABCDE'.slice(0,n);
  test('136 · '+n+' players · 33 each',async()=>{
    const s=await game(seats);play(s,rounds);
    check(s,'A','Rounds won',[33,33,...Array(n-2).fill(0)]);
  });
  if(n>2)test('136 · '+n+' players · zero',async()=>{
    const s=await game(seats);play(s);check(s,'A','Bull order',Array(n).fill(0));
  });
  for(const [label,opts,from,mode] of [
    ['registered',{},Infinity,'official'],['mixed',{},1,'practice'],['guests',{},0,'practice'],
    ['forced practice',{forcePractice:true},Infinity,'practice'],
    ['turbo',{mode:'turbo',gameVariant:'turbo',startTarget:'17',strictTimer:true,throwLimitSeconds:20},Infinity,'turbo']
  ])test('136 · '+n+' players · '+label,async()=>{
    const s=await game(seats,opts,from);
    assert.equal(s.__sqComputeGameMode(),mode);
    play(s,triples);
    if(mode==='turbo'){assert.equal(s.shootouts,1);assert.equal(s.state._decider,null);return;}
    assert.equal(s.__sqBuildCompletedGamePayload().state.gameMode,mode);
    check(s,'B','Trebles',[30,30,...Array(n-2).fill(0)]);
  });
  test('136 · '+n+' players · unequal',async()=>{
    const s=await game(seats);play(s,{B:['S10']});
    assert.equal(s.state._decider,null);assert.equal(s.shootouts,0);
    assert.deepEqual(copy(s.__sqBuildCompletedGamePayload().winner_indexes),[1]);
  });
  for(const flag of ['__sqAcceptedGameReceipt','__sqCompletionSnapshot','gameAwarded'])
    test('136 · '+n+' players · '+flag,async()=>{
      const s=await game(seats);s.state.finished=true;s.state[flag]=true;
      const before=JSON.stringify(s.state);
      assert.equal(s.unresolvedDrawPlayers().length,0);
      assert.equal(JSON.stringify(s.state),before);
    });
}
for(const [names,hits,winner,criterion,score] of [
  ['AB',rounds,'A','Rounds won',33],['AB',triples,'B','Trebles',30],
  ['AB',{A:['D10'],B:['S10','S10']},'A','Doubles',20],
  ['AB',{A:['S10','S20'],B:['S10','S10','S10']},'B','Best round',30],
  ['BA',{A:['S10'],B:['S10']},'B','Bull order',10],
  ['ABC',{...triples,C:['S15','S15']},'C','Rounds won',30]
])test('138 · '+names+' · '+criterion,async()=>{
  const s=await game(names);play(s,hits);check(s,winner,criterion,Array(names.length).fill(score));
});

test('lower-scoring player can deny a round to a finalist',async()=>{
  const s=await game('ABC');
  // A would win 2–1 without C. C beats A on 10s. B wins on trebles.
  play(s,{...rounds,C:['D10']});check(s,'B','Trebles',[33,33,20]);
});
test('eliminated contender cannot re-enter at the next criterion',async()=>{
  const s=await game('CAB');
  // C has the only treble but wins neither round. A beats B by two doubles to one.
  play(s,{C:['T10','S20'],A:['D10','D10','S10'],B:['S10','D20']});
  check(s,'A','Doubles',[50,50,50]);
});
test('only valid scoring hits on the correct target count',async()=>{
  const s=await game(), mul=s.__sqCountbackMultiplier, num={type:'number',target:10};
  const t={kind:'T',points:30}, d={kind:'D',points:20};
  for(const bad of [null,{kind:'Miss',points:0},{kind:'B',points:50},{points:30},
    {...t,points:0},{...d,points:19},{...t,sector:11},{...t,bounceOut:true},{...d,void:true},
    {...t,wrongTarget:true},{...t,miss:true}])assert.equal(mul(bad,num),0);
  assert.equal(mul(t,num),3);assert.equal(mul(d,num),2);
  const triple={kind:'Triple',sector:10,points:30}, double={kind:'Double',sector:15,points:30};
  for(const [type,hit,other,n] of [['triples',triple,double,3],['doubles',double,triple,2]]){
    assert.equal(mul(hit,{type}),n);assert.equal(mul(other,{type}),0);
    assert.equal(mul({...hit,sector:0},{type}),0);
    assert.equal(mul({...hit,sector:21,points:n*21},{type}),0);
    assert.equal(mul(hit,{type:'bull'}),0);
  }
});
test('special Triple beats special Double on equal points and rounds',async()=>{
  const s=await game();
  for(let r=0;r<14;r++)for(let i=0;i<2;i++)for(let d=0;d<3;d++)
    s.recordThrow(!d && r===11+i ? {sector:i?10:15} : {kind:'Miss'});
  check(s,'B','Trebles',[30,30]);
});
test('scheduled Bull order survives reload and different final throw order',async()=>{
  const s=await game('CBA');
  const prior={totals:[42,42,42],winners:[2]};
  s.state.match.history.push(copy(prior));
  play(s,{A:['S10'],B:['S10']});check(s,'B','Bull order',[0,10,10]);
  s.state.history.reverse();s.state._decider=null;
  vm.runInContext('save()',s);s.state=JSON.parse(s.saved);s.openGameCompleteDialog();
  assert.equal(s.state._decider.winner,1);assert.equal(s.shootouts,0);
  assert.deepEqual(s.state.match.history,[prior]);
});
test('undo reopens a tie, replacement Bull wins outright, no stale result',async()=>{
  const s=await game();play(s,rounds);
  s.undo();assert.equal(s.state.finished,false);assert.equal(s.state._decider,null);
  s.recordThrow({kind:'B',bull:'Outer'});
  assert.equal(s.state.finished,true);assert.equal(s.state._decider,null);
  assert.deepEqual(copy(s.__sqBuildCompletedGamePayload().winner_indexes),[1]);
  assert.equal(s.shootouts,0);
});
test('failed save, reload, identical retry, one award, rotated history and new game',async()=>{
  const s=await game();play(s,triples);
  const board=copy(s.state.score);
  assert.deepEqual(projectedMatchCompletion(s.state).projectedWins,[0,1]);
  s.drop=true;
  await s.awardAndShowLeaderboard();
  assert.deepEqual(copy(s.state.match.wins),[0,0]);assert.equal(s.games.length,0);
  assert.deepEqual(s.sent[0].winner_indexes,[1]);
  assert.deepEqual(s.sent[0].state.board,board);
  s.savedBoard=JSON.parse(s.saved);
  vm.runInContext('const baseState={},saved=savedBoard;'+
    section('state = Object.assign(JSON.parse(JSON.stringify(baseState)), saved);', '// Interrupted setup'),s);
  await s.SQ_GAMEPLAY.resume();
  s.undo();assert.deepEqual(s.state.score,board);
  s.drop=false;
  await Promise.all([s.awardAndShowLeaderboard(),s.awardAndShowLeaderboard()]);
  await s.awardAndShowLeaderboard();
  assert.equal(s.sent.length,2);assert.deepEqual(s.sent[1],s.sent[0]);
  assert.deepEqual(copy(s.state.match.wins),[0,1]);assert.equal(s.games.length,1);
  assert.deepEqual(copy(s.games[0].winners),[1]);
  assert.deepEqual(projectedMatchCompletion(s.state).projectedWins,[0,1]);
  let caption;
  s.lbTable={querySelector:element};s.lbTHead=element();
  s.lbTBody={...element(),insertRow:()=>({insertCell:()=>caption={}})};
  s.updateLeaderboardTable();
  assert.equal(caption.textContent,'B won on countback · Trebles');
  const h=s.state.match.history;
  assert.equal(h.length,1);assert.equal(h[0].countback.criterion,'Trebles');
  assert.deepEqual(copy(h[0].board),board);assert.equal(h[0].countback.winner,1);
  s.swapPlayers(0,1);
  assert.equal(h[0].countback.winner,0);assert.deepEqual(copy(h[0].board[0]),board[1]);
  assert.equal(await s.startNewGame(true),true);assert.equal(s.state._decider,null);
  assert.equal(s.state.match.history[0].countback.winner,0);
  s.firstTV=null;s.modals.length=0;
  play(s);check(s,'B','Bull order',[0,0]);
});
test('leaderboard failure after acceptance cannot turn a saved game into another award',async()=>{
  const s=await game();play(s,triples);
  s.showLeaderboard=()=>{throw new Error('fixture display failure');};
  await s.awardAndShowLeaderboard();
  assert.equal(s.state.gameAwarded,true);
  assert.equal(JSON.parse(s.saved).gameAwarded,true);
  assert.equal(s.state.__sqAwardInFlight,false);
  let reopened=0;
  s.showLeaderboard=()=>{reopened++;};
  await s.awardAndShowLeaderboard();
  assert.equal(reopened,1);
  assert.equal(s.sent.length,1);
  assert.equal(s.games.length,1);
  assert.deepEqual(copy(s.state.match.wins),[0,1]);
  assert.equal(s.state.match.history.length,1);
  assert.equal(s.state.match.history[0].game_id,s.state.__sqAcceptedGameReceipt.game_id);
});
test('retry after an interrupted local handoff reuses the accepted history entry',async()=>{
  const s=await game('AB',{targetWins:1});play(s,triples);
  s.SQSecondary={changed:noop,stop(){throw new Error('fixture interruption after history write');}};
  await s.awardAndShowLeaderboard();
  const accepted=s.state.__sqAcceptedGameReceipt.game_id;
  assert.equal(s.state.gameAwarded,false);
  assert.equal(s.state.match.history[0].game_id,accepted);
  s.SQSecondary.stop=noop;
  await s.awardAndShowLeaderboard();
  assert.equal(s.state.gameAwarded,true);
  assert.equal(s.sent.length,1);
  assert.equal(s.games.length,1);
  assert.deepEqual(copy(s.state.match.wins),[0,1]);
  assert.equal(s.state.match.history.length,1);
  assert.equal(s.state.match.history[0].countback.criterion,'Trebles');
  assert.equal(s.state.match.gameNumber,2);
});
test('old boards and unresolved legacy deciders retain their existing path',async()=>{
  const s=await game();delete s.state.__sqClassicCountback;
  play(s);assert.equal(s.shootouts,1);
  s.state._decider={gameToken:s.state.__gameToken,participants:[0,1],dart:1,resolved:false};
  const before=JSON.stringify(s.state);
  assert.deepEqual(copy(s.unresolvedDrawPlayers()),[0,1]);assert.equal(JSON.stringify(s.state),before);
  s.state._decider.resolved=true;s.state._decider.winner=1;
  assert.equal(s.unresolvedDrawPlayers().length,0);
  assert.equal(currentGameWinnerIndex(s.state),1);
});
for(const options of [{practiceType:'training'},{practiceType:'vsShadow'},{tournament:true},{gameVariant:'other'}])
  test('exclude '+JSON.stringify(options),async()=>{
    const s=await game('AB',options);assert.equal(s.state.__sqClassicCountback,undefined);
  });
test('solo is unchanged',async()=>{
  const s=await game('A');assert.equal(s.state.__sqClassicCountback,undefined);
  play(s);assert.equal(s.state._decider,null);
});
test('skip, rapid repeat taps and reopening the result cannot replay Bull or award twice',async()=>{
  const s=await game('BA',{targetWins:1});
  for(let i=0;i<28;i++) s.missGo();
  const board=copy(s.state.score);
  s.recordThrow({kind:'B',bull:'Inner'});s.missGo();s.openGameCompleteDialog();
  assert.deepEqual(copy(s.state.score),board);assert.equal(s.state.history.length,84);
  check(s,'B','Bull order',[0,0]);
  assert.equal(projectedMatchCompletion(s.state).complete,true);
  await Promise.all([s.awardAndShowLeaderboard(),s.awardAndShowLeaderboard()]);
  assert.deepEqual(copy(s.state.match.wins),[1,0]);
  assert.equal(s.games.length,1);assert.equal(s.sent.length,1);
});
