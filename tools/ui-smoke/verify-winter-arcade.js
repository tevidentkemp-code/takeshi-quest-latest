// Offline only. Use the actual Classic route, scoring engine and menu.
const assert = require('node:assert/strict');
const H = require('./harness');
(async () => {
  const origin = new URL(H.APP_URL);
  assert(['localhost','127.0.0.1','[::1]'].includes(origin.hostname));
  const {browser, page, ctx} = await H.launch({width:390,height:844},{emptyCloudReads:true});
  const errors = [], art = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('response', r=>{
    const url = new URL(r.url());
    if (url.origin === origin.origin && /winter-.*\.(svg|webp)/.test(url.pathname)) {
      art.push(url.pathname);
      if (!r.ok()) errors.push(url.pathname+' '+r.status());
    }
  });
  const pool = page.locator('.sq-winter-fx');
  const root = page.locator('html');
  const start = async()=>{
    await page.evaluate(async ()=>{
      state = JSON.parse(JSON.stringify(baseState));
      state.players = [{name:'Alpha',initials:'A'},{name:'Beta',initials:'B'}];
      assignUniqueColors(state.players);
      state.match = {mode:'match',gameFormat:'match_play',gameVariant:'classic',gameNumber:1,targetWins:2,wins:[0,0],history:[]};
      await startNewGame(true);
    });
    await page.waitForFunction(()=>document.body.dataset.page==='game' && SQ_GAMEPLAY.canThrow() &&
      document.getElementById('gameLoadOverlay').classList.contains('sq-hide'));
    await page.locator('.sq-winter-fx[data-zone="cabinet"]').waitFor({state:'attached'});
  };
  try {
    await ctx.routeWebSocket('**/*', s=>s.close());
    await page.clock.install({time:new Date('2027-01-05T23:55:00Z')});
    await H.boot(page,{settle:850});
    assert.equal(await root.getAttribute('data-winter-scene'),'home');
    assert.equal(await pool.count(),1);
    assert.match(await page.locator('.home-arcade-hero').evaluate(el=>getComputedStyle(el,'::after').content),/CHRISTMAS EDITION/);
    await page.click('#startGameBtn');
    assert.equal(await root.getAttribute('data-winter-scene'),'menu');
    await page.click('#questBtn');
    for (const id of ['matchClassicBtn','matchTurboBtn']) {
      assert.match(await page.locator('#'+id).evaluate(el=>getComputedStyle(el).backgroundImage),/winter-village/);
    }
    assert.equal(await pool.count(),1);
    await page.click('#matchClassicBtn');
    await page.locator('.ms-intake-heading > .sq-winter-lamps').waitFor();
    assert.equal(await root.getAttribute('data-winter-scene'),'setup');
    assert.equal(await pool.locator('i').count(),18);
    assert.equal(await pool.getAttribute('aria-hidden'),'true');
    assert.equal(await pool.evaluate(x=>getComputedStyle(x).pointerEvents),'none');
    await start();
    assert.equal(await pool.count(),1);
    assert.equal(await pool.locator('i:visible').count(),8);
    assert(art.some(url=>url.includes('winter-stage')));
    const requests = art.length;
    const played = await page.evaluate(async ()=>{
      const sequence = [];
      const geometry = ()=>[...document.querySelectorAll('#padBar button')].map(n=>n.getBoundingClientRect().toJSON());
      // Finish webfont layout before comparing the live hit targets.
      geometry();
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const initial = geometry();
      const comparisons = [];
      for (const kind of ['T','T','T','Miss','D','S']) {
        recordThrow({kind});
        // Compare the identical native pad state on both sides of the
        // presentation microtask. The scoring engine itself changes the pad
        // layout briefly after visit completion, including in v0.19.0.
        const pad = geometry();
        await Promise.resolve();
        comparisons.push([pad,geometry()]);
        sequence.push([state.history.at(-1).throw.points,SQSeason.frame().cue?.kind ?? null]);
      }
      const after = geometry();
      SQSeason.cancel();
      comparisons.push([after,geometry()]);
      undo();
      const cleared = SQSeason.frame().cue;
      recordThrow({kind:'T'});
      await Promise.resolve();
      return {sequence,initial,comparisons,cleared,corrected:SQSeason.frame().cue,round:state.currentRound};
    });
    assert.deepEqual(played.sequence,[[30,'hit'],[30,'hit'],[30,'major'],[0,null],[20,'hit'],[10,'round']]);
    assert(played.initial.length);
    for (const [before,after] of played.comparisons) assert.deepEqual(before,after);
    assert.deepEqual([played.cleared,played.corrected,played.round],[null,null,1]);
    assert.equal(art.length,requests);
    const snapshot = await page.evaluate(()=>{
      const original = state.match;
      const themed = patch=>{
        state.match = {...original,...patch};
        SQSeason.refresh();
        return document.documentElement.hasAttribute('data-winter') &&
          SQSeason.frame().winter && document.querySelectorAll('.sq-winter-fx').length===1;
      };
      const variants = [{gameVariant:'turbo'},{mode:'practice'},{mode:'training'},{game_mode:'practice'},
        {is_practice:true},{practiceType:'vsshadow'},{tournamentType:'knockout'},{mode:'other'}];
      if (!variants.every(themed)) throw Error('winter missing after game mode change');
      for (let i=0;i<8;i++) {
        if (!themed({forcePractice:true})) throw Error('missing Practice artwork');
        state.match=original;
        SQSeason.refresh();
        if (document.querySelectorAll('.sq-winter-fx').length!==1) throw Error('unbounded decoration');
      }
      const stop = ()=>{
        SQSeason.refresh();
        if (document.querySelector('.sq-winter-fx') || !SQSeason.frame().quiet || SQSeason.frame().cue) {
          throw Error('effects ran during critical information');
        }
      };
      // Exercise the same guards read during a save or an interrupted game.
      state.__sqAwardInFlight = true;
      stop();
      delete state.__sqAwardInFlight;
      state.__sqCompletionSnapshot = {};
      stop();
      delete state.__sqCompletionSnapshot;
      SQSeason.refresh();
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      stop();
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      if (SQSeason.frame().cue) throw Error('stale celebration on visibility change');
      return JSON.stringify(state);
    });
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForSelector('html[data-winter="Reduced"]');
    assert.equal(await pool.evaluate(x=>x.getAnimations({subtree:true}).length),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForSelector('html[data-winter="Standard"]');
    await page.evaluate(()=>__sqOpenGameMenu106());
    const select = page.locator('.sq-season-motion select');
    for (const option of ['Off','Reduced','Standard']) {
      await select.selectOption(option);
      assert.equal(await root.getAttribute('data-winter'),option);
      assert.equal(await pool.count(),option==='Off'?0:1);
    }
    await page.click('.sq-menu106-x');
    await page.reload();
    await page.waitForFunction(()=>window.SQ_GAMEPLAY && window.SQSeason);
    assert.deepEqual(await page.evaluate(raw=>{
      state=JSON.parse(raw);
      show('game');
      updateUI();
      SQSeason.refresh();
      return [state.history.length,document.documentElement.dataset.winter,SQSeason.frame().cue];
    },snapshot),[6,'Standard',null]);
    await start();
    await page.clock.fastForward(Date.parse('2027-01-06T00:00:01Z') - await page.evaluate(()=>Date.now()));
    assert.equal(await root.getAttribute('data-winter'),null);
    assert.equal(await page.locator('.sq-winter-fx,.sq-winter-lamps,.sq-winter-edition').count(),0);
    assert.deepEqual(await page.evaluate(()=>{
      recordThrow({kind:'D'});
      return [SQSeason.frame(),state.history.at(-1).throw.points];
    }),[null,20]);
    await page.addInitScript(()=>window.SQ_SEASONAL_DISABLED=true);
    await page.reload();
    await page.waitForFunction(()=>window.SQ_GAMEPLAY);
    assert.equal(await page.evaluate(()=>typeof window.SQSeason),'undefined');
    assert.deepEqual(errors,[]);
    console.log('PASS Home, all modes, setup, accepted darts, undo, geometry, mode isolation, motion, recovery, resume and expiry');
  } finally {
    await browser.close();
  }
})().catch(e=>{ console.error(e); process.exitCode=1; });
