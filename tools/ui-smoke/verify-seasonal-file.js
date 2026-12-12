// Offline only. Exercise the native file picker with synthetic data.
const assert = require('node:assert/strict');
const H = require('./harness');
const sample = {
  id:'10000000-0000-4000-8000-000000000001', icon:'★',
  start:'2026-12-01T00:00:00.000Z', end:'2026-12-02T00:00:00.000Z',
  title:'TEST GREETING', line:'SYNTHETIC TEXT', label:'FEATURED PLAYER',
  action:'Show sample', game:'GAME LABEL', match:'MATCH LABEL', tribute:'SECONDARY', bull:'CENTRE HIT'
};
const file = data => ({
  name:'local-test.json',mimeType:'application/json',
  buffer:Buffer.isBuffer(data) ? data : Buffer.from(typeof data==='string' ? data : JSON.stringify(data))
});

(async()=>{
  const {browser,page} = await H.launch({width:320,height:760},{emptyCloudReads:true});
  const errors = [];
  const sentinel = /SYNTHETIC TEXT|SYNTHETIC%20TEXT|local-test\.json|FEATURED PLAYER/;
  const inspect = text => { if (sentinel.test(text)) errors.push('file data escaped'); };
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>inspect(msg.text()));
  page.on('request',r=>inspect(r.url()+' '+(r.postData() || '')));
  const picker = page.locator('.sq-season-file input');
  const replay = page.locator('.sq-season-replay');
  const status = page.locator('.sq-season-file output');
  const load = data => picker.setInputFiles(file(data));
  const ready = () => page.waitForFunction(()=>document.querySelector('.sq-season-file output')?.textContent==='Loaded until reload');
  const board = () => page.evaluate(()=>JSON.stringify([state.players,state.score,state.history,state.match]));
  const empty = async () => {
    assert.equal(await page.locator('#sqSeasonIdentity,#sqSeasonMarker,#sqSeasonMessage,.sq-season-replay,.sq-season-result').count(),0);
    assert.equal(await page.evaluate(()=>SQSeason.frame()?.badge ?? null),null);
  };
  async function choose(data) {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.click('.sq-season-load')]);
    await dialog.setFiles(file(data));
    await ready();
  }
  async function delayed() {
    await page.evaluate(()=>{
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function() {
        File.prototype.arrayBuffer = read;
        return new Promise(resolve=>{ window.finishRead = ()=>resolve(read.call(this)); });
      };
    });
    await load({...sample,label:'STALE',end:'2026-12-02T01:00:00.000Z'});
    await page.waitForFunction(()=>!!window.finishRead);
  }
  async function finish() {
    await page.evaluate(async ()=>{
      window.finishRead(); delete window.finishRead;
      await new Promise(r=>setTimeout(r,100));
    });
  }
  try {
    await page.clock.setFixedTime(new Date(Date.parse(sample.start)+60000));
    await page.addInitScript(()=>{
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
    });
    await H.boot(page,{settle:800});
    await page.evaluate(async id=>{
      state=JSON.parse(JSON.stringify(baseState));
      state.players=[{id,name:'Alpha',initials:'A'},{id:null,name:'Beta',initials:'B'}];
      assignUniqueColors(state.players);
      state.match={gameNumber:1,targetWins:3,wins:[0,0],history:[],mode:'match',gameFormat:'match_play'};
      await startNewGame(true);
    },sample.id);
    await page.waitForFunction(()=>SQ_GAMEPLAY.canThrow() && document.querySelector('#gameLoadOverlay.sq-hide'));
    await page.click('#v2QuickMenu');
    const initial = await board();
    await empty();
    await choose(sample);
    assert.equal(await board(),initial);
    assert.equal(await page.locator('#sqSeasonMessage').count(),0);
    assert.equal(await picker.inputValue(),'');
    await picker.dispatchEvent('cancel');
    assert.equal(await replay.count(),1);

    const json = JSON.stringify(sample);
    for (const invalid of [
      '{', [], null, {...sample,extra:''}, {...sample,line:undefined}, {...sample,icon:23},
      {...sample,title:'<img src=x>'}, {...sample,label:'x'.repeat(81)}, {...sample,line:'https://example.invalid/'},
      {...sample,id:'Alpha'}, {...sample,id:sample.id.slice(0,-1)+'2'},
      {...sample,end:sample.start}, {...sample,start:'2026-12-01'}, {...sample,start:'2026-11-28T00:00:00.000Z'},
      {...sample,end:'2026-12-01T00:00:01.000Z'}, {...sample,start:'2026-12-01T02:00:00.000Z'},
      '{"id":"other",'+json.slice(1), '{"\\u0069d":"other",'+json.slice(1),
      json.replace('"title"','"__proto__"'), json.replace('"title"','"constructor"'),
      Buffer.from(json.replace('TEST GREETING','ÿ'),'latin1'),
      json+' '.repeat(4096)
    ]) {
      await picker.dispatchEvent('cancel');
      await load(invalid);
      await page.waitForFunction(()=>document.querySelector('.sq-season-file output').textContent.includes('kept'));
      assert.equal(await replay.count(),1);
    }
    await delayed();
    await choose(sample);
    await finish();
    await replay.click();
    assert.equal(await page.locator('#sqSeasonMessage span').textContent(),sample.line);
    assert.equal(await page.locator('#sqSeasonIdentity').textContent(),sample.label);
    assert.equal(await page.locator('#sqSeasonIdentity').isVisible(),false);
    console.log('PASS picker, strict flat JSON, rejection preserves selection, cancel and latest read');

    await page.evaluate(()=>{recordThrow({kind:'S'});undo();});
    await page.click('#v2QuickMenu');
    await delayed();
    await page.click('.sq-season-clear');
    await finish();
    await empty();
    await page.locator('.sq-season-motion select').selectOption('Off');
    await choose(sample);
    await empty();
    await page.locator('.sq-season-motion select').selectOption('Standard');
    await page.click('.sq-menu106-close');
    assert.equal(await page.locator('#sqSeasonMessage').count(),0);
    assert(await page.locator('#sqSeasonIdentity').isVisible());
    const scenes = await page.evaluate(()=>{
      const three = kind=>{ for(let i=0;i<3;i++) recordThrow({kind}); };
      three('D');
      const corrected = SQSeason.frame().scene;
      const wrong = !!document.querySelector('#sqSeasonIdentity');
      three('Miss'); three('S');
      return [corrected,wrong,SQSeason.frame().scene?.kind,state.history.length];
    });
    assert.deepEqual(scenes,[null,false,'visit',9]);
    console.log('PASS clear race, Off, dedup, corrected visit, other thrower and fresh visit after import');

    await page.evaluate(()=>startNewGame(true));
    await page.waitForFunction(()=>SQ_GAMEPLAY.canThrow() && document.querySelector('#gameLoadOverlay.sq-hide'));
    assert.equal(await page.locator('#sqSeasonMessage').count(),0);
    assert(await page.locator('#sqSeasonIdentity').isVisible(),'current identity returns after the next load gate');
    await page.evaluate(()=>{__sqOpenGameMenu106();state.__sqAwardInFlight=true;SQSeason.refresh();});
    await choose(sample);
    await empty();
    await page.evaluate(()=>{
      state.__sqAwardInFlight=false;SQ_GAMEPLAY.notice('Offline fixture');
    });
    await choose(sample);
    await empty();
    await page.evaluate(()=>{
      SQ_GAMEPLAY.notice('');
      state.currentRound=13;state.currentPlayer=0;state.currentDart=0;
      state.__sqCatchUp={jobs:[{playerIndex:0,bullReturnRequired:true,pendingRounds:[]}]};
      __sqEnsureFinalBullReturnTimer();updateUI();
    });
    const deadline = () => page.evaluate(()=>state.__sqCatchUp.jobs[0].bullReturnDeadlineAt);
    const until = await deadline();
    assert(until);
    await choose(sample);
    assert.equal(await deadline(),until);
    assert.equal(await replay.count(),0);
    assert.equal(await page.locator('#sqSeasonIdentity,#sqSeasonMessage').count(),0);
    await page.click('.sq-menu106-close');
    const snapshot = await page.evaluate(()=>{
      __sqClearFinalBullReturnRuntime();delete state.__sqCatchUp;
      recordThrow({kind:'Miss'});undo();
      return JSON.stringify(state);
    });
    inspect(snapshot);
    inspect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,location.href])));
    await page.waitForLoadState('networkidle');
    await page.reload();
    await page.waitForFunction(()=>window.SQ_GAMEPLAY && window.SQSeason);
    await page.evaluate(s=>{state=JSON.parse(s);show('game');updateUI();},snapshot);
    await page.click('#v2QuickMenu');
    await empty();
    await choose(sample);
    await page.click('.sq-menu106-close');
    assert.equal(await page.locator('#sqSeasonMessage').count(),0);
    assert.deepEqual(await page.evaluate(()=>{
      recordThrow({kind:'B',bull:'Inner'});
      return [state.history.at(-1).throw.points,SQSeason.frame().scene];
    }),[50,null]);
    console.log('PASS saving, recovery, Bull timer, reload requires file, restored board suppresses surprises');

    await page.click('#v2QuickMenu');
    await delayed();
    await page.clock.setFixedTime(new Date(sample.end));
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await finish();
    await empty();
    assert(await page.locator('.sq-season-clear').isDisabled());
    await delayed();
    await page.evaluate(()=>SQSeason.disable());
    await finish();
    await empty();
    assert.equal(await status.count(),0);
    assert.equal(await page.evaluate(()=>SQSeason.frame()),null);
    assert.deepEqual(errors,[]);
    console.log('PASS expiry and disable invalidate pending reads, no observed payload in state, storage, requests or console');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
