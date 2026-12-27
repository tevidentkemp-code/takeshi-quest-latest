const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const H=require('./harness');
// WebKit's native stability check and scroll took 8.88s in CI before input.
// Allow 15s for native clicks only; readiness and full-flow deadlines stay fixed.
const nativeClickOptions=process.env.SQ_BROWSER==='webkit'?{timeout:15000}:undefined;

(async()=>{
  const {browser,ctx,page,consoleErrs}=await H.launch({width:1440,height:810},{emptyCloudReads:true});
  const out=process.env.SQ_SCREENSHOTS||path.join(__dirname,'../../qa-artifacts/tv');
  try{
    await H.boot(page);
    await H.toMatchCard(page);
    await H.addGuests(page,['ALPHA','BETA']);
    await H.startMatch(page,3);
    await page.evaluate(()=>{
      window.__v2PBWRSnapshot={__ts:Date.now(),wrByRound:new Map([['10',30]]),
        pbByBucket:new Map([['alpha',new Map([['10',20]])]])};
      window.__sqOpenGameMenu106();
    });
    await page.locator('.sq-menu106-bd').getByText(/TV Mode/i).first().click(nativeClickOptions);
    const tv=page.frameLocator('#sqTvModeOverlay iframe');
    const key=label=>tv.locator('[data-dart="'+label+'"]');
    await key('Double').waitFor();
    assert.equal(await tv.locator('.round-table tbody tr').count(),2);
    assert.equal(await tv.locator('.hit-tile').count(),3);
    const view=page.frames().find(f=>f.url().includes('/assets/tv/arcade.html'));
    assert.deepEqual(await view.evaluate(()=>[state.records.world[0],state.records.world[1],
      ...state.records.personal.map(row=>row[0])]),[30,null,null,null]);
    const currentName=()=>page.evaluate(()=>getPlayerName(state.currentPlayer).toUpperCase());
    const names=await tv.locator('.round-table .name').allTextContents();
    assert.deepEqual(names.map(n=>n.toUpperCase()),await page.evaluate(()=>state.players.map((_,i)=>getPlayerName(i).toUpperCase())));
    const spectatorPage=ctx.waitForEvent('page');
    await page.locator('#sqTvWatch').click(nativeClickOptions);
    const watcher=await spectatorPage;
    await watcher.locator('.running-total').first().waitFor();
    assert.equal(await watcher.locator('.scorepad').count(),0);
    const settings=tv.getByRole('button',{name:'Settings'});
    assert.equal(await watcher.getByRole('button',{name:'Settings'}).count(),0);
    await settings.click(nativeClickOptions);
    const menu=page.locator('.sq-menu106-bd');
    await menu.getByText('Match Display',{exact:true}).click(nativeClickOptions);
    await menu.getByRole('button',{name:'Back'}).click(nativeClickOptions);
    await menu.locator('.sq-menu106-close').click(nativeClickOptions);
    await page.waitForFunction(()=>document.querySelector('#sqTvModeOverlay iframe').contentDocument.activeElement?.classList.contains('tv-settings'));
    assert.equal(await tv.getByRole('button',{name:/Miss ×/}).count(),0);
    await tv.getByRole('button',{name:'Skip Go'}).click(nativeClickOptions);
    assert.equal(await page.evaluate(()=>state.history.at(-1)?.type),'absenceSkip');
    await tv.getByRole('button',{name:'Undo'}).click(nativeClickOptions);
    assert.equal(await page.evaluate(()=>state.history.length),0);
    await key('Double').click(nativeClickOptions);
    await watcher.getByText('D10',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>state.history.length),1);
    assert.equal(await tv.locator('.running-total').first().textContent(),'20');
    await watcher.reload();
    await watcher.getByText('D10',{exact:true}).waitFor();
    await tv.locator('[data-action="undo"]').click(nativeClickOptions);
    await page.waitForFunction(()=>state.history.length===0);
    await watcher.waitForFunction(()=>document.querySelector('.running-total')?.textContent==='0');
    const miss=key('Miss');
    const box=await miss.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.waitForFunction(()=>state.history.at(-1)?.throw?.bounceOut===true);
    await page.mouse.up();
    assert.equal(await page.evaluate(()=>state.history.length),1);
    await miss.click(nativeClickOptions);
    await page.waitForFunction(()=>state.history.length===2);
    await tv.locator('[data-action="skip"]').click(nativeClickOptions);
    await page.waitForFunction(()=>state.history.length===3);
    assert.equal((await tv.locator('.thrower-identity:not(.departing-name) h2').textContent()).toUpperCase(),await currentName());
    fs.mkdirSync(out,{recursive:true});
    await page.screenshot({path:path.join(out,'arcade-scoreboard.png')});
    const game=()=>page.evaluate(()=>JSON.stringify([state.score,state.history,state.currentPlayer,state.currentRound,state.currentDart]));
    const before=await game();
    await page.locator('#sqTvExit').click(nativeClickOptions);
    await watcher.getByText('Waiting for the scorer to reopen TV mode').waitFor();
    assert.equal(before,await game());
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>window.__sqTvModeToggle(true));
    await key('Single').waitFor();
    await page.evaluate(()=>{for(let n=0;n<85&&state.currentRound<10;n++)recordThrow({kind:'Miss'});});
    await tv.getByRole('button',{name:'Skip Go'}).click(nativeClickOptions);
    await page.evaluate(()=>{for(let n=0;n<3;n++)recordThrow({kind:'Miss'});});
    await key('Single').click(nativeClickOptions);
    assert.deepEqual(await page.evaluate(()=>[state.history.at(-1).round,state.history.at(-1).throw.points]),[10,20]);
    await tv.getByRole('button',{name:'Undo'}).click(nativeClickOptions);
    for (const [round,label,points] of [[11,'D16',32],[12,'T4',12],[13,'Inner 50',50]]) {
      await page.evaluate(r=>{
        for (let n=0;n<90 && !state.finished && state.currentRound<r;n++) recordThrow({kind:'Miss'});
      },round);
      await key(label).click(nativeClickOptions);
      assert.equal(await page.evaluate(()=>state.history.at(-1).throw.points),points);
      await tv.locator('[data-action="undo"]').click(nativeClickOptions);
      assert.equal(await page.evaluate(()=>state.currentDart),0);
    }
    assert.equal(await tv.locator('#screen').getAttribute('data-motion'),'off');
    const finalHistory=await page.evaluate(()=>{
      for(let n=0;n<90&&!state.finished;n++){
        if(state.currentRound===13&&state.currentPlayer===1&&state.currentDart===2)break;
        recordThrow({kind:'Miss'});
      }
      return state.history.length;
    });
    // A new Classic board resolves a level finish by countback. With no
    // scoring darts the scheduled Bull order is the final tie-breaker.
    assert.equal(await page.evaluate(()=>state.__sqClassicCountback),13);
    const result=action=>page.locator('#sqPostGame [data-do="'+action+'"]:visible');
    const countbackFrame=async()=>{
      await watcher.getByRole('heading',{name:'Game winner',exact:true}).waitFor();
      assert.equal(await watcher.locator('.centre-head h2').getAttribute('data-game-winner'),'0');
      assert.equal(await watcher.locator('.centre-head .sub').textContent(),'Countback · Bull order');
      assert.equal((await watcher.locator('.target-word.victor').textContent()).toUpperCase(),names[0].toUpperCase());
      assert.equal(await watcher.locator('.scorepad').count(),0);
    };
    await key('Miss').click(nativeClickOptions);
    await page.locator('#sqMiniWin .impact').waitFor();
    assert.equal(await page.getByRole('dialog',{name:'Draw decider shootout'}).count(),0);
    assert.match(await page.locator('#sqMiniWin .miniCopy').innerText(),/countback/i);
    assert.deepEqual(await page.evaluate(()=>[state.finished,state.history.length,state._decider?.winner,
      state._decider?.criterion,state.gameAwarded,!!state.__sqCompletionSnapshot]),[true,finalHistory+1,0,'Bull order',false,false]);
    await countbackFrame();
    await watcher.reload();
    await countbackFrame();
    await result('complete').click(nativeClickOptions);
    await result('cancel').click(nativeClickOptions);
    await result('undo').click(nativeClickOptions);
    await key('Inner 50').waitFor();
    await watcher.locator('.thrower-identity:not(.departing-name) h2').waitFor();
    assert.deepEqual(await page.evaluate(()=>[state.history.length,state.currentRound,state.currentDart,state._decider]),
      [finalHistory,13,2,null]);
    await key('Miss').click(nativeClickOptions);
    await countbackFrame();
    await H.finishGame(page);
    assert.deepEqual(await page.evaluate(()=>[state.match.wins,state.match.history.length,
      state.match.history[0].countback.winner,state.match.history[0].countback.criterion,
      state.match.history[0].game_id===state.__sqAcceptedGameReceipt.game_id]),[[1,0],1,0,'Bull order',true]);
    console.log('PASS Classic TV countback, spectator reload, cancel, Undo, rethrow and accepted leaderboard');

    // Model a board started before v13. Existing shootouts keep their
    // scorer, reconnect and correction paths, even after a modern result.
    await result('nextGame').click(nativeClickOptions);
    await page.waitForFunction(()=>document.body.dataset.page==='game'&&!state.finished&&SQ_GAMEPLAY.canThrow());
    await page.locator('#gameLoadOverlay').waitFor({state:'hidden'});
    await page.evaluate(()=>{
      delete state.__sqClassicCountback;
      for(let i=0;i<83;i++)recordThrow({kind:'Miss'});
      window.__sqTvModeToggle(true);
    });
    await key('Miss').click(nativeClickOptions);
    await page.getByRole('dialog',{name:'Draw decider shootout'}).waitFor();
    await watcher.getByRole('heading',{name:'Tied for first'}).waitFor();
    await watcher.reload();
    await watcher.getByRole('heading',{name:'Tied for first'}).waitFor();
    await page.getByRole('button',{name:'Close decider'}).click(nativeClickOptions);
    await page.getByRole('button',{name:'Undo final dart'}).click(nativeClickOptions);
    await key('Inner 50').waitFor();
    assert.deepEqual(await page.evaluate(()=>[state.history.length,state.currentRound,state.currentDart]),[83,13,2]);
    await key('Inner 50').click(nativeClickOptions);
    await watcher.getByRole('heading',{name:'Game winner'}).waitFor();
    assert.equal(await watcher.locator('.running-total').first().textContent(),'50');
    assert.deepEqual(consoleErrs.filter(x=>x.startsWith('pageerror:')),[]);
    console.log('PASS game menu, real throw, spectator refresh, Undo, bounce-out, Miss, handover, special rounds, reduced motion, tied finish and spectator reconnect');
  }catch(error){
    fs.mkdirSync(out,{recursive:true});
    const diagnostic=await page.evaluate(()=>{
      const describe=el=>{
        if(!el)return null;
        if(!(el instanceof Element))return {type:String(el)};
        const style=getComputedStyle(el),rect=el.getBoundingClientRect();
        const centre={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        const hit=document.elementFromPoint(centre.x,centre.y);
        return {tag:el.tagName,id:el.id,class:el.className,text:el.textContent?.slice(0,500),connected:el.isConnected,disabled:el.disabled,
          hidden:el.hidden,inert:el.inert,rect:rect.toJSON(),scroll:{top:el.scrollTop,left:el.scrollLeft,width:el.scrollWidth,height:el.scrollHeight,clientWidth:el.clientWidth,clientHeight:el.clientHeight},
          style:{display:style.display,visibility:style.visibility,opacity:style.opacity,position:style.position,overflow:style.overflow,transform:style.transform,animation:style.animationName},
          hitAtCentre:hit?{tag:hit.tagName,id:hit.id,class:hit.className,text:hit.textContent?.slice(0,160),within:el.contains(hit)}:null};
      };
      const menu=document.querySelector('.sq-menu106-bd');
      return {url:location.href,page:document.body.dataset.page,ready:document.readyState,visibility:document.visibilityState,hidden:document.hidden,
        viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY,visual:window.visualViewport?{width:visualViewport.width,height:visualViewport.height,offsetTop:visualViewport.offsetTop,offsetLeft:visualViewport.offsetLeft,scale:visualViewport.scale}:null},
        focus:describe(document.activeElement),body:describe(document.body),menu:describe(menu),menuHtml:menu?.outerHTML,
        menuButtons:[...document.querySelectorAll('.sq-menu106-bd button')].map(describe),
        tvLabelMatches:[...document.querySelectorAll('.sq-menu106-bd *')].filter(el=>/TV Mode/i.test(el.textContent||'')&&!el.children.length).map(el=>{
          const ancestors=[];for(let parent=el.parentElement;parent&&ancestors.length<10;parent=parent.parentElement)ancestors.push(describe(parent));
          return {target:describe(el),parentButton:describe(el.closest('button')),ancestors};
        }),
        animations:document.getAnimations().map(a=>({name:a.animationName||null,state:a.playState,pending:a.pending,start:a.startTime,time:a.currentTime,
          target:describe(a.effect?.target),timing:a.effect?.getTiming()})),
        game:typeof state==='undefined'?null:{round:state.currentRound,player:state.currentPlayer,dart:state.currentDart,history:state.history.length,
          finished:state.finished,preparing:state.__sqSecurityPreparing,blocked:window.__sqSecurityInputBlocked},
        frames:[...document.querySelectorAll('iframe')].map(el=>({src:el.src,...describe(el)}))};
    }).catch(captureError=>({captureError:String(captureError)}));
    const evidence={browser:process.env.SQ_BROWSER||'chromium',error:String(error),console:consoleErrs,diagnostic};
    fs.writeFileSync(path.join(out,'tv-mode-failure.json'),JSON.stringify(evidence,null,2));
    console.error('SC037 failure diagnostic '+JSON.stringify(evidence));
    await page.screenshot({path:path.join(out,'tv-mode-failure.png'),fullPage:true}).catch(()=>{});
    throw error;
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
