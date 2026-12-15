// Real Studio UI and Supabase SDK with isolated synthetic provider responses.
const H=require('./harness');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
(async()=>{
  const {browser,ctx,page,consoleErrs}=await H.launch(undefined,{emptyCloudReads:true,firstVisit:true});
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
    let pending=false,linked=false;
    await ctx.exposeFunction('accountCommand',({action,body})=>{
      const profile={id:'592509f3-9308-40b4-8d64-8927aa698ce1',name:'Taylor',avatar_id:1};
      if(action==='link_status')return {ok:true,pending,profile:linked?profile:null};
      if(action==='link_choices')return {ok:true,items:[profile]};
      if(action==='create_player'){pending=true;return {ok:true,pending:true,id:profile.id};}
      if(action==='link_claim'){linked=body.pin==='4321';return {ok:true,linked};}
      if(action==='admin_action'&&body.operation==='portrait_list')return {ok:true,portraits:[],access:{}};
      if(action==='admin_action'&&body.operation==='applications')return {ok:true,items:[{id:profile.id,email:'test@example.test',host:'Lee',requested:new Date().toISOString(),name:'Quinn'}]};
      if(action==='admin_action'&&body.operation==='review_application')return {ok:true,decision:body.decision};
      return null;
    });
    await ctx.addInitScript(()=>{
      const base=window.fetch;
      window.fetch=async(url,options)=>{
        if(url===window.SQ_SECURITY_CONFIG?.endpoint){
          const {action,body}=JSON.parse(options.body);
          if(action==='admin_action' && body.operation==='status'){
            if(!options.headers.Authorization || !await window.enrolled()) return Response.json({ok:false,code:'permission_denied'},{status:403});
            return Response.json({ok:true});
          }
          const result=await window.accountCommand({action,body});if(result)return Response.json(result);
        }
        return base(url,options);
      };
    });
    const visits=[],reads=[];
    page.on('request',req=>{
      if(req.url().includes('/rest/v1/')&&req.method()==='GET')reads.push(req.headers().authorization==='Bearer '+jwt);
      if(req.url().includes('/app_logons') || /"action"\s*:\s*"visit"/.test(req.postData()||'')) visits.push(req.method());
    });
    await page.goto(H.PUBLIC_URL);
    const gate=page.locator('#sqOpening');
    await gate.locator('[data-choice=register]').click();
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
    await page.locator('#newPlayerFirst').fill('Taylor');
    await screenshot('registration');
    await page.locator('#savePlayerBtn').click();
    await hub.getByText('Awaiting approval').waitFor();
    assert(pending);
    assert.deepEqual(reads,[]);
    await hub.locator('.sq-close').click();
    await gate.locator('.sq-play').click();
    await hub.getByText('Awaiting approval').waitFor();
    await hub.locator('.sq-close').click();
    pending=false;
    await page.reload();
    await gate.locator('.sq-play').click();
    await hub.locator('select').selectOption({label:'Taylor'});
    const pin=hub.getByLabel('Player PIN');
    await pin.fill('0000');
    await hub.getByRole('button',{name:'Link player'}).click();
    await hub.getByText(/PIN incorrect/).waitFor();
    await screenshot('pin');
    await pin.fill('4321');
    await hub.getByRole('button',{name:'Link player'}).click();
    await gate.waitFor({state:'detached'});
    await page.reload();
    await gate.getByText('Continue as Taylor',{exact:false}).click();
    await gate.waitFor({state:'detached'});
    const player=await page.evaluate(()=>localStorage.getItem('sq.player.auth.v1'));
    assert.ok(player);
    await page.waitForResponse(r=>r.url().includes('/rest/v1/'),{timeout:3000}).catch(()=>{});
    assert.ok(reads.length>0&&reads.every(Boolean),'Roster and game reads carry the signed-in player token');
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
    await page.locator('[data-review-players]').click();
    await hub.getByText('Quinn').click();
    await hub.getByText('Invited by Lee').waitFor();
    await screenshot('application');
    await hub.getByRole('switch').click();
    await hub.getByRole('button',{name:'Private 3',exact:true}).click();
    await hub.getByText('Approve',{exact:true}).click();
    await hub.getByText('Confirm approval').click();
    await hub.getByText('Quinn').waitFor();
    await hub.locator('.sq-close').click();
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
  }catch(error){await screenshot('login-fail');console.log(await page.evaluate(()=>[SQ_ENTRY.adminReturn,SQ_ENTRY.active,!!localStorage.getItem('sq.player.auth.v1'),document.querySelector('.sq-play')?.textContent,!!document.querySelector('#sqAccount')])) ;console.error(consoleErrs.slice(-4),await admin.allTextContents(),page.url());throw error;}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
