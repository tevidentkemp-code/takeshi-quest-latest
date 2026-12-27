import {btn} from './results.mjs'

// Play once and hold the winner over the final live board. Warm only one
// muted clip, on Bull, so a slow connection cannot hold up score entry.
let prepared
function flight(){
  const video=document.createElement('video')
  video.muted=true
  video.playsInline=true
  video.preload='auto'
  video.setAttribute('aria-hidden','true')
  video.poster='./assets/finish/flight.jpg'
  video.src='./assets/finish/game-win.mp4'
  return video
}
export function warmFlight(){
  if(!prepared)prepared=flight()
}
export function gameWin(model){
  const {win,names,current,gameNo}=model
  const title=names.length>1?'Winner':'Complete'
  const name=names[win]
  return `<section id="sqMiniWin" tabindex="-1" aria-label="Game ${gameNo} ${title}, ${name}, ${current.scores[win]} points${current.reason?', won on countback':''}">
    <span class="miniScreen">
      <span class="miniFlash"></span>
      <span class="miniHeading"><span>Game</span><b>${title}</b></span>
      <span class="miniPlate">
        <span class="miniPortrait"><span data-face="${win}" data-celebrate></span></span>
        <span class="miniCopy"><strong>${name}</strong><small>${current.reason?'Won on countback':'Game '+gameNo+' · Final'}</small></span>
        <span class="miniTotal">${current.scores[win]}<small>Points</small></span>
      </span>
    </span>
    <footer class="miniNav">
      ${btn('undo','Undo dart')}
      ${btn('scorecard','Round scores')}
      ${btn('complete','Complete game','primary')}
    </footer>
  </section>`
}
export function playGameWin(panel,animate,accent){
  const screen=panel.querySelector('.miniScreen')
  const name=panel.querySelector('strong')
  if(name.textContent.length>8)name.classList.add('longName')
  if(!animate){
    screen.classList.add('held','impact')
    return
  }
  const film=prepared || flight()
  prepared=null
  screen.prepend(film)
  let frame,prev,elapsed=0,hit=false,blocked=false,stopped=false
  const fallback=()=>{
    if(stopped||hit)return
    blocked=true
    screen.classList.add('noFilm')
  }
  const play=()=>film.play().catch(()=>{if(!document.hidden)fallback()})
  // Playback drives impact only. The panel stays until the player acts.
  const sync=now=>{
    if(stopped||document.hidden)return
    if(prev!==undefined)elapsed+=Math.min(300,now-prev)
    prev=now
    if(film.currentTime>=.55 || elapsed>=(blocked?340:980)){
      if(film.currentTime<.45){
        film.pause()
        fallback()
      }
      hit=true
      screen.classList.add('impact')
      accent()
      return
    }
    frame=requestAnimationFrame(sync)
  }
  const visible=()=>{
    cancelAnimationFrame(frame)
    prev=undefined
    if(document.hidden){film.pause();return}
    // Paint the band with its first-frame poster before starting the
    // media clock. Final scoring and board layout can share a busy frame.
    frame=requestAnimationFrame(()=>{
      if(stopped||document.hidden)return
      frame=requestAnimationFrame(now=>{
        if(stopped||document.hidden)return
        if(!blocked&&!film.ended)play()
        if(!hit)sync(now)
      })
    })
  }
  document.addEventListener('visibilitychange',visible)
  visible()
  return ()=>{
    stopped=true
    document.removeEventListener('visibilitychange',visible)
    cancelAnimationFrame(frame)
    film.pause()
    film.removeAttribute('src')
    film.load()
  }
}
