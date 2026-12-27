import {gameWin,playGameWin,warmFlight} from './game-win.mjs'
import {presentation} from './presentation.mjs'
import {results,btn} from './results.mjs'
import {recordFlagsFromSnapshot} from '../postgame-flow.mjs'
import {rewardsPage,inspectAward,animateRewards} from './rewards.mjs'
import {mountStage} from './stage.mjs'

const rewardModes=['xp','achievements','rewards']
let active
const media=matchMedia('(prefers-reduced-motion: reduce)')


function eligible(st,preparing=false) {
  const m=st.match
  // A restored pre-countback tie owns its existing completion dialog,
  // including its final Close → Finish Game handoff.
  if(st._decider && !st._decider.criterion)return false
  if(!m || !st.players?.length || (!preparing&&!st.finished) || st.players.length>5) return false
  if(m.tournament || m.tournamentType || m.tournamentMatch || m.tournamentSize ||
    st.__sqTournamentDraft || st.__sqTournamentActive || window.__sqIsVsShadowRuntime?.())return false
  if([m.mode,m.practiceType,m.gameFormat,st.gameMode,st.mode,st.practiceType].some(x=>/shadow|training|tournament/i.test(x)))return false
  return st.__sqClassicCountback===13 || !!st.__sqGameControl
}

