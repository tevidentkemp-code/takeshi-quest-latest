// Synthetic data only. Exercise the canonical scorer in the existing offline harness.
const assert = require('node:assert/strict');
const H = require('./harness');
const sample = {
  id:'10000000-0000-4000-8000-000000000001', icon:'★',
  start:'2026-12-01T00:00:00.000Z', end:'2026-12-02T00:00:00.000Z',
  title:'HELLO ALPHA', line:'TEST MESSAGE', label:'FEATURED', action:'Replay sample',
  game:'GAME LABEL', match:'MATCH LABEL', tribute:'SECONDARY', bull:'CENTRE HIT'
};

async function run(value, inner) {
  const {browser,page} = await H.launch({width:320,height:760},{emptyCloudReads:true});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.addInitScript(input=>{
      const now = Date.now(), start = Date.parse('2026-12-01T01:00:00Z');
      const clock = Date.now;
      Date.now = ()=>start + clock() - now;
      if (input) window.SQ_OCCASION = input;
    },value);
    await H.boot(page,{settle:800});
    assert.equal(await page.locator('#sqSeasonMarker,#sqSeasonMessage').count(),0);
    await page.evaluate(async id=>{
      state = JSON.parse(JSON.stringify(baseState));
      state.players = [{name:'Alpha',id,initials:'A'}, {name:'Beta',id:null,initials:'B'}];
      assignUniqueColors(state.players);
      state.match = {gameNumber:1,targetWins:3,wins:[0,0],history:[],mode:'match',gameFormat:'match_play'};
      await startNewGame(true);
    },sample.id);
    await page.waitForFunction(()=>document.body.dataset.page==='game' && SQ_GAMEPLAY.canThrow() &&
      document.getElementById('gameLoadOverlay').classList.contains('sq-hide'),null,{polling:100});
    const valid = value === sample;
    assert.equal(await page.locator('#sqSeasonMessage').count(),Number(valid));
    if (!valid) {
      await page.evaluate(()=>window.__sqOpenGameMenu106());
      assert.equal(await page.locator('.sq-season-replay').count(),0);
      return;
    }
    const events = await page.evaluate(inner=>{
      const log = [];
      const check = ()=>log.push(document.querySelector('#sqSeasonMessage')?.textContent || '');
      const dart = spec=>{ recordThrow(spec); check(); };
      const miss = {kind:'Miss'};
      check();
      dart({kind:'B',bull:'Inner'}); // wrong target, no points
      dart(miss); dart({kind:'BounceOut'});
      dart({kind:'D'}); dart({kind:'S'}); dart({kind:'T'}); // other player
      dart({kind:'S'}); dart({kind:'D'}); dart({kind:'T'});
      undo(); check();
      dart({kind:'S'}); // corrected visit
      state.currentPlayer = 0;
      state.currentRound = ROUNDS.findIndex(r=>r.type==='bull');
      state.currentDart = 0;
      updateUI();
      dart({kind:'B',bull:inner?'Inner':'Outer'});
      undo(); check();
      dart({kind:'B',bull:'Outer'});
      dart({kind:'B',bull:'Inner'});
      SQSeason.disable();
      return {log,layers:document.querySelectorAll('.sq-winter-trim,#sqSeasonMessage,#sqSeasonMarker').length};
    },inner);
    assert.deepEqual(events.log.map((v,i)=>v?i:null).filter(i=>i!==null),[0,9,12]);
    assert(events.log[0].includes(sample.title));
    assert(events.log[0].includes(sample.line));
    assert.match(events.log[9],/VISIT\s+66/);
    assert(events.log[12].endsWith(sample.bull+' · '+(inner?50:25)));
    assert.equal(events.layers,0);
  } finally {
    await browser.close();
    assert.deepEqual(errors,[]);
  }
}
async function lifecycle() {
  const {browser,page} = await H.launch({width:390,height:844},{emptyCloudReads:true});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.clock.setFixedTime(new Date(Date.parse(sample.start)+60000));
    await page.addInitScript(c=>{
      window.SQ_OCCASION=c;
      // A fixture reload can interrupt WebKit preflight for these background
      // reads. Resolve them in memory. All other traffic stays with the harness.
      const request = window.fetch;
      window.fetch = function(input, init) {
        const url = new URL(input instanceof Request ? input.url : input, location.href);
        const method = (init?.method || input?.method || 'GET').toUpperCase();
        const scores = method === 'GET' && ['/rest/v1/high_scores','/rest/v1/high_scores_sp'].includes(url.pathname);
        const rank = method === 'POST' && url.pathname === '/rest/v1/rpc/sq_rank_score';
        if (url.hostname.endsWith('.supabase.co') && (scores || rank)) {
          return Promise.resolve(new Response('[]',{headers:{'content-type':'application/json'}}));
        }
        return request.apply(this,arguments);
      };
    },sample);
    async function begin(late=false) {
      await H.boot(page,{settle:800});
      await page.evaluate(async ({id,late})=>{
        state = JSON.parse(JSON.stringify(baseState));
        state.players = [{name:'Alpha',id:late?null:id,initials:'A'}, {name:'Beta',id:null,initials:'B'}];
        assignUniqueColors(state.players);
        state.match = {gameNumber:1,targetWins:3,wins:[0,0],history:[],mode:'match',gameFormat:'match_play'};
        await startNewGame(true);
      },{id:sample.id,late});
      await page.waitForFunction(()=>document.body.dataset.page==='game' && SQ_GAMEPLAY.canThrow() &&
        document.getElementById('gameLoadOverlay').classList.contains('sq-hide'),null,{polling:100});
    }
    await begin(true);
    assert.equal(await page.locator('#sqSeasonMarker,#sqSeasonMessage').count(),0);
    assert(await page.evaluate(id=>__sqAppendLatePlayer({name:'Delta',id},'registered'),sample.id));
    await page.evaluate(()=>__sqOpenGameMenu106());
    // Scorecard adds a row above Replay. Verify an unobstructed, stable
    // touch target in the scroller before tapping it on the phone viewport.
    const replay = page.locator('.sq-season-replay');
    await replay.evaluate(async button => {
      await document.fonts.ready;
      button.scrollIntoView({block:'center',behavior:'instant'});
    });
    const position = () => replay.evaluate(async button => {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const r=button.getBoundingClientRect();
      const x=r.x+r.width/2, y=r.y+r.height/2;
      return {x,y,hit:!button.disabled && r.width>=44 && r.height>=44 &&
        button.contains(document.elementFromPoint(x,y))};
    });
    const point=await position();
    assert(point.hit,'Game Menu must expose the Replay control');
    assert.deepEqual(await position(),point,'Replay touch target must stay in place');
    await page.touchscreen.tap(point.x,point.y);
    assert.equal(await page.locator('#sqSeasonMessage span').textContent(),sample.line);
    const late = await page.evaluate(()=>{
      for(let i=0;i<9;i++) recordThrow({kind:'S'});
      return [state.history.length,state.history.at(-1).player,SQSeason.frame().scene?.kind];
    });
    assert.deepEqual(late,[9,2,'visit']);
    // Each independent fixture represents a fresh controlling browser.
    const reset = async()=>{
      await page.evaluate(()=>localStorage.clear());
      await begin();
    };
    await reset();
    const outcomes = await page.evaluate(()=>{
      const scenes = [];
      for (let slot=0;slot<2;slot++) {
        for (let i=0;i<=slot;i++) recordThrow({kind:'S'});
        undo();
        for (let i=slot;i<3;i++) recordThrow({kind:'D'});
        scenes.push([state.history.length,SQSeason.frame().scene?.kind || null]);
        for(let i=0;i<3;i++) recordThrow({kind:'Miss'});
      }
      state.currentRound=ROUNDS.findIndex(r=>r.type==='bull');
      state.currentPlayer=0;state.currentDart=0;updateUI();
      recordThrow({kind:'Miss'});recordThrow({kind:'Miss'});
      recordThrow({kind:'B',bull:'Outer'});
      return [scenes,SQSeason.frame().scene?.kind,localStorage.getItem('sq.winter.1.visit')];
    });
    console.log('Corrections and simultaneous milestones',JSON.stringify(outcomes));
    assert.deepEqual(outcomes,[[[3,null],[9,null]],'bull','1']);
    await begin();
    assert.equal(await page.evaluate(()=>{
      for(let i=0;i<3;i++)recordThrow({kind:'S'});
      return !!SQSeason.frame().scene;
    }),false);
    await reset();
    const saved = await page.evaluate(()=>{
      state.currentRound=ROUNDS.findIndex(r=>r.type==='bull');updateUI();
      recordThrow({kind:'Miss'});recordThrow({kind:'Miss'});recordThrow({kind:'Miss'});
      undo();
      return JSON.stringify(state);
    });
    await page.reload();
    await page.waitForFunction(()=>window.SQ_GAMEPLAY && window.SQSeason);
    const restored = await page.evaluate(snapshot=>{
      state=JSON.parse(snapshot);
      show('game');updateUI();
      recordThrow({kind:'B',bull:'Inner'});
      return [state.history.length,state.history.at(-1).throw.points,!!SQSeason.frame().scene];
    },saved);
    assert.deepEqual(restored,[3,50,false]);
    for (const positive of [false,true]) {
      await reset();
      await page.evaluate(positive=>{
        state.match.practiceType='vsShadow';
        Object.assign(state.players[1],{isShadow:true,virtual:true});
        state.shadow={mode:'vsShadow',realPlayerIndex:0,shadowPlayerIndex:1,
          autoTurnEnabled:true,completionEnabled:true,
          games:[{sourceRows:[{darts:Array(3).fill({kind:'Miss',points:0})}]}]};
        for(let i=0;i<3;i++)recordThrow({kind:positive?'S':'Miss'});
      },positive);
      await page.waitForFunction(()=>state.history.at(-1)?.type==='shadowAutoTurn');
      const paired=await page.evaluate(()=>{
        undo();
        const before=[state.history.length,state.currentPlayer,state.currentDart];
        recordThrow({kind:'D'});
        return [before,state.history.at(-1).throw.points,localStorage.getItem('sq.winter.1.visit'),!!SQSeason.frame().scene];
      });
      assert.deepEqual(paired,[[2,0,2],20,positive?'1':null,false]);
    }
    console.log('PASS late join, corrected visits, simultaneous milestones, restored correction and paired Shadow Undo');
  } finally {
    await browser.close();
    assert.deepEqual(errors,[]);
  }
}
(async()=>{
  await lifecycle();
  for (const value of [null,{...sample,id:'Alpha'},{...sample,end:sample.start},sample]) await run(value,false);
  await run(sample,true);
  console.log('PASS absent/invalid data, accepted visits, both legal centres, wrong target, correction and disable');
})().catch(error=>{console.error(error);process.exitCode=1;});
