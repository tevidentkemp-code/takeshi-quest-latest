// Real Studio UI and Supabase SDK with isolated synthetic provider responses.
const H=require('./harness');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
(async()=>{
  const {browser,ctx,page,consoleErrs}=await H.launch(undefined,{emptyCloudReads:true});
  page.setDefaultTimeout(14000);
  await ctx.route("**/sounds/23923970-voldemort-laugh*",route=>route.fulfill({status:204}));
  const user={id:randomUUID(),email:'new@example.test',email_confirmed_at:new Date().toISOString(),is_anonymous:false};
  const jwt=['{}',JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}),'fixture']
    .map(s=>Buffer.from(s).toString('base64url')).join('.');
  const session={user,access_token:jwt,refresh_token:'fixture',token_type:'bearer',expires_in:3600};
  let authorised=false,redirects=0;
  const screenshot=async name=>{if(process.env.SQ_ACCOUNT_SHOTS) await page.screenshot({path:process.env.SQ_ACCOUNT_SHOTS+'/'+name+'.png'});};
  const frame=page.frameLocator('#sqSetup');
  const admin=page.locator('#sqAdminSignInOverlay');
  const google=admin.getByText('Sign in with Google');
  try{
    await page.emulateMedia({reducedMotion:'reduce'});
    await ctx.route('**/auth/v1/**',async route=>{
      const req=route.request(),url=new URL(req.url());
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':req.headers()['access-control-request-headers']||'*'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
      const op=url.pathname.split('/').pop();
      if(op==='authorize'){
        assert.equal(url.searchParams.get('provider'),'google');
        assert.equal(url.searchParams.get('code_challenge_method'),'s256');
        const target=H.PUBLIC_URL+(redirects++===0?'?sqLogin=1':'?sqAdminLogin=1');
        assert.equal(url.searchParams.get('redirect_to'),target);
        return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(target+'&code=fixture')+')</script>'});
      }
      if(op==='token')assert.ok(req.postDataJSON().code_verifier);
      assert.ok(['user','logout','token'].includes(op));
      return route.fulfill({headers,json:op==='user'?user:op==='token'?session:{}});
    });
    await ctx.exposeFunction('enrolled',()=>authorised);
    await ctx.addInitScript(()=>{
      const base=window.fetch;
      window.fetch=async(url,options)=>{
        if(url===window.SQ_SECURITY_CONFIG?.endpoint){
          const {action,body}=JSON.parse(options.body);
          if(action==='admin_action' && body.operation==='status'){
            if(!options.headers.Authorization || !await window.enrolled()) return Response.json({ok:false,code:'permission_denied'},{status:403});
            return Response.json({ok:true});
          }
          if(action==='link_status'||action==='link_choices')return Response.json({ok:true,items:[],profile:null});
        }
        return base(url,options);
      };
    });
    const visits=[];
    page.on('request',req=>{
      if(req.url().includes('/app_logons') || /"action"\s*:\s*"visit"/.test(req.postData()||'')) visits.push(req.method());
    });
    await page.goto(H.PUBLIC_URL);
    await frame.getByRole('button',{name:'Player Hub'}).click();
    const hub=page.locator('#sqAccount');
    const fits=async panel=>{
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await panel.evaluate(el=>{
        const rect=el.getBoundingClientRect();
        return rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight &&
          el.scrollWidth<=el.clientWidth && [...el.querySelectorAll('button,input')].every(b=>{
            const r=b.getBoundingClientRect();
            return !r.width || (r.width>=44 && r.height>=44 && r.left>=rect.left && r.right<=rect.right);
          });
      }), 'Account sheet fits and has accessible touch targets');
    };
    for(const width of [320,390]){
      await page.setViewportSize({width,height:width===320 ? 568 : 844});
      await fits(hub);
      assert.ok(await hub.evaluate(el=>el.clientHeight<=el.firstElementChild.offsetHeight+1),'Hub fits its contents');
    }
    assert.deepEqual(await hub.locator('section button').allTextContents(),['Sign in with Google']);
    assert.equal(await hub.getByRole('link',{name:'Privacy policy'}).getAttribute('href'),'./privacy/');
    assert.equal(await page.evaluate(()=>localStorage.getItem('sq_device_id')||localStorage.getItem('sq_daily_logons')),null);
    await hub.getByText('Sign in with Google').click();
    await page.locator('#sqAccount').getByText('Create new player',{exact:true}).waitFor();
    await fits(hub);
    await screenshot('studio-choose');
    await hub.getByText('Link existing player').click();
    await hub.getByText(/No unlinked profiles/).waitFor();
    await hub.getByRole('button',{name:'Back'}).click();
    await hub.getByText('Create new player',{exact:true}).click();
    await page.waitForSelector('#addPlayerModal:not(.hidden)');
    await page.getByText('Names and scores are public',{exact:false}).waitFor();
    await page.locator('#newPlayerFirst').fill('Taylor');
    await screenshot('studio-player');
    await page.locator('#npCloseBtn').click();
    const player=await page.evaluate(()=>localStorage.getItem('sq.player.auth.v1'));
    assert.ok(player);
    await frame.getByRole('button',{name:'Admin',exact:true}).click();
    await google.waitFor();
    assert.ok(await admin.locator('#sqAdminEmail').isHidden());
    await fits(admin.locator('.modal'));
    await screenshot('admin');
    await admin.getByText('Use admin password').click();
    assert.ok(await admin.locator('#sqAdminEmail').isVisible());
    await fits(admin.locator('.modal'));
    assert.equal(await admin.getByRole('link',{name:'Privacy policy'}).getAttribute('href'),'./privacy/');
    await screenshot('admin-password');
    await admin.getByText('Cancel').click();
    await frame.getByRole('button',{name:'Admin',exact:true}).click();
    await google.click();
    await admin.getByText(/Admin access could not be verified/).waitFor();
    assert.ok(await page.locator('#adminHubModal').isHidden());
    authorised=true;
    await google.click();
    await page.waitForSelector('#adminHubModal:not(.hidden)');
    await screenshot('admin-hub');
    await page.setViewportSize({width:320,height:568});
    assert.ok(await page.locator('#adminHubModal .menu-row-text').evaluateAll(labels=>
      labels.length>0 && labels.every(l=>l.scrollWidth<=l.clientWidth+1)), 'Admin labels wrap on narrow screens');
    assert.equal(await page.evaluate(()=>localStorage.getItem('sq.player.auth.v1')),player);
    assert.ok(await page.evaluate(()=>!!localStorage.getItem('sq.admin.auth.v1')));
    assert.equal(redirects,3);
    assert.deepEqual(visits,[]);
    assert.ok(await page.locator('#dataUniqueLogonsBtn').isDisabled());
    assert.ok(await page.locator('#dataUniqueLogonsBtn').isHidden());
    assert.equal(page.url(),H.PUBLIC_URL);
    assert.deepEqual(consoleErrs,[]);
    console.log('PASS Studio registration, separate Google admin redirect, recovery, denied and enrolled access, unchanged player session');
  }catch(error){console.error(consoleErrs.slice(-4),await admin.allTextContents(),page.url());throw error;}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
