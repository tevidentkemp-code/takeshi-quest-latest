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
  for (const [width,height] of [[320,568],[390,844],[430,932]]) {
    await page.setViewportSize({width,height});
    await pick('classic').waitFor();
    await fit('[data-pick],.nav>div,.pause');
    const lines = await frame.locator('.display').evaluate(el=>el.clientHeight/parseFloat(getComputedStyle(el).getPropertyValue('--rw')));
    const visible = await frame.locator('.display').evaluate(el=>el.clientHeight/el.querySelector('.cluster')?.getBoundingClientRect().height);
    assert(visible>=10 || lines>=10,'room for ten lines');
    await pick('classic').click();
    await fit('.grid button,.foot button,.register');
    const lineup = await frame.locator('.board').boundingBox();
    await action('home').click();
    await pick('practice').click();
    assert.equal(await action('profile').count(),0);
    assert.deepEqual(await frame.locator('.board').boundingBox(),lineup);
    await action('home').click();
  }
  await frame.locator('.pause').click();
  assert(await page.evaluate(()=>window.__homeLivePrinterState.paused));
  await frame.locator('.pause').click();
  await frame.locator('.nav>div').last().click();
  await frame.getByRole('button',{name:'BACK',exact:true}).click();
  await pick('turbo').click();
  await action('profile').click();
  await page.locator('#npCloseBtn').click();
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
  await page.reload({waitUntil:'domcontentloaded'});
  await frame.locator('.resume').click();
  await page.locator('body[data-page="game"]').waitFor();
  assert.deepEqual(await page.evaluate(()=>state.players.map(p=>p.name)),result.names);
  await page.evaluate(()=>show('details'));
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
