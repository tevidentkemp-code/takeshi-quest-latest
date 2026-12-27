// Display model only. A game never enters match history until the controller
// has accepted it. Keep stored seat order for the scores and countback.
import { playerDisplayParts, currentGameWinnerIndex } from '../postgame-flow.mjs'

export const esc = value => String(value ?? '').replace(/[&<>"']/g,
  c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c])
export const fmt = value => Number(value).toLocaleString('en-GB')
export const signed = n => n < 0 ? '−' + fmt(-n) : '+' + fmt(n)
export const btn = (action, label, cls='', attrs='') =>
  `<button type="button" data-do="${action}" class="${cls}" ${attrs}>${label}</button>`
export const avatar = i => `<span class="avatar" data-face="${i}" aria-hidden="true"></span>`
const palette = ['#5ce6ff','#ffbb58','#d4a8ff','#81fda0','#ff8795']
const sum = a => a.reduce((s,v) => s + v, 0)
const targets = ['10','11','12','13','14','15','16','17','18','19','20','Doubles','Trebles','Bull']
const plural = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')

export function results(st, variant) {
  const {players, match} = st
  const seats = players.map((_, i) => i)
  const names = players.map((p,i) => esc(playerDisplayParts(p, 'Player '+(i+1)).main))
  const nick = i => esc(players[i].nickname || players[i].nick || '')
  const first = variant === 'Turbo' ? 7 : 0
  const win = currentGameWinnerIndex(st)
  const gameNo = (match.history?.length || 0) + (st.gameAwarded ? 0 : 1)
  const target = Number(match.targetWins) || 1
  const wins = seats.map(i => Number(match.wins?.[i] || 0) + Number(!st.gameAwarded && i === win))
  const clinched = wins[win] >= target
  const finish = clinched && seats.length > 1
  const throws = rows => (rows || []).slice(first).reduce((n,row) =>
    n+(row?.darts?.filter(d=>d && d.kind!=='Scratch').length || 0),0)
  function game(board, totals, result) {
    const rounds = seats.map(i => targets.map((_,r) => Number(board?.[i]?.[r]?.roundTotal || 0)))
    const scores = totals || rounds.map(sum)
    const top = Math.max(...scores)
    const winner = result?.winner ?? (scores.indexOf(top) === scores.lastIndexOf(top) ? scores.indexOf(top) : -1)
    const count = seats.map(i => throws(board?.[i])/3)
    return {scores, winner, rounds, count, reason:esc(result?.criterion)}
  }
  const current = game(st.score, null, {winner:win, criterion:st._decider?.criterion})
  const short = i => esc((players[i].initials || players[i].name || '').slice(0,3).toUpperCase())
  const title = (i, label='') => `<div class="person">${avatar(i)}<b>${names[i]}${label?'<small>'+label+'</small>':''}</b></div>`
  function portrait(node, i, trophy=false) {
    const id = window.__sqAvatarIdForPlayer(players[i])
    // The two approved trophy portraits correspond to these catalogue entries only.
    if (trophy && [10,4].includes(id) && !window.sqPortraitUrl?.(id)) {
      node.classList.add('cup', id===10?'right':'left')
    } else if (trophy || node.hasAttribute('data-celebrate')) {
      window.__sqApplyCelebrationSprite(node, id)
      if (trophy) node.classList.add('framed')
    } else window.__sqApplyAvatarSprite(node, id)
  }
  function decorate(scene) {
    for(const heading of scene.querySelectorAll('.copy h1,.leadHero h2')){
      if(heading.textContent.length>8)heading.classList.add('longName')
    }
    scene.querySelectorAll('[data-face]').forEach(el => portrait(el, Number(el.dataset.face)))
    scene.querySelectorAll('[data-trophy]').forEach(el => portrait(el, Number(el.dataset.trophy), true))
  }
  function caption(g) {
    if (g.reason) return 'Countback · ' + g.reason
    if (g.winner < 0) return 'Level scores'
    if (seats.length === 1) return 'Practice complete'
    const gap = g.scores[g.winner]-Math.max(...g.scores.filter((_,i)=>i!==g.winner))
    return gap ? 'Won by '+plural(gap,'point') : 'Level scores'
  }
  function table(g) {
    const rows = targets.map((label,j)=>j<first?'':`<tr><td>${label}</td>${g.rounds.map(a=>'<td>'+a[j]+'</td>').join('')}</tr>`).join('')
    return `<table><thead><tr><th>Target</th>${names.map((x,i)=>'<th title="'+x+'">'+(names.length>3?short(i):x)+'</th>').join('')}</tr></thead>
      <tbody>${rows}<tr class="gold"><td>Total</td>${g.scores.map(x=>'<td>'+x+'</td>').join('')}</tr></tbody></table>`
  }
  function race(){
    const paths=current.rounds.map(rounds=>{
      const path=[0]
      for (const v of rounds.slice(first)) path.push(path.at(-1)+v)
      return path
    })
    const scale=86/Math.max(1,...current.scores)
    const legend=names.map((x,i)=>`<span style="--c:${palette[i]}">${x}</span>`).join('')
    const lines=paths.map((a,i)=>`<g stroke="${palette[i]}"><polyline points="${a.map((v,j)=>[j*330/(a.length-1)+4,94-v*scale].join(' '))}" fill="none" stroke-width="2.4" vector-effect="non-scaling-stroke"/><circle cx="334" cy="${94-a.at(-1)*scale}" r="3.5" fill="white"/></g>`).join('')
    return `<div class="race panel"><div class="line"><h2>Game race</h2><div class="legend">${legend}</div></div>
      <svg viewBox="0 0 340 100" preserveAspectRatio="none" role="img" aria-label="Cumulative scores by round"><defs><pattern id="grid" width="23.5" height="22" patternUnits="userSpaceOnUse"><path d="M23.5 0H0V22" stroke="#324c73" fill="none"/></pattern></defs><rect width="340" height="100" fill="url(#grid)"/>${lines}</svg>
      <div class="line"><small>${targets[first]}</small><small>${first?'20':'14'}</small><small>${first?'Doubles':'18'}</small><small>Bull</small></div></div>`
  }
  function scorecard(roundView,next,frozen) {
    const {scores,rounds,count,reason}=current
    const avg=i=>count[i]?(scores[i]/count[i]).toFixed(1):'–'
    const best=i=>Math.max(...rounds[i])
    const sorted=seats.slice().sort((a,b)=>scores[b]-scores[a]||Number(b===win)-Number(a===win))
    const rows=sorted.map((i,j)=>{
      const place=j===0?1:Math.max(2,sorted.findIndex(k=>scores[k]===scores[i])+1)
      const rank=j===0?(seats.length>1?'Winner':'Solo'):['','','2nd','3rd','4th','5th'][place]
      return `<div class="row results ${j?'':'first'}">${title(i,rank+' <span data-record="'+i+'"></span>')}<div>${avg(i)}</div><div>${best(i)}<small>R${rounds[i].indexOf(best(i),first)+1}</small></div><b class="total">${scores[i]}</b></div>`
    }).join('')
    return `<section class="hero winner"><div class="photo" data-face="${win}" data-celebrate></div><div class="copy"><small>${seats.length>1?'Game winner':'Game complete'}</small>
      <h1 tabindex="-1">${names[win]}</h1>${nick(win)?'<small>“'+nick(win)+'”</small>':''}<div class="tag">${reason?'Won on countback':caption(current)}</div></div></section>
      <div class="strip"><div>Final score<b class="tilt accent">${scores[win]}</b></div><div>Average<b class="tilt">${avg(win)}</b></div><div>Best round<b class="tilt">${best(win)}</b></div></div>
      <div class="content"><div class="line"><h2>${roundView?'Round scores':'Game scorecard'}</h2><small>Game ${gameNo} · ${variant}</small></div>
      ${reason?'<div class="banner line"><b>Countback</b><span>'+reason+'</span></div>':''}
      ${roundView?table(current):'<div class="panel"><div class="cols results"><span>Player</span><span>Avg</span><span>Best</span><span>Score</span></div>'+rows+'</div>'+race()}</div>
      <footer class="gameNav">${!frozen && st.history?.length?btn('undo','↶ Undo dart'):''}${btn('scorecard',roundView?'‹ Scorecard':'Round scores')}${next}</footer>`
  }
  function standings(){
    const games=(match.history || []).map(g=>game(g.board,g.totals,g.countback))
    const places=seats.map(i=>{
      const points=sum(games.map(g=>g.scores[i]))
      const darts=sum(match.history.map(g=>throws(g.board?.[i])))
      return {i,name:names[i],wins:wins[i],points,avg:darts?(points*3/darts).toFixed(1):'–'}
    }).sort((a,b)=>b.wins-a.wins||b.points-a.points)
    return {games,places}
  }
  function frame(heading,body,buttons){
    return `<div class="matchHeading"><small>${variant} &nbsp; / &nbsp; First to ${target}</small><h1 tabindex="-1">${heading}</h1></div><div class="matchBody">${body}</div><footer>${buttons}</footer>`
  }
  function leaderboard(){
    const {games,places}=standings()
    const hero=`<div class="leadHero"><div class="champ" data-trophy="${win}"></div><div><small>★ ${finish?'Match winner':seats.length>1?'Game winner':'Practice'}</small><h2>${names[win]}</h2><b>${plural(wins[win],'win')} · ${plural(games.length,'game')}</b></div></div>`
    const ranks=`<div class="rankPanel"><div class="matchGrid cols"><span>Player</span><span>Points</span><span>Avg / rd</span><span>Wins</span></div>${places.map(p=>`<div class="matchGrid row ${finish&&p.i===win?'first':''}">${title(p.i)}<b>${fmt(p.points)}</b><b>${p.avg}</b><b class="total">${p.wins}</b></div>`).join('')}</div>`
    const sequence='<div class="line"><h2>Game winners</h2><small>Tap to review</small></div><div class="sequence">'+games.map((g,j)=>btn('game-'+j,'<small>G'+(j+1)+'</small>'+(g.winner<0?'Tie':avatar(g.winner)+'<span>'+names[g.winner]+'</span>'))).join('')+'</div>'
    const extra=(current.reason?'<div class="cbLine">G'+games.length+' · '+caption(current)+'</div>':'')+
      '<div class="closing">'+btn('stats','Stats')+btn('options','High scores')+(finish?btn('revisit','↻ Winner'):'')+'</div>'
    return frame('Leaderboard',hero+ranks+sequence+extra,btn('history','Game history')+(clinched?btn('endMatch','Finish match ✓','primary'):btn('nextGame','Next game ›','primary')))
  }
  function history(index,from){
    const {games}=standings()
    if (index==null) {
      const headings='<div class="histGrid"><span>Game</span>'+names.map((x,i)=>'<span title="'+x+'">'+(seats.length>3?short(i):x)+'</span>').join('')+'<span></span></div>'
      const list=games.map((g,j)=>btn('game-'+j,'<span>'+String(j+1).padStart(2,'0')+'</span>'+g.scores.map((v,i)=>'<b class="'+(i===g.winner?'yellow':'')+'">'+(i===g.winner?'<small>★ </small>':'')+v+'</b>').join('')+'<span>›</span>','histGrid')).join('')
      return frame('Game history',headings+list+'<p>Select a game to review each round.</p>',btn('standings','‹ Standings')+(clinched?btn('endMatch','Finish match ✓','primary'):btn('nextGame','Next game ›','primary')))
    }
    const g=games[index]
    const summary=g.winner<0?'Level scores':avatar(g.winner)+'<div><b>'+names[g.winner]+' · '+g.scores[g.winner]+'</b><small>'+caption(g)+'</small></div>'
    const back=btn(from,from==='standings'?'‹ Standings':'‹ History','primary')
    return frame('Game '+(index+1)+' scorecard','<div class="matchSummary">'+summary+'</div>'+table(g),
      (index?btn('game-'+(index-1),'‹ Game '+index):'')+back+(index<games.length-1?btn('game-'+(index+1),'Game '+(index+2)+' ›'):''))
  }
  return {win,names,wins,clinched,finish,gameNo,current,scorecard,standings,leaderboard,history,decorate,portrait}
}
