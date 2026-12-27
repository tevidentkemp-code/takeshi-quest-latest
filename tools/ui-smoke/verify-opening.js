// Run with SQ_APP_URL pointing at localhost source or dist, on both browser engines.
const assert = require('node:assert/strict');
const H = require('./harness');

(async () => {
  assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(H.APP_URL).hostname));
  const { browser, ctx, page } = await H.launch(
    { width: 390, height: 844 },
    { firstVisit: true, emptyCloudReads: true },
  );
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const opening = page.locator('#sqOpening');
  const play = opening.getByRole('button', { name: 'GUEST',exact:true });
  try {
    await ctx.routeWebSocket('**/*', (s) => s.close());
    await page.goto(H.PUBLIC_URL, { waitUntil: 'domcontentloaded' });
    await opening.locator('.sq-skip').waitFor();
    await play.waitFor({ timeout: 8500 });
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [430, 932],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const el = document.querySelector('#sqOpening canvas');
        return el && Math.abs(el.width / el.height - el.clientWidth / el.clientHeight) < 0.005;
      });
      const box = await play.boundingBox();
      assert(
        box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width && box.y + box.height < height,
      );
    }
    await play.click();
    await page.waitForFunction(()=>window.SQ_ENTRY?.guest && document.body?.dataset.page==='details');
    await opening.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.body.dataset.page), 'details');
    const stage = page.frameLocator('#sqSetup');
    await stage.getByRole('button',{name:'NEW GAME'}).click();
    await stage.getByRole('heading',{name:'GAME SELECT'}).waitFor();
    // Test actual transforms and drawn pixels. In particular, WebKit can
    // treat an implicit start and a full rotation as the same matrix.
    const pose=()=>stage.locator('#gameSelect').evaluate(menu=>{
      const matrix=mode=>getComputedStyle(menu.querySelector('[data-pick='+mode+'] i')).transform;
      const canvas=menu.querySelector('canvas');
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      return [matrix('classic'),pixels.reduce((hash,x)=>(Math.imul(hash,31)+x)|0,0),matrix('practice')];
    });
    // On a loaded WebKit runner the first compositor frame can arrive after
    // the heading is visible. Measure actual changes to all three effects.
    const initial=await pose();
    await page.waitForTimeout(650);
    let moved=await pose();
    const deadline=Date.now()+4000;
    while(moved.some((value,i)=>value===initial[i]) && Date.now()<deadline){
      await page.waitForTimeout(150);
      moved=await pose();
    }
    for(const [i,name] of ['Classic','Turbo','Practice'].entries()){
      assert.notEqual(moved[i],initial[i],name+' lighting should move');
    }
    await stage.getByRole('button',{name:'Classic match'}).click();
    await stage.getByRole('heading',{name:'PLAYER SELECT'}).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await opening.locator('.sq-choices').waitFor();
    await page.evaluate(() => sessionStorage.removeItem('sq.opening.entered'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await opening.locator('.sq-skip').click();
    await play.waitFor({ timeout: 1200 });
    await play.press('Enter');
    await page.waitForFunction(()=>window.SQ_ENTRY?.guest && document.body?.dataset.page==='details');
    await opening.waitFor({ state: 'detached' });
    await page.evaluate(() => sessionStorage.removeItem('sq.opening.entered'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await play.waitFor({ timeout: 2000 });
    await play.click();
    await page.waitForFunction(()=>window.SQ_ENTRY?.guest && document.body?.dataset.page==='details');
    await opening.waitFor({state:'detached'});
    assert.deepEqual(errors, []);
    await stage.getByRole('button',{name:'Exit game'}).waitFor();
    const other=await H.launch(undefined,{emptyCloudReads:true});
    try{
      await other.page.emulateMedia({reducedMotion:'reduce'});
      await other.page.goto(H.PUBLIC_URL,{waitUntil:'domcontentloaded'});
      await require('./verify-studio-setup')(other.page);
    }finally{await other.browser.close()}
    console.log('Opening, sizing, Home, menu, session, skip, reduced motion PASS');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
