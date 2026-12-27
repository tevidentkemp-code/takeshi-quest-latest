// Offline receiver contract. Use synthetic display frames to exercise transport
// conditions, including duplicates and corrections, without sending score commands.
const assert = require('node:assert/strict');
const H = require('./harness');

(async () => {
  const url = new URL('assets/tv/arcade.html', H.APP_URL);
  assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
  const {browser, page, ctx, consoleErrs} = await H.launch({width:1920,height:1080},{emptyCloudReads:true});
  try {
    await ctx.routeWebSocket('**/*',socket=>socket.close());
    await page.goto(url.href);
    await page.evaluate(() => {
      const until = Date.now()+60000;
      window.frame = {
        names:['ALPHA','BETA'], targets:[10,'Bull'], round:0, completedRounds:0, thrower:0,
        returnSeconds:null, historyLength:1, totals:[10,0], rows:[[10],[]], traces:[[10],[]],
        darts:[{label:'S10',points:10}], visits:[[{label:'S10',points:10}],[]], forms:[{heat:30},{heat:30}],
        season:{winter:true,revision:1,finish:until,motion:'Standard',cue:{id:1,kind:'hit',until}}
      };
      window.send = (id, kind, season={}, board={}) => showTvFrame({...frame,...board,
        season:{...frame.season,revision:id,cue:{id,kind,until},...season}});
      showTvFrame(frame);
    });
    const trim = page.locator('.winter-frame');
    assert.equal(await trim.getAttribute('aria-hidden'),'true');
    assert.equal(await trim.evaluate(node=>getComputedStyle(node).pointerEvents),'none');
    assert.equal(await trim.getAttribute('data-cue'),null,'Initial frame must settle');
    const actual = await page.evaluate(() => {
      const original = document.querySelector('.winter-frame');
      const cue = () => original.dataset.cue || null;
      const active = () => original.getAnimations({subtree:true}).length;
      const snow = active();
      send(2,'major');
      const burst = cue();
      const animation = original.querySelector('.winter-flare').getAnimations()[0];
      send(2,'major');
      const same = !!animation && animation === original.querySelector('.winter-flare').getAnimations()[0];
      send(2,'major',{cue:null});
      const cancelled = cue();
      send(2,'major');
      const replay = cue();
      send(2,'major',{}, {returnSeconds:7});
      const timer = [cue(),active()];
      send(2,'major');
      const restored = cue();
      send(3,'visit',{quiet:true});
      send(3,'visit');
      const quiet = cue();
      send(4,'hit',{}, {historyLength:0});
      const undo = cue();
      send(5,'hit',{motion:'Off'});
      const off = [cue(),active()];
      send(6,'hit',{motion:'Reduced'});
      send(7,'hit',{motion:'Reduced'});
      const reduced = [cue(),original.getAnimations({subtree:true}).some(a=>a.animationName==='tv-snow')];
      send(8,'hit');
      send(9,'major',{badge:{id:'test',label:'TEST',icon:'★',until:frame.season.finish},
        scene:{kind:'visit',title:'30',line:'',until:frame.season.finish}});
      const privateScene=[cue(),!!document.querySelector('.season-note')];
      const title = () => document.querySelector('.centre-head h2').textContent;
      send(10,'match',{matchWinner:0}, {round:2,totals:[10,10]});
      const tie = [cue(),title()];
      send(11,'game',{}, {round:2});
      const winner = [cue(),title()];
      send(12,'match',{matchWinner:1}, {round:2});
      const mismatch = [cue(),title()];
      send(13,'match',{matchWinner:0}, {round:2});
      const match = [cue(),title()];
      window.dispatchEvent(new Event('pagehide'));
      const detached = !original.isConnected;
      window.dispatchEvent(new Event('pageshow'));
      send(13,'match',{matchWinner:0}, {round:2});
      const restoredMatch = [document.querySelector('.winter-frame').dataset.cue || null,title()];
      return {snow,burst,same,cancelled,replay,timer,restored,quiet,undo,off,reduced,privateScene,tie,winner,mismatch,match,detached,restoredMatch};
    });
    assert.deepEqual(actual,{snow:8,burst:'major',same:true,cancelled:null,replay:null,timer:[null,0],restored:null,quiet:null,undo:null,
      off:[null,0],reduced:['hit',false],privateScene:[null,true],tie:[null,'Tied for first'],winner:['game','Game winner'],
      mismatch:[null,'Game winner'],match:['match','Match winner'],detached:true,restoredMatch:[null,'Match winner']});
    for (const width of [320,390,430,1920]) {
      await page.setViewportSize({width,height:width===1920?1080:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await trim.getAttribute('data-cue'),null);
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForSelector('#screen[data-winter="Reduced"]');
    await page.evaluate(()=>send(14,'visit',{winter:false}));
    assert.equal(await trim.count(),0);
    await page.evaluate(()=>send(15,'match',{finish:Date.now()+120,matchWinner:0},{round:2}));
    await trim.waitFor({state:'detached'});
    assert.equal(await page.locator('[data-winter]').count(),0);
    assert.equal(await page.locator('.centre-head h2').textContent(),'Game winner');
    assert.deepEqual(consoleErrs,[]);

    // Exercise the actual scorer as well. Hiding the mobile pool while TV
    // owns the screen must not swallow the accepted visit before TV sync.
    await page.emulateMedia({reducedMotion:'no-preference'});
    // Hold the application clock inside the 210 ms cue window. This section
    // checks delivery, including on slow CI runners. Expiry runs above on the
    // real clock, and browser animations continue at their normal rate.
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await H.boot(page,{settle:800});
    await page.evaluate(async()=>{
      state.players = [{name:'Alpha',initials:'A'},{name:'Beta',initials:'B'}];
      assignUniqueColors(state.players);
      Object.assign(state.match,{mode:'official',gameFormat:'match_play',gameVariant:'classic',targetWins:3});
      await startNewGame(true);
    });
    await page.waitForFunction(()=>SQ_GAMEPLAY.canThrow() && document.querySelector('#gameLoadOverlay')?.getAttribute('aria-hidden')==='true');
    // Keep the TV document pending to verify that a slow network never
    // replaces the score display with an empty panel.
    let resume;
    const gate = new Promise(resolve=>{resume=resolve;});
    await ctx.route('**/assets/tv/arcade.html?*', async route=>{await gate;await route.fallback();},{times:1});
    await page.evaluate(()=>window.__sqTvModeToggle(true));
    const opening=page.locator('#sqTvModeOverlay .sq-tv-opening');
    try {
      assert.equal(await opening.isVisible(),true);
      assert.match(await opening.innerText(),/Alpha/i);
      assert.match(await opening.innerText(),/Beta/i);
      assert.equal(await page.locator('#sqTvExit').isEnabled(),true);
    } finally { resume(); }
    await page.frameLocator('#sqTvModeOverlay iframe').locator('.winter-frame').waitFor();
    assert.equal(await opening.count(),0);
    const viewer = page.frames().find(f=>f.url().includes('/assets/tv/arcade.html'));
    await viewer.evaluate(()=>{
      window.pulses = [];
      new MutationObserver(()=>{
        const cue = document.querySelector('.winter-frame')?.dataset.cue;
        if (cue) pulses.push(cue);
      }).observe(document.querySelector('.winter-frame'),{attributes:true,attributeFilter:['data-cue']});
    });
    // Each accepted dart rebuilds the pad. Resolve and click the live key in
    // one task, then wait for both the accepted score and its own cue. A 4K
    // WebKit repaint can outlast the harness timeout on software-rendered CI.
    for (let i=1;i<=3;i++) {
      await viewer.evaluate(dart=>{
        const keys = document.querySelectorAll('.scorepad button[data-dart="Treble"]');
        if (keys.length!==1 || keys[0].disabled || !keys[0].getClientRects().length) {
          throw new Error(`Treble unavailable for dart ${dart} after ${state.historyLength} scores`);
        }
        keys[0].click();
      },i);
      await viewer.waitForFunction(count=>state.historyLength===count && pulses.length===count,i,{timeout:30000});
    }
    assert.deepEqual(await viewer.evaluate(()=>[state.historyLength,state.totals,pulses]),[3,[90,0],['lead','hit','major']]);
    assert.deepEqual(consoleErrs.filter(s=>s.startsWith('pageerror:')),[]);
    console.log('PASS Winter TV accepted visit, duplicate, reconnect, correction, critical state, occasion, results, motion, exclusion and expiry');
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
