/* Offline: exercise the installed Supabase SDK, no traffic to a real project. */
const assert = require('node:assert/strict');
const H = require('./harness');
const {randomUUID} = require('node:crypto');
(async () => {
  const {browser, page, ctx, consoleErrs} = await H.launch({width:390,height:844},{emptyCloudReads:true});
  await ctx.route("**/sounds/23923970-voldemort-laugh*",r=>r.fulfill({status:204}));
  const user = {id:randomUUID(), email:'player@example.test', email_confirmed_at:new Date().toISOString(), is_anonymous:false};
  const jwt = ['{}',JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}),'fixture']
    .map(x=>Buffer.from(x).toString('base64url')).join('.');
  const session = {user,access_token:jwt,refresh_token:'fixture',token_type:'bearer',expires_in:3600};
  let sent = 0;
  const button = name => page.locator('#sqAccount').getByRole('button',{name,exact:true});
  const click = name => button(name).click();
  try {
    await ctx.route('**/auth/v1/**', async route => {
      const req = route.request(), url = new URL(req.url());
      const headers = {'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':req.headers()['access-control-request-headers'] || '*'};
      if (req.method()==='OPTIONS') return route.fulfill({status:204,headers});
      const op = url.pathname.split('/').pop();
      if (op==='authorize') {
        assert.equal(url.searchParams.get('provider'),'google');
        assert.equal(url.searchParams.get('code_challenge_method'),'s256');
        const target = new URL(url.searchParams.get('redirect_to'));
        assert.equal(target.origin,new URL(H.APP_URL).origin);
        target.searchParams.set('code','offline');
        // WebKit cannot synthesise HTTP redirects through Playwright's route API.
        return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(target.href)+')</script>'});
      }
      if (op==='token') assert.ok(req.postDataJSON().code_verifier);
      if (op==='otp') sent++;
      assert.ok(['user','logout','token'].includes(op));
      return route.fulfill({headers,json:op==='user'?user:op==='token'?session:{}});
    });
    await ctx.route('**/rest/v1/rpc/sq_rank_score*',route=>{
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':route.request().headers()['access-control-request-headers'] || '*'};
      if (route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
      return route.fulfill({headers,json:[]});
    });
    await ctx.route('**/rest/v1/v_player_game_scores_official_clean*',r=>{
      const byId = new URL(r.request().url()).searchParams.has('or');
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
      if(r.request().method()==='OPTIONS') return r.fulfill({status:204,headers});
      return r.fulfill({headers,json:[{game_id:'g',ts:'2026-12-01',score:byId?230:185,player_id:byId?'id':null}]});
    });
    const room=randomUUID();
    const places=[],phones=new Map();
    let selected,closed=false;
    await ctx.exposeFunction('qrFixture',(action,body,authenticated)=>{
      if (action==='qr_open') {
        closed=false;
        selected=body.selected;
        places.length=0; phones.clear();
        return {ok:true,invite:room};
      }
      assert.equal(body.invite,room);
      if (action==='qr_claim') {
        if (phones.has(body.proof)) return {ok:true,seat:phones.get(body.proof),status:'reserved'};
        if (closed) return {ok:true,status:'closed'};
        if (places.length+selected===5) return {ok:true,status:'full'};
        const seat=places.length+selected+1;
        places.push({seat}); phones.set(body.proof,seat);
        return {ok:true,seat,status:'reserved'};
      }
      if (action==='qr_finish') {
        assert.ok(authenticated);
        places[0].profile={id:randomUUID(),name:'Casey'};
        return {ok:true,status:'registered'};
      }
      if (action==='qr_close') closed=true;
      return {ok:true,places};
    });
    await ctx.addInitScript(() => {
      const base = window.fetch;
      window.fetch = async (url, options) => {
        if (url === window.SQ_SECURITY_CONFIG?.endpoint) {
          const {action,body} = JSON.parse(options.body);
          if (action.startsWith('qr_')) return Response.json(await window.qrFixture(action,body,!!options.headers.Authorization));
          if (action==='create_player') {
            window.registrationAuthenticated=options.headers.Authorization?.startsWith('Bearer ') || false;
            localStorage.setItem('fixtureApproved','yes');
            return Response.json({ok:true,id:'00000000-0000-4000-8000-000000000001',name:body.name});
          }
          if(action==='hub_pause'){
            sessionStorage.setItem('fixturePaused',String(body.paused));
            return Response.json({ok:true});
          }
          if(action==='hub_edit'){
            sessionStorage.setItem('fixtureEdit',JSON.stringify(body));
            return Response.json({ok:true});
          }
          if (action.startsWith('link_')) {
            if (!options.headers.Authorization) return Response.json({ok:false},{status:401});
            if (action==='link_status' && sessionStorage.getItem('fixtureUnverified')) return Response.json({ok:true,needsGoogle:true});
            if(sessionStorage.getItem('fixturePaused')==='true')return Response.json({ok:true,linkId:'fixture-link',paused:true,profile:null});
            const sample = {...JSON.parse(sessionStorage.getItem('fixtureEdit')||'{}'),id:'00000000-0000-4000-8000-000000000001',name:'Casey'};
            if (action==='link_claim') {
              const linked=body.player_id===sample.id && body.pin==='0123';
              if (linked) localStorage.setItem('fixtureApproved','yes');
              return Response.json({ok:true,linked});
            }
            if (action==='link_remove' && body.link_id==='fixture-link') {
              localStorage.removeItem('fixtureApproved');
              return Response.json({ok:true});
            }
            return Response.json({ok:true,items:[sample],linkId:'fixture-link',profile:localStorage.getItem('fixtureApproved')?sample:null,legacy:true});
          }
        }
        return base(url,options);
      };
    });
    await H.boot(page);
    const open = () => page.locator('#playerHubBtn:visible,#latestScoresBtn:visible').filter({hasText:/hub/i}).first().click();
    await open();
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:780});
      assert.ok(await page.locator('#sqAccount').evaluate(d=>d.scrollWidth<=d.clientWidth &&
        [...d.querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=44)));
    }
    await page.setViewportSize({width:390,height:844});
    const capture = async name => {
      if (process.env.SQ_ACCOUNT_SHOTS) await page.screenshot({path:process.env.SQ_ACCOUNT_SHOTS+'/'+name+'.png'});
    };
    await capture('hub');
    assert.deepEqual(await page.locator('#sqAccount section button').allTextContents(),['Sign in with Google']);
    assert.equal(await page.locator('#sqAccount input').count(),0);
    await click('Sign in with Google');
    await button('Link existing player').waitFor();
    assert.equal(sent,0);
    assert.ok(!page.url().includes('code='));
    await page.evaluate(()=>sessionStorage.setItem('fixtureUnverified','1'));
    await page.goto(H.APP_URL);
    await open();
    await page.getByText('Switch to a verified Gmail or Google Workspace account.').waitFor();
    await button('Sign in with Google').waitFor();
    assert.equal(await button('Create new player').count(),0);
    await page.evaluate(()=>sessionStorage.removeItem('fixtureUnverified'));
    await page.reload();
    await open();
    await click('Link existing player');
    await page.selectOption('#sqAccount select',{label:'Casey'});
    await capture('choose');
    const pin=page.getByLabel('Player PIN',{exact:true});
    assert.equal(await pin.getAttribute('maxlength'),'4');
    await pin.fill('123');
    await click('Link player');
    assert.equal(await pin.inputValue(),'123');
    await pin.fill('6543');
    await click('Link player');
    await page.getByText(/PIN incorrect/).waitFor();
    assert.equal(await pin.inputValue(),'');
    await pin.fill('0123');
    await pin.press('Enter');
    await button('My stats').waitFor();
    assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('\"pin\":\"0123\"')),false);
    await page.reload();
    await open();
    await page.locator('.sq-recent strong').waitFor();
    await click('Unlink player');
    await capture('unlink');
    await click('Cancel');
    await click('Unlink player');
    await click('Confirm unlink');
    await button('Link existing player').waitFor();
    assert.equal(await page.evaluate(()=>window.SQ_PLAYER.currentProfile()),null);
    assert.ok(await pin.isHidden());
    await click('Create new player');
    await page.waitForSelector('#addPlayerModal:not(.hidden)');
    await page.fill('#newPlayerFirst','Casey');
    await page.click('#savePlayerBtn');
    await button('My stats').waitFor();
    assert.equal(await page.evaluate(()=>window.registrationAuthenticated),true);
    await page.reload();
    await open();
    await button('Sign out').waitFor();
    await page.locator('.sq-recent strong').waitFor();
    assert.match(await page.locator('.sq-recent').innerText(),/230.*185\*/);
    assert.deepEqual(await page.locator('#sqAccount section button').allTextContents(),['My stats','Unlink player','Sign out']);
    await capture('scores');
    await click('Close');
    await page.goto(H.PUBLIC_URL);
    await page.frameLocator('#sqSetup').getByRole('button',{name:'Player Hub'}).click();
    await page.locator('#sqAccount .sq-bio').waitFor();
    await page.locator('.sq-bio').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    await capture('studio-bio');
    await click('Edit profile');
    await page.locator('[name=nickname]').fill('Ace');
    await click('Change avatar');
    await click('Next page');
    await click('Avatar 29');
    await capture('faces');
    await click('Use avatar');
    await capture('editor');
    await click('Save changes');
    await page.locator('.sq-facts').getByText('No. 29').waitFor();
    await click('Account settings');
    await page.locator('#sqAccount .sq-recent strong').waitFor();
    await capture('settings');
    await click('Delete account');
    assert.ok(await button('Review deletion').isDisabled());
    await page.locator('#sqAccount button').filter({hasText:'Hide my name'}).click();
    await click('Review deletion');
    await button('Confirm deletion').waitFor();
    await click('Cancel');
    await click('Account settings');
    await click('Pause account');
    await click('Confirm pause');
    await button('Resume account').waitFor();
    assert.equal(await page.evaluate(()=>SQ_PLAYER.currentProfile()),null);
    await click('Resume account');
    await click('My stats');
    await page.locator('.sq-player-stats-hub [aria-label="Back"]').click();
    await page.locator('#sqAccount .sq-bio').waitFor();
    await click('Close');
    await H.boot(page);
    for (const [mode,variant] of [['questBtn','matchClassicBtn'],['questBtn','matchTurboBtn'],['practiceBtn','practiceClassicBtn']]) {
      await page.click('#startGameBtn');
      await page.click('#'+mode);
      await page.click('#'+variant);
      await page.waitForSelector('#msPlayersList .filled');
      assert.equal(await page.locator('#msPlayersList .filled').count(),1);
      assert.match(await page.locator('#msPlayersList .filled').innerText(),/Casey/i);
      if (variant==='matchClassicBtn') {
        await capture('roster');
        await page.evaluate(()=>{
          const draw=window.sqDrawQR;
          window.sqDrawQR=(canvas,link)=>{window.fixtureInvite=link;return draw(canvas,link);};
        });
        await page.click('#msRegisterPlayerBtn');
        await page.waitForSelector('#sqAccount canvas');
        assert.ok(await page.locator('#sqAccount canvas').evaluate(c=>c.width===c.height && c.width>120));
        assert.equal(await page.evaluate(()=>window.fixtureInvite),H.PUBLIC_URL+'#sqJoin='+room);
        await capture('invite');
        const players = ['Alex','Jordan'].map(name=>({id:randomUUID(),name}));
        await ctx.route('**/rest/v1/players?*',route=>{
          const headers={'access-control-allow-origin':'*','access-control-allow-headers':route.request().headers()['access-control-request-headers'] || '*'};
          if (route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
          return route.fulfill({headers,json:players});
        });
        await click('Close');
        await page.click('#msAddRegisteredBtn');
        for (const {name} of players) await page.locator('#spPlayerList button').filter({hasText:name}).click();
        await page.click('#confirmSelectPlayerBtn');
        assert.equal(await page.locator('#msPlayersList .filled').count(),3);
        await capture('group');
        for (const {name} of players) await page.locator('#msPlayersList .filled').filter({hasText:name}).locator('.ms-remove').click();
        assert.match(await page.locator('#msPlayersList .filled').innerText(),/Casey/i);
      }
      await page.click('#msPlayersList .ms-remove');
      assert.equal(await page.locator('#msPlayersList .filled').count(),0);
      await page.reload();
    }
    await open();
    assert.equal(await page.evaluate(()=>localStorage.getItem('sq.admin.auth.v1')),null);
    await click('Sign out');
    await click('Sign in with Google');
    await button('My stats').waitFor();
    assert.equal(sent,0);
    assert.ok(!page.url().includes('code='));
    await click('Sign out');
    await button('Sign in with Google').waitFor();
    await click('Close');
    await page.goto(H.APP_URL);
    await H.toMatchCard(page);
    await page.click('#msAddGuestBtn');
    await page.fill('.ms-player-input','Alex');
    await page.click('#msRegisterPlayerBtn');
    await page.waitForSelector('#sqAccount canvas');
    assert.ok(await page.locator('#addPlayerModal').isHidden());
    assert.equal(await page.locator('#sqAccount input').count(),0);
    await click('Close');
    assert.equal(await page.inputValue('.ms-player-input'),'Alex');
    await page.click('#msAddGuestBtn');
    await page.locator('.ms-player-input').last().fill('Jordan');
    await page.keyboard.press('Enter');
    await capture('manual');
    assert.ok(await page.isEnabled('#startMatchBtn'));
    await page.click('#msRegisterPlayerBtn');
    await page.waitForSelector('#sqAccount canvas');
    assert.equal(selected,2);
    const phone=await ctx.newPage();
    phone.setDefaultTimeout(10000);
    await phone.goto(H.PUBLIC_URL+'#sqJoin='+room);
    await phone.getByText(/Place 3 reserved/).waitFor();
    assert.equal(phone.url(),H.PUBLIC_URL);
    if (process.env.SQ_ACCOUNT_SHOTS) await phone.screenshot({path:process.env.SQ_ACCOUNT_SHOTS+'/phone.png'});
    // Two more scans arrive before the first phone completes signup.
    places.push({seat:4},{seat:5});
    await page.locator('#sqAccount').getByText(/5\/5/).waitFor();
    await capture('joined');
    // Simulate distinct device storage in a second intercepted tab.
    await phone.evaluate(()=>localStorage.removeItem('sq.join.v1'));
    const overflow=await ctx.newPage();
    await overflow.goto(H.PUBLIC_URL+'#sqJoin='+room);
    await overflow.getByText(/Game full/).waitFor({timeout:8000});
    assert.ok(await overflow.getByText('Sign in with Google').isVisible());
    await overflow.close();
    await click('Close');
    await page.waitForSelector('#sqAccount',{state:'detached'});
    assert.equal(await page.locator('#msPlayersList .filled').count(),5);
    assert.ok(await page.isDisabled('#msRegisterPlayerBtn'));
    await capture('waiting');
    assert.match(await page.innerText('#msMinHint'),/Practice/);
    await H.startMatch(page);
    await phone.getByText('Sign in with Google').click();
    await phone.getByText(/Registration complete/).waitFor().catch(async err=>{
      console.log(await phone.locator('#sqAccount').allTextContents());throw err;
    });
    await page.locator('#liveV2Panel [aria-label="Casey"]').first().waitFor({timeout:12000});
    assert.equal(await page.locator('#liveV2Panel [aria-label="Casey"]').first().textContent(),'CA');
    assert.equal(sent,0);
    await capture('live');
    await phone.close();
    // Smaller Classic boards also support the optional name display. Check both
    // registration before the start and a late finish during play.
    await H.boot(page);
    await H.toMatchCard(page);
    await page.waitForSelector('#msPlayersList .filled');
    await page.click('#msRegisterPlayerBtn');
    await page.waitForSelector('#sqAccount canvas');
    assert.equal(selected,1);
    places.push({seat:2,profile:{id:randomUUID(),name:'Morgan'}},{seat:3});
    await click('Close');
    await page.waitForSelector('#sqAccount',{state:'detached'});
    assert.match(await page.locator('#msPlayersList').innerText(),/Morgan/i);
    assert.match(await page.locator('#msPlayersList').innerText(),/Player 3/i);
    await H.startMatch(page);
    places[1].profile={id:randomUUID(),name:'Taylor'};
    await page.locator('#liveV2Panel [aria-label="Taylor"]').first().waitFor({timeout:12000});
    await page.evaluate(()=>{
      localStorage.setItem('sq_livev3_test','1');
      window.__sqLiveV3Sync();
    });
    await page.locator('.v3-name').filter({hasText:/Taylor/i}).first().waitFor({timeout:5000});
    await capture('updated');
    assert.deepEqual(consoleErrs.filter(x=>!x.includes('400 (Bad Request)')),[]);
    console.log('PASS Google PKCE, no email code, unverified account denied, reload, logout, registration, QR reservations, overflow, live 3/5-player labels, guest fast start, PIN claim, reload, unlink, scores, 3 rosters, removal, admin isolation, mobile fit');
  } catch (e) {
    console.log(await page.locator('#sqAccount').allTextContents(),consoleErrs.slice(-5));
    console.log((await H.domSnapshot(page)).buttons.slice(0,14).map(x=>x.id)); throw e;
  } finally { await browser.close(); }
})();
