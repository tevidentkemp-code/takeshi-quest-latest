// Check the default Studio bridge independently of the provider and database suites.
const H = require('./harness');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
(async()=>{
  const {page,ctx,browser}=await H.launch(undefined,{emptyCloudReads:true});
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  const profile=name=>({id:randomUUID(),name,avatar_id:5});
  const primary=profile('Casey'), second=profile('Morgan'), later=profile('Taylor');
  const room=randomUUID(), places=[];
  let selected;
  const shot=async name=>{
    if (process.env.SQ_ACCOUNT_SHOTS) await page.screenshot({path:process.env.SQ_ACCOUNT_SHOTS+'/'+name+'.png'});
  };
  try{
    page.setDefaultTimeout(15000);
    await page.emulateMedia({reducedMotion:'reduce'});
    await ctx.exposeFunction('inviteReply',(op,body)=>{
      if(op==='qr_open') {selected=body.selected;return {ok:true,invite:room};}
      assert.equal(body.invite,room);
      return {ok:true,places};
    });
    await ctx.addInitScript(()=>{
      const fetch=window.fetch;
      window.fetch=async (url,options)=>{
        if(url===window.SQ_SECURITY_CONFIG?.endpoint){
          const {action,body}=JSON.parse(options.body);
          if(action.startsWith('qr_')) return Response.json(await window.inviteReply(action,body));
        }
        return fetch(url,options);
      };
    });
    await page.goto(H.PUBLIC_URL,{waitUntil:'domcontentloaded'});
    const frame=page.frameLocator('#sqSetup');
    const action=name=>frame.locator('[data-action="'+name+'"]');
    await frame.getByRole('button',{name:'Player Hub'}).click();
    await page.getByText('Sign in with Google').waitFor();
    await shot('studio-hub');
    await page.locator('#sqAccount').getByText('Close').click();
    await page.evaluate(p=>{window.SQ_PLAYER={...window.SQ_PLAYER,currentProfile:async()=>p};},primary);
    await frame.locator('#startGameBtn').click();
    await frame.locator('[data-pick=classic]').click();
    await action('row0').getByText('Casey').waitFor();
    await action('row1').click();
    await action('guest').click();
    await frame.locator('#guestname').fill('Alex');
    await frame.locator('button[type=submit]').click();
    await shot('studio-card');
    await action('profile').click();
    await page.waitForSelector('#sqAccount canvas');
    assert.equal(selected,2);
    assert.equal(await page.locator('#sqAccount').getAttribute('data-invite'),'classic');
    await shot('studio-open');
    places.push({seat:3},{seat:4},{seat:5});
    await page.locator('#sqAccount').getByText(/5\/5/).waitFor();
    await shot('studio-qr');
    await page.locator('#sqAccount').getByText('Close').click();
    await page.waitForSelector('#sqAccount',{state:'detached'});
    assert.ok(await action('profile').isDisabled());
    await shot('studio-full');
    assert.match(await frame.locator('.hint').innerText(),/Practice game/i);
    await action('remove4').click();
    await action('length').click();
    await action('order').click();
    await action('up2').click();
    places[0].profile=second;
    places[2].profile=profile('Removed');
    await frame.locator('.turn').nth(1).getByText('Morgan').waitFor();
    assert.equal(await frame.locator('.turn').count(),4);
    await shot('studio-order');
    await action('start').click();
    await page.locator('body[data-page="game"]').waitFor();
    assert.equal(await page.evaluate(()=>state.match.__sqControllerMode),'official');
    assert.equal(await page.evaluate(()=>__sqBuildCompletedGamePayload().state.mode),'official');
    const started=await page.evaluate(()=>state.players.map(p=>[p.name,p.id]));
    assert.deepEqual(started,[['Casey',primary.id],['Morgan',second.id],['Alex',null],['Player 4',null]]);
    places[1].profile=later;
    await page.locator('#liveV2Panel [aria-label="Taylor"]').waitFor();
    assert.deepEqual(await page.evaluate(()=>state.players.map(p=>[p.name,p.id])),started);
    await page.goto(H.PUBLIC_URL);
    await page.evaluate(list=>{window.cloudListPlayers=async()=>list;},[primary,second]);
    await frame.locator('#startGameBtn').click();
    for(const mode of ['practice','turbo','classic']){
      await frame.locator('[data-pick='+mode+']').click();
      await action('row0').click();
      await action('saved').click();
      await action('pick0').click();
      await action('pick1').click();
      await action('commit').click();
      if(mode==='turbo'){
        places.length=0;
        await action('profile').click();
        await page.waitForSelector('#sqAccount canvas');
        assert.equal(await page.locator('#sqAccount').getAttribute('data-invite'),'turbo');
        await shot('turbo-qr');
        await page.locator('#sqAccount').getByText('Close').click();
        await page.waitForSelector('#sqAccount',{state:'detached'});
      }
      for(let row=2;row<5;row++){
        await action('row'+row).click();
        await action('guest').click();
        await frame.locator('#guestname').fill(['Sam','Alex','Jo'][row-2]);
        await frame.locator('button[type=submit]').click();
      }
      if(mode==='classic'){
        await frame.getByText(/Official game · 5 players ready/i).waitFor();
        await shot('official');
      } else {
        assert.doesNotMatch(await frame.locator('.hint').innerText(),/Official game/i);
        await action('home').click();
      }
    }
    assert.deepEqual(faults,[]);
    console.log('PASS Studio Hub, preselection, manual guest, QR cap, removal, late profile, throw order and stable live identities');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
