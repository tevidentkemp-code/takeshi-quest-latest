const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const url=process.env.SQ_APP_URL||'http://127.0.0.1:8241/index.html';
(async()=>{
 const browser=await (process.env.SQ_BROWSER==='webkit'?webkit:chromium).launch();
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const requests=[],errors=[];
 p.on('pageerror',e=>errors.push(e.message.slice(0,90)));
 p.on('request',r=>{const t=new URL(r.url());if(t.hostname.endsWith('.supabase.co'))requests.push(t.pathname)});
 await p.route('**/*.supabase.co/**',route=>route.abort());
 p.setDefaultTimeout(10000);
 const shot=name=>p.screenshot({path:'qa-artifacts/entry/'+name+'.png'});
 try{
 await p.goto(url,{waitUntil:'domcontentloaded'});
 await p.locator('#sqOpening .sq-skip').click();
 await p.keyboard.press('Escape');
 const gate=p.locator('#sqOpening');
 await gate.locator('.sq-play').waitFor();
 assert.deepEqual(await gate.locator('.sq-choices button').allTextContents(),['LOG IN','GUEST','REGISTER']);
 await shot('start');
 await gate.getByText('GUEST',{exact:true}).click();
 await p.waitForFunction(()=>window.SQ_ENTRY?.guest);
 const frame=p.frameLocator('#sqSetup');
 const action=a=>frame.locator('[data-action="'+a+'"]');
 await frame.getByRole('button',{name:'Exit game'}).waitFor();
 assert.equal(await frame.getByRole('button',{name:/Player Hub|League|Stats/}).count(),0);
 await shot('home');
 await frame.locator('#startGameBtn').click();
 await frame.locator('[data-pick=classic]').click();
 await action('row0').waitFor();
 assert.equal(await action('profile').count(),0);
 for(let i of [0,1]){
   await action('row'+i).click();
   assert.equal(await action('saved').count(),0);
   await frame.locator('#guestname').fill(['Alex','Sam'][i]);
   await frame.getByRole('dialog').getByRole('button',{name:'SAVE'}).click();
 }
 await shot('roster');
 await action('length').click();
 await action('order').click();
 await action('start').click();
 await p.waitForFunction(()=>document.body.dataset.page==='game'&&window.SQ_GAMEPLAY.canThrow()&&document.getElementById('gameLoadOverlay').classList.contains('sq-hide'),null,{timeout:25000});
 await p.evaluate(()=>document.querySelector('.sq-throw-order-skip')?.click());
 await p.waitForFunction(()=>!window.__sqInitialOrderApplying&&!window.__sqThrowOrderRevealPending);
 await p.evaluate(()=>recordThrow({kind:'S'}));
 assert.equal(await p.evaluate(()=>state.history.length),1);
 const local=await p.evaluate(async()=>{
   const receipt=await window.SQ_GAMEPLAY.completeCurrentGame();
   const retry=await window.SQ_GAMEPLAY.completeCurrentGame();
   return receipt?.local===true&&receipt.game_id===retry.game_id;
 });
 assert.equal(local,true,'Guest completion and retries stay local');
 assert.deepEqual(requests,[]);
 assert.deepEqual(errors,[]);
 await p.reload({waitUntil:'domcontentloaded'});
 await gate.locator('.sq-play').waitFor();
 await gate.getByText('GUEST',{exact:true}).click();
 await frame.getByRole('button',{name:'Exit game'}).click();
 await gate.locator('.sq-play').waitFor();
 assert.deepEqual(requests,[]);
 assert.equal(await p.evaluate(()=>localStorage.getItem('shateki_players')),null);
 console.log('PASS opening, Skip, Escape, guest-only slots, game, reload, exit and zero cloud calls');
 }catch(e){await shot('failure');console.log(errors.slice(0,6),requests.slice(0,4));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
