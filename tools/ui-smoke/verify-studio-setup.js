// Default public route. Run from the release opening suite or standalone.
// Every network mutation is blocked by the ordinary offline harness.
const assert = require('node:assert/strict');
const H = require('./harness');
async function verifyStudio(page) {
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.emulateMedia({reducedMotion:'reduce'});
  const frame = page.frameLocator('#sqSetup');
  const action = name=>frame.locator('[data-action="'+name+'"]');
  const pick = name=>frame.locator('[data-pick="'+name+'"]');
  const guest = async (i,name)=>{
    await action('row'+i).click();
    await action('guest').click();
    await frame.locator('#guestname').fill(name);
    await frame.locator('button[type=submit]').click();
  };
  const fit = async selector=>{
    const bad = await frame.locator(selector).evaluateAll(nodes=>nodes.filter(node=>{
      const {x,y,width,height}=node.getBoundingClientRect();
      return x < -1 || y < -1 || width < 43.9 || height < 43.9 || x+width>innerWidth+1 || y+height>innerHeight+1;
    }).map(node=>[node.dataset.action||node.textContent.trim(),node.getBoundingClientRect().toJSON()]));
    assert.deepEqual(bad,[],selector+' touch geometry: '+JSON.stringify(bad));
  };
  const newGame = frame.getByRole('button',{name:'NEW GAME'});
  const resume = frame.getByRole('button',{name:'CONTINUE GAME'});
  const pause = frame.locator('.pause');
  const display = frame.locator('.display');
  await newGame.waitFor();
  assert(await resume.isHidden());
  const sizes=[[320,568],[375,667],[390,844],[430,932]];
  const measure=()=>display.evaluate(async el=>{
    // The iframe re-fits wrapped rows in ResizeObserver, after layout.
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    const style=getComputedStyle(el),box=el.getBoundingClientRect();
    const room=box.height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
    const row=el.querySelector('.key').getBoundingClientRect().height;
    const button=rect('#startGameBtn'),resume=rect('.resume');
    return {lines:Math.floor((room+0.5)/row),logo:rect('#brand').top,start:button.top,end:button.bottom,
      resume:resume.top,continueEnd:resume.bottom,panel:rect('.vide').top,height:box.height,nav:rect('.nav').top,
      fits:el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1};
  });
  const original=new Map();
  // Run fixture lines through the real printer, including its header handling.
  // The first two groups have the same players and mode but are separate matches.
  const print = async lines=>{
    await page.waitForFunction(()=>window.__homeLivePrinterState && !window.__homeLivePrinterState.syncing);
    await page.evaluate(lines=>{
      const st=window.__homeLivePrinterState;
      st.lastSyncMs=Date.now();
      st.hold=0;
      st.bufLines=[];
      st.injectQueue=[lines.at(-1)];
      const count=st.displayLines.length;
      st.displayLines=[...Array(count).fill(''),...lines.slice(0,-1)].slice(-count);
    },lines);
    await page.waitForFunction(()=>!window.__homeLivePrinterState.injectQueue.length);
  };
  // Observe the visible text, not just the completed hidden printer. Even a
  // whole window arriving at once must roll up and print one line at a time.
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  // WebKit can report the parent preference change before the Studio
  // frame has enabled its printer. Wait for that frame and its layout.
  await frame.locator('body:not(.quiet)').waitFor({state:'attached'});
  await display.evaluate(async el=>{
    await el.ownerDocument.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  });
  const date='MON 14 DEC 2026', score='21:20 Chris (431) bts James (196) - CLASSIC';
  // Start sampling before the first update. Waiting for the queue to empty
  // first can miss the date on a busy browser worker.
  await display.evaluate(el=>{
    el.motionSample=new Promise(resolve=>{
      const seen=new Set(), start=performance.now();
      let y, lifted=false, atBottom=false;
      function read(){
        const stamp=el.querySelector('.date'), typing=el.querySelector('.typing');
        if(typing){
          const line=typing.closest('.matchHead,.lineup');
          if(line.innerText.length && line.innerText.length<line.textContent.length)
            seen.add(line.matches('.date')?'date':line.matches('.matchHead')?'result':line.matches('.event')?'record':'score');
          if(line===stamp && !el.querySelector('.videRoll').style.transform){
            const rect=stamp.getBoundingClientRect();
            atBottom=Math.abs(el.getBoundingClientRect().bottom-rect.bottom-4)<1;
            y=rect.top;
          }
          if(y && stamp.getBoundingClientRect().top<y-5)lifted=true;
          if(seen.has('score') && !el.closest('main').classList.contains('paused')){
            el.closest('.vide').querySelector('.pause').click();
            resolve({seen:[...seen],lifted,atBottom});
            return;
          }
        }
        if(performance.now()-start>12000)resolve({seen:[...seen],lifted,atBottom});
        else requestAnimationFrame(read);
      }
      read();
    });
  });
  await print([date,'CLASSIC','( CLA RESULT ) / Chris (Gold), James (SILV)',score,'🚨 GAME PB / Chris (431)']);
  const sample=await display.evaluate(el=>el.motionSample);
  assert.deepEqual(sample,{seen:['date','result','score'],lifted:true,atBottom:true});
  await frame.locator('.pause[aria-pressed=true]').waitFor();
  const frozen=await display.innerText();
  await page.waitForTimeout(260);
  assert.equal(await display.innerText(),frozen);
  // Sample on paints. Locator retries can jump over the entire short PB.
  assert(await display.evaluate(el=>new Promise(resolve=>{
    el.closest('.vide').querySelector('.pause').click();
    const start=performance.now();
    function read(){
      const event=el.querySelector('.entry .event');
      if(event?.querySelector('.typing') && event.innerText.length && event.innerText!==event.textContent)
        return resolve(true);
      if(performance.now()-start>5000)return resolve(false);
      requestAnimationFrame(read);
    }
    read();
  })), 'The PB should type after resuming');
  await display.locator('.typeRun').first().waitFor({state:'detached'});
  assert.match(await display.innerText(),/GAME PB Chris \(431\)/);
  // A record leaving the source window with its parent can't reappear alone.
  await print(['🚨 GAME PB / Chris (431)','PRACTICE','19:30 Solo (401) - PRACTICE']);
  await display.locator('.practice .key').first().waitFor();
  assert.equal(await display.locator('.event.alert').count(),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await display.getByText('Solo (401)').waitFor();
  assert.equal(await display.locator('.waiting,.typeRun').count(),0);
  assert.equal(await display.locator('.videRoll').evaluate(el=>el.style.transform),'');
  console.log('VIDE bottom entry, per-line typing, record pairing, pause and reduced motion PASS');
  await print(['MON 14 DEC 2026','CLASSIC','( CLA RESULT ) / Chris (Gold), James (SILV)',
    '21:20 Chris (431) bts James (196) - CLASSIC','20:53 Chris (408) bts James (282) - CLASSIC',
    '20:14 Chris (444) bts James (269) - CLASSIC','CLASSIC','19:30 Chris (401) bts James (300) - CLASSIC',
    'TURBO','18:25 Chris (390) bts James (200) - TURBO','PRACTICE','18:02 Chris (380) bts James (190) - PRACTICE',
    '17:54 Chris (302) bts James (210) - PRACTICE','17:43 Chris (315) bts James (209) - PRACTICE']);
  await display.getByText('James (209)').waitFor();
  assert.deepEqual(await display.locator('.key:visible').allTextContents(),['CLASSIC','CLASSIC','TURBO','PRACTICE']);
  const first=display.locator('.classic').first();
  assert.equal(await first.locator('.entry').count(),3);
  assert.equal(await first.locator('.matchHead.podium .key').textContent(),'CLASSIC');
  assert.equal(await display.locator('.practice .matchHead').textContent(),'PRACTICE');
  assert.equal(await display.locator('.date:visible').count(),1);
  assert(await display.locator('.date').evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    const date=range.getBoundingClientRect(),row=el.getBoundingClientRect();
    return getComputedStyle(el).color==='rgb(255, 159, 69)' &&
      Math.abs((date.left+date.right)-(row.left+row.right))<2;
  }));
  assert(await first.evaluate(el=>{
    const rect=selector=>el.querySelector(selector).getBoundingClientRect();
    const head=rect('.matchHead'),stamp=rect('time');
    return stamp.top>=head.bottom-.5 && stamp.left-head.left<10 &&
      Math.abs(rect('.key').top-rect('.podium .scores').top)<1;
  }));
  assert.deepEqual(await display.locator('.podium span').allTextContents(),['🥇 Chris','🥈 James']);
  assert.match(await display.locator('.podium').getAttribute('aria-label'),/first place Chris, second place James/);
  assert.equal(await display.locator('strong b').first().textContent(),'(431)');
  assert.equal(await display.locator('.matchHead:visible,.lineup:visible').count(),13);
  await pause.click();
  await frame.locator('.pause[aria-pressed=true]').waitFor();
  assert(await page.evaluate(()=>window.__homeLivePrinterState.paused));
  await pause.click();
  await frame.locator('.pause[aria-pressed=false]').waitFor();
  await print(['TURBO','( TBO RESULT ) / Chris (Gold), James (SILV), Scott (BRNZ)',
    '20:53 Chris (408) bts James (282), Scott (222) - TURBO','🚨 ROUND WR / Chris — 20s (180)',
    '🚨 GAME PB / Scott (222)','( ALERT ) Example alert','PRACTICE','19:30 Solo <1> (401) - PRACTICE',
    '🚨 REFRESH APP - UPDATE AVAILABLE']);
  await display.getByText(/UPDATE AVAILABLE/).waitFor();
  assert.equal(await display.locator('.turbo .podium span').count(),3);
  assert.equal(await display.locator('.world b').textContent(),'ROUND WR');
  assert.equal(await display.locator('.alert b').textContent(),'GAME PB');
  assert.equal(await display.locator('.beer b').textContent(),'( ALERT )');
  assert(await display.locator('.turbo .entry').evaluate(entry=>{
    const score=entry.firstElementChild.getBoundingClientRect();
    return entry.querySelectorAll('.event').length===3 && [...entry.querySelectorAll('.event')].every(el=>
      el.getBoundingClientRect().top>=score.bottom-.5 && parseFloat(getComputedStyle(el).paddingLeft)>10 &&
      getComputedStyle(el,'::before').borderLeftWidth==='1px');
  }));
  assert.equal(await display.locator('.practice .scores').textContent(),'Solo <1> (401)');
  assert.equal(await display.locator('.practice strong').count(),0);
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    await newGame.waitFor();
    assert(await pick('classic').isHidden());
    await fit('#startGameBtn,.nav>div,.pause');
    // The empty-cloud fixture refreshes after 15s. Give each viewport its own score,
    // so slower WebKit navigation cannot expire the next geometry sample.
    await print(['CLASSIC','22:31 Thom (450) bts Chris (404), Grant (403), Liam (397), Matteo (388), James (377) - CLASSIC']);
    await display.getByText('James (377)').waitFor();
    const layout=await measure();
    original.set(width,layout);
    assert(layout.lines>=12 && layout.fits,JSON.stringify(layout));
    assert(await display.getByText('James (377)').isVisible());
    await newGame.press('Enter');
    await fit('[data-pick],#gameSelect .prev');
    assert(await display.isHidden());
    assert.equal(await frame.locator('[data-pick]:visible').count(),3);
    assert(await frame.locator('.formatArt img').evaluateAll(imgs=>imgs.every(img=>img.naturalWidth>0)));
    await pick('classic').tap();
    await fit('.grid button,.foot button,.register');
    const lineup = await frame.locator('.board').boundingBox();
    await action('home').click();
    await pick('classic').waitFor();
    assert(await pick('classic').evaluate(el=>el===document.activeElement));
    await pick('practice').click();
    assert.equal(await action('profile').count(),0);
    assert.deepEqual(await frame.locator('.board').boundingBox(),lineup);
    await action('home').click();
    await frame.locator('#gameSelect .prev').click();
    assert(await newGame.evaluate(el=>el===document.activeElement));
  }
  await frame.locator('.nav>div').nth(1).click();
  await page.locator('.sq-player-stats-hub [aria-label="Close"]').click();
  await newGame.click();
  await pick('turbo').click();
  await action('profile').click();
  await page.locator('#sqAccount').getByRole('button',{name:'Close'}).click();
  await page.evaluate(()=>{
    window.cloudListPlayers = async()=>[4,30,11,16,17,10].map((avatar_id,i)=>({
      name:'Fixture '+i, id:'00000000-0000-4000-8000-00000000000'+i,avatar_id
    }));
  });
  await action('row0').click();
  await action('saved').click();
  for(const i of [0,1,2,3,5]) await action('pick'+i).click();
  assert(await action('pick4').isDisabled());
  await action('commit').click();
  assert.equal(await frame.locator('.grid .portrait').count(),5);
  await action('remove4').click();
  await guest(4,'Guest <4>');
  await action('length').click();
  await frame.locator('[data-n="2"]').press('Enter');
  await action('order').click();
  await fit('.moves .move,.foot button');
  await action('down0').click();
  await action('auto').click();
  await action('start').click();
  await page.locator('body[data-page="game"]').waitFor();
  assert(await page.locator('#sqStudio').isHidden());
  const result=await page.evaluate(()=>({
    names:state.players.map(p=>p.name), avatar:state.players[0].avatar_id, id:state.players[0].id,
    auto:state.match.autoRotateOrder,games:state.match.targetWins,variant:state.match.gameVariant
  }));
  assert.deepEqual(result,{names:['Fixture 1','Fixture 0','Fixture 2','Fixture 3','Guest <4>'],
    avatar:30,id:'00000000-0000-4000-8000-000000000001',auto:false,games:2,variant:'turbo'});
  // Let the intercepted PB/WR reads finish before destroying this page.
  // WebKit reports cancelled in-flight fetches as cross-origin page errors.
  await page.waitForLoadState('networkidle');
  await page.reload({waitUntil:'domcontentloaded'});
  await resume.waitFor();
  // Leave enough scores in the feed to force a cut on the small screen.
  await print(['MON 14 DEC 2026','PRACTICE',
    ...Array.from({length:11},(_,i)=>'18:'+String(40-i)+' Blue (30) bts Gold (20) - PRACTICE'),
    '15:51 Gold (188) bts Blue (164) - PRACTICE']);
  await display.getByText('Blue (164)').waitFor();
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await fit('#startGameBtn,.resume,.nav>div,.pause');
    const full=original.get(width),saved=await measure();
    assert(saved.lines>=10 && saved.fits && saved.lines<full.lines,JSON.stringify(saved));
    for(const key of ['logo','start','end','nav'])assert(Math.abs(full[key]-saved[key])<1,key+' moved');
    assert(saved.end<saved.resume && saved.continueEnd<saved.panel);
    assert(await display.locator('.date').isVisible());
    assert(await display.locator('.practice .matchHead').isVisible());
    assert(await display.getByText('Blue (164)').isVisible());
    assert(Math.abs((full.height-saved.height)-(saved.panel-full.panel))<1);
  }
  await resume.click();
  await page.locator('body[data-page="game"]').waitFor();
  assert.deepEqual(await page.evaluate(()=>state.players.map(p=>p.name)),result.names);
  await page.evaluate(()=>show('details'));
  await newGame.click();
  await pick('practice').click();
  await guest(0,'Solo');
  await action('length').click();
  await action('order').click();
  await action('start').click();
  await page.locator('body[data-page="game"]').waitFor();
  assert.deepEqual(await page.evaluate(()=>[state.players.length,state.match.practiceType,state.match.forcePractice]),[1,'classic',true]);
  assert.deepEqual(errors,[]);
  console.log('Studio default home, motion preference, supported modes, saved & guest identities, order, secure handoff and resume PASS');
}
module.exports = verifyStudio;
if (require.main === module) (async()=>{
  const {page,browser}=await H.launch(undefined,{emptyCloudReads:true});
  try {
    page.setDefaultTimeout(15000);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(H.PUBLIC_URL,{waitUntil:'domcontentloaded'});
    await verifyStudio(page);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