function open(st,{saveGame,undoDart,unranked,current,accepted=false}){
  if(!eligible(st))return false
  if(active?.current())return true
  active?.dispose()
  const model=results(st, unranked==='TURBO'?'Turbo':unranked?'Practice':'Classic')
  if(model.win<0)return false
  const {names,win,finish}=model
  const token=st.__gameToken,gameId=st.__sqGameControl?.game_id
  const frozen=()=>!!(st.__sqCompletionSnapshot || st.__sqAcceptedGameReceipt || st.gameAwarded)
  const registered=st.players.map(p=>p.type!=='guest' && !!window.SQ_GAMEPLAY?.playerId(p))
  const hasXP=!unranked && !accepted && registered.some(Boolean)
  const host=document.createElement('div')
  host.id='sqPostGame'
  // Keep the final board visible behind the decision and hide the old scoring pad.
  const cover=document.createElement('style')
  cover.textContent='body:has(#sqPostGame) #padBar{visibility:hidden!important}'
  host.append(cover)
  const root=host.attachShadow({mode:'open'})
  root.innerHTML=`<style>${presentation}</style>
    <dialog class="shell" aria-label="Game results">
    <main><header><i>Shateki <em>Quest</em></i><small>Game ${model.gameNo} · Final</small></header><div id="scene"></div></main>
    </dialog><dialog class="details" aria-label="Achievement details"></dialog>
    <dialog id="sqConfirm" aria-labelledby="question" aria-describedby="consequence">
      <h2 id="question">Are you sure?</h2>
      <p id="consequence">This will complete the ${finish?'match':'game'}.</p>
      <footer>${btn('cancel','No','','autofocus')}${btn('confirm','Yes','primary')}</footer>
    </dialog>`
  const shell=root.querySelector('.shell'), main=root.querySelector('main'), scene=root.getElementById('scene')
  main.style.setProperty('--players',String(names.length))
  const details=root.querySelector('.details'),confirm=root.getElementById('sqConfirm')
  const lifetime=new AbortController(),options={signal:lifetime.signal}
  const valid=()=>current()===st && st.__gameToken===token && host.isConnected
  let mode,from,stage,cancelWin,projection,loading=false,rows,expired=false,stageReturn,selected=hasXP&&!registered[win]?registered.indexOf(true):win,cancelXP
  let sound=window.__sqV3SoundOn?.() ?? false, soundContext
  const seen=new Set()
  function stop(){
    cancelWin?.();cancelWin=null
    stage?.stop();stage=null
    cancelXP?.();cancelXP=null
  }
  const routeObserver=new MutationObserver(()=>{
    if(!valid() || !st.finished || !['leaderboard','game'].includes(document.body.dataset.page))dispose()
  })
  function dispose(){
    stop()
    routeObserver.disconnect()
    lifetime.abort()
    soundContext?.close().catch(()=>{})
    confirm.close();details.close();shell.close();host.remove()
    if(active?.dispose===dispose)active=null
  }
  function tick(high=false){
    if(!sound||document.hidden)return
    try{
      soundContext??=new AudioContext()
      const ctx=soundContext,osc=ctx.createOscillator(),v=ctx.createGain(),at=ctx.currentTime
      osc.frequency.value=high?1080:680
      v.gain.setValueAtTime(.03,at);v.gain.exponentialRampToValueAtTime(.0001,at+(high?.28:.055))
      osc.connect(v).connect(ctx.destination);osc.start(at);osc.stop(at+.31)
    }catch{}
  }
  function records(){
    const bestRows=rows?.[0]?.bestRows
    if(!bestRows)return
    for (const el of scene.querySelectorAll('[data-record]')){
      const i=Number(el.dataset.record)
      if(!registered[i])continue
      const flags=recordFlagsFromSnapshot(bestRows,st.players[i],model.current.scores[i],model.current.scores[win])
      el.textContent=[flags.pb?'PB':'',flags.wr?'WR':''].filter(Boolean).join(' · ')
    }
  }
  function render(next,markup,cls,focus='h1'){
    stop()
    mode=next
    host.dataset.screen=next
    shell.classList.toggle('mini',next==='mini')
    main.classList.toggle('theatre',next==='stage'||next==='mini')
    scene.className=cls
    scene.innerHTML=markup
    model.decorate(scene)
    scene.querySelector(focus)?.focus({preventScroll:true})
  }
  const last=()=>finish?btn('winner','Match winner ›','primary'):btn('standings','Leaderboard ›','primary')
  let warmedStage=false
  function mini(animate=false){
    render('mini',gameWin(model),'liveResult','#sqMiniWin')
    cancelWin=playGameWin(scene.querySelector('#sqMiniWin'),animate,()=>{
      if(sound && !document.hidden && window.__sqV3Audio?.state==='running'){
        window.__sqV3Beep?.(1080,.28,'sine',.03)
      }
    })
  }
  function review(){
    render('review',model.scorecard(true,btn('scorecard','‹ Back','primary')),'result')
  }
  function result(rounds=false){
    if(!st.gameAwarded)return
    const controls=btn('scorecard',rounds?'‹ Scorecard':'Round scores')+
      (hasXP?btn('xp','View XP ›','primary'):last())
    const fresh=mode==='saving' && !media.matches
    render(rounds?'rounds':'result',model.scorecard(rounds,controls),fresh?'result reveal':'result')
    records()
    // Give the short game win priority over the much larger match movie.
    if(finish && !media.matches && !warmedStage){
      warmedStage=true
      const video=document.createElement('video')
      video.preload='auto';video.muted=true;video.playsInline=true;video.src='./assets/finish/victory.mp4'
      lifetime.signal.addEventListener('abort',()=>{video.removeAttribute('src');video.load()},{once:true})
    }
  }
  function rewards(next,refocus=false){
    const key=next+selected, fresh=rows && !media.matches && !seen.has(key)
    const html=rewardsPage({mode:next,selected,names,rows,sound,expired,next:last()})
    render(next,html,'post '+next+(fresh?' fresh':''),refocus?'[data-do="pick'+selected+'"]':'h1')
    if(fresh){
      seen.add(key)
      cancelXP=animateRewards(scene,next,rows.find(x=>x.index===selected),tick)
    }
  }
  function winner(replay){
    if(!finish)return
    if(mode!=='stage')stageReturn=mode
    render('stage','','arena')
    const {places}=model.standings()
    stage=mountStage({scene,btn,places,winner:places.find(p=>p.i===win),replay,
      backButton:stageReturn==='standings'?'':hasXP?btn('rewards','‹ Rewards'):btn('result','‹ Scorecard'),
      celebrate:(el,i)=>model.portrait(el,i,true),muted:!sound,reduce:media.matches,onAction:act})
  }
  function standings(){
    render('standings',model.leaderboard(),'after standings')
  }
  function issue(){
    render('error','<div class="quiet"><h1 tabindex="-1">Save pending</h1><p>Your board is still here. Retry to confirm the result.</p></div><footer>'+btn('scorecard','Round scores')+btn('retry','Retry save','primary')+'</footer>','after')
  }
  // Fetch projections against the pre-game baseline. Never count the new
  // result in its own XP or record history, even when Yes is tapped early.
  function prefetch(){
    const read=Promise.resolve().then(()=>window.__sqSc038StartXpPrefetch?.(st)).catch(()=>null)
    return new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),6500)
      const abandon=()=>{clearTimeout(timer);resolve(null)}
      lifetime.signal.addEventListener('abort',abandon,{once:true})
      read.then(data=>{
        lifetime.signal.removeEventListener('abort',abandon)
        clearTimeout(timer)
        resolve(data)
      })
    })
  }
  async function complete(){
    if(loading||!valid()||st.gameAwarded)return
    loading=true
    render('saving','<div class="quiet" role="status"><h1 tabindex="-1">Saving game…</h1></div>','after')
    try{
      if(projection){
        const data=await projection
        projection=null
        rows=Array.isArray(data)&&data.length===names.length?data.filter(r=>registered[r.index]):null
        expired=!rows
      }
      if(!valid()||!st.finished||st.__sqGameControl?.game_id!==gameId)return dispose()
      await saveGame()
      if(!valid())return
      if(!st.gameAwarded || !st.__sqAcceptedGameReceipt ||
        (gameId && st.__sqAcceptedGameReceipt.game_id!==gameId))return issue()
      window.dispatchEvent(new CustomEvent('sq:score-accepted',{detail:{
        gameWinner:win, matchWinner:finish && st.match.wins?.[win]>=Number(st.match.targetWins || 1) ? win : null
      }}))
      if(hasXP){
        window.__sqGcXpPrefetch=null
        window.__sqSc038XpPrefetch=null
        const xp=window.SQ_XP
        if(xp){
          xp._cache=null
          for(const p of st.players){
            for(const [field,key] of [['player_id',p.player_id || p.id],['name',p.name]]){
              if(!key)continue
              const cacheKey=field+':'+String(key).trim().toLowerCase()
              xp._oneCache?.delete(cacheKey)
              // A timed-out baseline read can still settle after the write.
              const pending=xp._oneInflight?.get(cacheKey)
              if(pending){
                xp._oneInflight.delete(cacheKey)
                pending.then(row=>{
                  if(xp._oneCache?.get(cacheKey)?.row===row)xp._oneCache.delete(cacheKey)
                },()=>{})
              }
            }
          }
        }
        if(window.SQ_ACH)window.SQ_ACH._cache={}
      }
      result()
    }catch(error){
      console.warn('[Finish] Completion handoff failed',error)
      if(valid())issue()
    }finally{loading=false}
  }
  // Let the existing match controls own AUTO rotation, re-cork, confirmation
  // and navigation. Their dialogs must appear above this presentation.
  function delegate(id){
    const button=document.getElementById(id)
    if(!st.gameAwarded || !button || button.disabled)return
    if(id==='nextGameBtn'){dispose();button.click();return}
    shell.close()
    shell.show()
    button.click()
    const observer=new MutationObserver(()=>{
      if(!valid()){observer.disconnect();return}
      if(document.body.dataset.page!=='leaderboard'){observer.disconnect();dispose();return}
      if(document.querySelector('.sq-endmatch-confirm-bd,.modal-backdrop:not(.hidden):not([hidden])'))return
      observer.disconnect()
      shell.close();shell.showModal()
      scene.querySelector('h1')?.focus()
    })
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']})
    lifetime.signal.addEventListener('abort',()=>observer.disconnect(),{once:true})
  }
  function act(action){
    if(!valid()||loading)return
    if(confirm.open){
      if(action==='cancel')confirm.close()
      if(action==='confirm'){
        confirm.close()
        if(mode==='mini'&&!frozen())complete()
      }
      return
    }
    if(action==='complete' && mode==='mini'&&!frozen()){
      confirm.showModal()
      confirm.querySelector('[data-do=cancel]').focus({preventScroll:true})
      return
    }
    if(action==='retry'&&mode==='error')return complete()
    if(action==='scorecard'){
      if(mode==='mini'||mode==='error'){from=mode;return review()}
      if(mode==='review')return from==='error'?issue():mini()
      return result(mode!=='rounds')
    }
    if(action==='undo'&&mode==='mini'&&!frozen()){
      undoDart()
      if(!st.finished)dispose()
      return
    }
    if(!st.gameAwarded)return
    if(action==='fx'){
      sound=!sound;window.__sqV3SetSound?.(sound)
      if(stage)stage.toggle(sound)
      else {
        const b=scene.querySelector('[data-do=fx]')
        b.textContent=sound?'Sound on':'Sound off'
        b.setAttribute('aria-pressed',String(sound))
        if(sound)tick(true)
      }
    }else if(action==='result')result()
    else if(action==='dismiss')details.close()
    else if(rewardModes.includes(action))rewards(action)
    else if(action.startsWith('pick')){selected=Number(action.slice(4));rewards(mode,true)}
    else if(action.startsWith('award'))inspectAward(details,rows.find(x=>x.index===selected),Number(action.slice(5)))
    else if(action==='winner'||action==='again'||action==='revisit')winner(true)
    else if(action==='skip')winner(false)
    else if(action==='standings')standings()
    else if(action==='history')render('history',model.history(),'after history')
    else if(action.startsWith('game-')){
      if(mode!=='detail')from=mode
      render('detail',model.history(Number(action.slice(5)),from),'after detail')
    }else if(action==='nextGame')delegate('nextGameBtn')
    else if(action==='endMatch')delegate('newMatchBtn')
    else if(action==='options')delegate('highScoresMenuBtnLB')
    else if(action==='stats')delegate('statsHubBtnFinal')
  }
  function back(){
    if(mode==='review'||mode==='rounds')return act('scorecard')
    if(mode==='stage')return act(stageReturn)
    if(mode==='detail')return act(from)
    if(mode==='history')return standings()
    if(mode==='rewards')return act('achievements')
    if(mode==='achievements')return act('xp')
    if(mode==='xp')result()
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button[data-do]')
    if(b && b.isConnected)act(b.dataset.do)
  },options)
  shell.addEventListener('cancel',e=>{e.preventDefault();back()},options)
  media.addEventListener('change',()=>{
    if(mode==='stage')winner(false)
    else if(mode==='mini'&&media.matches)mini()
    else if(rewardModes.includes(mode))rewards(mode)
  },options)
  document.addEventListener('visibilitychange',()=>{
    if(!valid())return dispose()
    if(mode==='stage'){if(document.hidden)stop();else winner(false)}
  },options)
  document.body.append(host)
  active={current:valid,dispose}
  routeObserver.observe(document.body,{attributes:true,attributeFilter:['data-page']})
  shell.showModal()
  if(accepted || st.gameAwarded) {standings();return true}
  if(frozen()){expired=true;issue();return true}
  if(hasXP)projection=prefetch()
  window.__sqQuickEntry?.close?.()
  mini(!media.matches)
  return true
}

window.__sqFinish={
  eligible,
  warm(st){
    if(!media.matches && !st.finished && eligible(st,true))warmFlight()
  },
  open(...args){
    try{return open(...args)}catch(error){
      active?.dispose()
      console.warn('[Finish] Using the existing results screen',error)
      return false
    }
  }
}
