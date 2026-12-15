// Exercise only Studio's three home routes with the existing offline data sets.
const assert = require('node:assert/strict');
const H = require('./harness');
const players = require('./pstats-fixture');
const league = require('./league-fixture');
(async()=>{
  for (const width of [390,320,430]){
    const height = {320:568,390:844,430:932}[width];
    const {browser,page,consoleErrs} = await H.launch({width,height},{emptyCloudReads:true});
    const shot = async id=>{
      if (process.env.SQ_STANDINGS_SHOTS) await page.screenshot({
        path:process.env.SQ_STANDINGS_SHOTS+'/'+width+'-'+id+'.png',scale:'css'
      });
    };
    try{
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.goto(H.PUBLIC_URL,{waitUntil:'domcontentloaded'});
      const home = page.frameLocator('#sqSetup');
      const nav = home.locator('.nav>div');
      await nav.first().waitFor();
      await page.waitForFunction(()=>window.__sqRunningVersion && window.SQ_PLAYER);
      await shot('home');
      await nav.first().click();
      await page.locator('#sqAccount .sq-connect').waitFor();
      await shot('hub');
      await page.locator('#sqAccount .sq-close').click();
      await players.install(page);
      await page.evaluate(()=>{
        const list=window.cloudListPlayers;
        window.cloudListPlayers=async()=> (await list()).map((p,i)=>({...p,avatar_id:[4,17,11,10][i]}));
      });
      assert.equal(await nav.count(),3);
      await nav.nth(1).click();
      const hub = page.locator('.sq-player-stats-hub');
      await hub.locator('.sq-chart').waitFor();
      await page.waitForTimeout(240);
      await shot('stats');
      const fitsHeight = () => hub.locator('.menu-modal-body').evaluate(el=>el.scrollHeight<=el.clientHeight+2);
      assert.ok(await fitsHeight(),'Stats overview height');
      const fits = root => root.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
        [...el.querySelectorAll('.sq-sections button,.sq-change,.sq-board-header button,.sq-player-stats-picker,.pw-row,.pl-row')]
          .every(item=>item.getBoundingClientRect().height>=44));
      assert.ok(await fits(hub),'Stats controls fit');
      assert.deepEqual(await hub.locator('.sq-chart text').allTextContents(),['168','77','130','115','140']);
      assert.equal(await hub.locator('.sq-outcomes').textContent(),'WLWLW');
      if(width===390) {
        for(const [selector,check] of [['.sq-progress','.sq-total'],['.sq-awards','.pp-misfire-xp'],['.sq-actions .sq-full','.pp-card']]){
          await hub.locator(selector).click();
          const detail=page.locator('.sq-detail');
          await detail.locator(check).first().waitFor({state:'attached'});
          await shot(selector.split('.').at(-1));
          await detail.locator('[aria-label=Back]').click();
          await hub.locator('.sq-chart').waitFor();
        }
      }
      await hub.locator('.sq-reports').click();
      assert.equal(await hub.locator('.menu-row:visible').count(),8);
      await shot('reports');
      assert.ok(await fitsHeight(),'Reports height');
      await hub.locator('[aria-label="Back"]').click();
      await hub.locator('select').first().selectOption({label:'Sam T'});
      await page.waitForFunction(()=>document.querySelector('.sq-chart text')?.textContent==='120');
      await shot('sam');
      await league.install(page);
      await hub.locator('[aria-label="Close"]').click();
      await nav.last().click();
      await page.locator('.pw-row').first().waitFor();
      await shot('power');
      assert.ok(await fits(page.locator('.sq132-modal')),'Power controls fit');
      assert.equal(await page.locator('.pw-list .pw-row').count(),6);
      await page.locator('.pw-list .pw-row').nth(2).click();
      await hub.locator('.pp-hero-name').waitFor();
      assert.equal(await hub.locator('.pp-hero-name').textContent(),'Alex S');
      await hub.locator('[aria-label="Back"]').click();
      await page.locator('.pw-row').first().waitFor();
      if (width===390) {
        for (const mode of ['turbo','practice']) {
          await page.locator('.sq132-tabs [data-mode='+mode+']').click();
          await page.locator('.pw-arena').getByText('No rankings available for '+mode+' right now.').waitFor();
        }
      }
      await page.locator('.sq-change').click();
      await page.locator('#premierLeagueBtn').waitFor();
      await shot('boards');
      await page.locator('#premierLeagueBtn').click();
      await page.locator('.pl-row').first().waitFor();
      await shot('premier');
      assert.equal(await page.locator('.pl-row').count(),4);
      assert.ok(await fits(page.locator('.sq136-pl-modal')),'Premier controls fit');
      await page.locator('.sq-period summary').click();
      await shot('periods');
      await page.locator('[data-filter-id=ALL]').click();
      await page.locator('.pl-row').first().press('Enter');
      await hub.locator('[aria-label="Back"]').click();
      await page.locator('.pl-row').first().waitFor();
      assert.equal(await page.locator('.sq136-pl-filters .active').getAttribute('data-filter-id'),'ALL');
      await page.locator('.sq-board-header [aria-label="Close"]').click();
      assert.equal(await page.locator('.sq132-modal,.sq136-pl-modal,.sq-player-stats-hub').count(),0);
      assert.deepEqual(consoleErrs.filter(e=>e.startsWith('pageerror:')),[]);
      console.log('PASS Studio stats and leagues',H.PUBLIC_URL,width);
    }finally{await browser.close();}
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
