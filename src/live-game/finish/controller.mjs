import {gameWin,playGameWin,warmFlight} from './game-win.mjs'
import {presentation} from './presentation.mjs'
import {results,btn} from './results.mjs'
import {recordFlagsFromSnapshot} from '../postgame-flow.mjs'
import {rewardsPage,inspectAward,animateRewards} from './rewards.mjs'
import {mountStage} from './stage.mjs'

const rewardModes=['xp','achievements','rewards']
let active
const dismissed=new WeakMap()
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
  const token=st.__gameToken
  const frozen=()=>!!(st.__sqCompletionSnapshot || st.__sqAcceptedGameReceipt || st.gameAwarded)
  const registered=st.players.map(p=>p.type!=='guest' && !!window.SQ_GAMEPLAY?.playerId(p))
  const hasXP=!unranked && !accepted && registered.some(Boolean)
  const host=document.createElement('div')
  host.id='sqPostGame'
  // During the brief handoff, keep the final board visible and replace only
  // the legacy controls. Their fallback actions remain available on disposal.
  const cover=document.createElement('style')
  cover.textContent='body:has(#sqPostGame) #padBar{visibility:hidden!important}'
  host.append(cover)
  const root=host.attachShadow({mode:'open'})
  root.innerHTML=`<style>${presentation}</style>
    <dialog class="shell" aria-label="Game results">
    <main><header><i>Shateki <em>Quest</em></i><small>Game ${model.gameNo} · Final</small><button data-action="gcClose" data-do="close" aria-label="Close results">×</button></header><div id="scene"></div></main>
    </dialog><dialog class="details" aria-label="Achievement details"></dialog>`
  const shell=root.querySelector('.shell'), main=root.querySelector('main'), scene=root.getElementById('scene')
  main.style.setProperty('--players',String(names.length))
  const details=root.querySelector('.details')
  const lifetime=new AbortController(),options={signal:lifetime.signal}
  const valid=()=>current()===st && st.__gameToken===token && host.isConnected
  let mode,from,stage,cancelWin,expiry,loading=false,rows,expired=false,selected=hasXP&&!registered[win]?registered.indexOf(true):win,cancelXP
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
    clearTimeout(expiry)
    routeObserver.disconnect()
    lifetime.abort()
    soundContext?.close().catch(()=>{})
    details.close();shell.close();host.remove()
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
    root.querySelector('[data-do=close]').hidden=frozen() || !['result','rounds'].includes(next)
    scene.className=cls
    scene.innerHTML=markup
    model.decorate(scene)
    scene.querySelector(focus)?.focus({preventScroll:true})
  }
  const last=()=>finish?btn('winner','Match winner ›','primary'):btn('standings','Leaderboard ›','primary')
  let warmedStage=false
  function result(rounds=false){
    const next=frozen()?btn('retry','Retry save','primary'):hasXP?btn('xp','View XP ›','primary'):last()
    const fresh=mode==='mini' && !media.matches
    render(rounds?'rounds':'result',model.scorecard(rounds,next,frozen()),fresh?'result reveal':'result')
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
    const saved=st.gameAwarded
    render('stage','','arena')
    const {places}=model.standings()
    stage=mountStage({scene,btn,places,winner:places.find(p=>p.i===win),replay,
      backButton:saved?'':hasXP?btn('rewards','‹ Rewards'):btn('result','‹ Scorecard'),
      celebrate:(el,i)=>model.portrait(el,i,true),muted:!sound,reduce:media.matches,onAction:act})
  }
  function standings(){
    render('standings',model.leaderboard(),'after standings')
  }
  function issue(){
    render('error','<div class="quiet"><h1 tabindex="-1">Save pending</h1><p>Your board is still here. Retry to confirm the result.</p></div><footer>'+btn('result','‹ Scorecard')+btn('retry','Retry save','primary')+'</footer>','after')
  }
  async function advance(){
    if(loading||!valid())return
    if(st.gameAwarded)return standings()
    loading=true
    render('saving','<div class="quiet" role="status"><h1 tabindex="-1">Saving game…</h1></div>','after')
    try{
      await saveGame()
      if(!valid())return
      if(!st.gameAwarded || !st.__sqAcceptedGameReceipt)return issue()
      if(hasXP){
        window.__sqGcXpPrefetch=null
        window.__sqSc038XpPrefetch=null
        const xp=window.SQ_XP
        if(xp){
          xp._cache=null
          for(const p of st.players){
            for(const [field,key] of [['player_id',p.player_id || p.id],['name',p.name]]){
              if(key)xp._oneCache?.delete(field+':'+String(key).trim().toLowerCase())
            }
          }
        }
        if(window.SQ_ACH)window.SQ_ACH._cache={}
      }
      standings()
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
  function closeResults(){
    if(frozen())return
    dismissed.set(st,st.history?.at(-1))
    dispose()
    document.querySelector('#pad [data-finish-game]')?.focus({preventScroll:true})
  }
  function act(action){
    if(!valid()||loading)return
    if(action==='fx'){
      sound=!sound;window.__sqV3SetSound?.(sound)
      if(stage)stage.toggle(sound)
      else {
        const b=scene.querySelector('[data-do=fx]')
        b.textContent=sound?'Sound on':'Sound off'
        b.setAttribute('aria-pressed',String(sound))
        if(sound)tick(true)
      }
    }else if(action==='undo'&&!frozen()){
      undoDart()
      if(!st.finished)dispose()
    }else if(action==='close')closeResults()
    else if(action==='result')result()
    else if(action==='scorecard')result(mode!=='rounds')
    else if(action==='dismiss')details.close()
    else if(rewardModes.includes(action))rewards(action)
    else if(action.startsWith('pick')){selected=Number(action.slice(4));rewards(mode,true)}
    else if(action.startsWith('award'))inspectAward(details,rows.find(x=>x.index===selected),Number(action.slice(5)))
    else if(action==='winner'||action==='again'||action==='revisit')winner(true)
    else if(action==='skip')winner(false)
    else if(action==='standings'||action==='retry')advance()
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
    if(mode==='result'&&!frozen())return closeResults()
    if(mode==='stage')return st.gameAwarded?standings():act(hasXP?'rewards':'result')
    if(mode==='detail')return act(from)
    if(mode==='history')return standings()
    if(mode==='rewards')return act('achievements')
    if(mode==='achievements')return act('xp')
    if(!loading&&!st.gameAwarded)result()
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button[data-do]')
    if(b && b.isConnected)act(b.dataset.do)
  },options)
  shell.addEventListener('cancel',e=>{e.preventDefault();back()},options)
  media.addEventListener('change',()=>{
    if(mode==='stage')winner(false)
    else if(mode==='mini')result()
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
  if(frozen()){issue();return true}
  if(hasXP){
    const ready=data=>{
      if(!valid()||st.gameAwarded)return
      rows=Array.isArray(data)&&data.length===names.length?data.filter(r=>registered[r.index]):null
      expired=!rows
      if(rewardModes.includes(mode)&&!details.open)rewards(mode)
      else if(['result','rounds'].includes(mode))records()
    }
    expiry=setTimeout(()=>ready(null),6500)
    Promise.resolve(window.__sqSc038StartXpPrefetch?.(st)).then(data=>{clearTimeout(expiry);ready(data)},()=>{clearTimeout(expiry);ready(null)})
  }
  window.__sqQuickEntry?.close?.()
  const reopen=dismissed.has(st) && dismissed.get(st)===st.history?.at(-1)
  dismissed.delete(st)
  if(reopen || media.matches){result();return true}
  render('mini',gameWin(model),'liveResult','button')
  cancelWin=playGameWin(scene.querySelector('#sqMiniWin'),()=>{
    if(valid()&&st.finished&&mode==='mini')result()
    else dispose()
  },()=>{
    // Starting a new audio device at impact blocks the reveal on some
    // browsers. Use the scorer's already running output if available.
    if(sound && !document.hidden && window.__sqV3Audio?.state==='running'){
      window.__sqV3Beep?.(1080,.28,'sine',.03)
    }
  })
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
