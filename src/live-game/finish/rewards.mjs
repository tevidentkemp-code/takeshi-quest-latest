import {avatar, btn, fmt, esc, signed} from './results.mjs'
import {medal, burst} from './medals.mjs'

const groups=['Milestones','Trophies','Misfires']
const tiers={bronze:'Bronze',silver:'Silver',gold:'Gold',legendary:'Gold',platinum:'Level'}
const stages=['xp','achievements','rewards']
const progress = xp => window.SQ_XP.progress(xp)
function awards(row){
  const positives=row.positive.map(x=>({
    title:esc(x.name), detail:esc(x.description), value:x.xp, count:x.count, tier:tiers[x.tier] || 'Gold',
    group:x.milestone?'Milestones':'Trophies',art:x.code==='photo_finish'?'flag':x.milestone?'target':x.code.includes('sweep')?'bolt':'cup'
  }))
  // Only one ordinary misfire is deducted, even when two tie at the cap.
  const worst=row.negative.find(x=>x.applied && !x.stacking)
  const negatives=row.negative.map(x=>({
    waived:!x.stacking && x!==worst,
    title:esc(x.name),value:x.penalty, count:x.count||1, group:'Misfires',tier:'Misfire',art:'miss',
    detail:x.stacking?'Every qualifying hit counts.':'Only the largest standard misfire penalty applies once per game.'
  }))
  return positives.concat(negatives)
}
const amount=item=>item.waived?'No extra penalty':signed(item.value)+' XP'
function meter(row) {
  if(!row.hasBaseline) return '<p class="hint">Lifetime progress unavailable</p>'
  const p=progress(row.post)
  return `<div class="progress"><div class="line"><b data-level>Level ${p.level} · ${esc(p.title)}</b><small data-total>${fmt(row.post)} XP</small></div><div class="track"><div style="width:${p.atMax?100:p.pct*100}%"></div></div><div class="line"><small data-next>${p.atMax?'Highest level':fmt(p.toNext)+' XP to level '+(p.level+1)}</small><small>${fmt(row.post+p.toNext)} XP</small></div></div>`
}
function xpScreen(row, name, up){
  const lines=row.base.map(x=>[esc(x.label),x.xp])
  if(row.positive.length) lines.push(['Awards · '+row.positive.length,row.positiveXp])
  if(row.negative.length) lines.push(['Misfires · '+row.negative.length,row.penalty])
  return `<div class="xpHero"><div class="xpFace" data-face="${row.index}" data-celebrate></div><div class="xpCopy"><small>${name} · Game XP</small>
    <h1><span data-gain>${signed(row.netXp)}</span> <em>XP</em></h1>
    <b class="levelFlag">${up?'▲ Level up · '+progress(row.post).level:row.positive.length?row.positive.length+(row.positive.length===1?' award':' awards'):'Game complete'}</b></div></div>
    ${meter(row)}<div class="ledger"><div class="line"><h2>XP breakdown</h2><small>Projected</small></div>
    ${lines.map(([label,n],j)=>`<div class="entry" style="--j:${j}"><span>${label}</span><b class="${n<0?'minus':''}">${signed(n)} XP</b></div>`).join('')}
    ${!row.bestRows||!row.historyAvailable?'<p>Some records could not be checked.</p>':''}</div>`
}
function awardScreen(row,items){
  if(!items.length)return '<div class="quiet">'+avatar(row.index)+'<h2>No new awards</h2><p>'+signed(row.netXp)+' game XP</p></div>'
  const big=items.length<=3
  return '<div class="cabinet '+(big?'expanded':'')+'">'+groups.map(group=>{
    const list=items.filter(x=>x.group===group)
    if(!list.length)return ''
    const value=group==='Misfires'?row.penalty:list.reduce((n,x)=>n+x.value,0)
    return `<section><div class="line"><h2>${group}</h2><small>${signed(value)} XP</small></div><div class="tiles">${list.map(x=>btn('award'+items.indexOf(x),medal(x)+'<span>'+x.title+(x.count>1?' ×'+x.count:'')+(big?'<span class="caption">'+x.detail+'</span>':'')+'<small>'+amount(x)+'</small></span>',x.tier,'style="--j:'+items.indexOf(x)+'"')).join('')}</div></section>`
  }).join('')+'<p>Tap a badge for details.</p></div>'
}
function rewardScreen(row, name, items, up){
  const top=items.filter(x=>x.value>0).sort((a,b)=>b.value-a.value)[0]
  const level=up && progress(row.post)
  const prize=up?{art:level.level,tier:'Gold'}:top
  const podium=prize?`<div class="podium"><small>${name} · ${up?'Level up':'Top award'}</small><div class="prize">${medal(prize)}</div>
    <h1>${up?esc(level.title):top.title}</h1><b>${up?'Level '+progress(row.pre).level+' → Level '+level.level:top.detail}</b></div>`:
    '<div class="quiet">'+avatar(row.index)+'<small>'+name+' · Game XP</small><h1>'+signed(row.netXp)+' XP</h1></div>'
  return podium+`<div class="wrapup"><div><b>${signed(row.netXp)}</b><small>Game XP</small></div><div><b>${row.positive.length}</b><small>${row.positive.length===1?'Award':'Awards'}</small></div><div><b>${row.hasBaseline?fmt(row.post):'–'}</b><small>Total XP</small></div></div>${meter(row)}`
}
export function rewardsPage({mode,rows,selected,names,next,sound,expired}){
  const step=stages.indexOf(mode)
  const head=`<div class="postHead"><h1 tabindex="-1">${['XP earned','Achievements','Rewards'][step]}</h1><div class="steps">${stages.map((s,j)=>'<span class="'+(j<=step?'lit':'')+'"></span>').join('')}</div>${btn('fx',sound?'Sound on':'Sound off','sound','aria-pressed="'+sound+'"')}</div>`
  const foot='<footer>'+btn(step?stages[step-1]:'result',step?'‹ Back':'‹ Scorecard')+(step===2?next:btn(stages[step+1],step?'Rewards ›':'Achievements ›','primary'))+'</footer>'
  const row=rows?.find(r=>r.index===selected)
  if(!row) return head+'<div class="quiet" role="status"><h2>'+(expired?'XP unavailable':'Checking XP…')+'</h2><p>You can continue to the results.</p></div>'+foot
  const picker='<nav class="choose" aria-label="Choose player">'+rows.map(r=>btn('pick'+r.index,avatar(r.index)+'<span>'+names[r.index]+'<small>'+signed(r.netXp)+' XP</small></span>',selected===r.index?'chosen':'','aria-pressed="'+(selected===r.index)+'"')).join('')+'</nav>'
  const up=row.hasBaseline && progress(row.post).level>progress(row.pre).level
  const body=[()=>xpScreen(row,names[selected],up),()=>awardScreen(row,awards(row)),()=>rewardScreen(row,names[selected],awards(row),up)][step]()
  return head+picker+'<div class="postBody">'+body+'</div>'+foot
}
export function inspectAward(dialog,row,index) {
  const item=awards(row)[index]
  dialog.innerHTML='<div class="detail '+item.tier+'"><small>'+esc(row.name)+' · '+item.group+'</small>'+medal(item)+'<h2>'+item.title+'</h2><p>'+item.detail+'</p><b>'+amount(item)+'</b></div>'+btn('dismiss','Back to achievements')
  dialog.showModal()
}
export function animateRewards(scene, mode, row, tick) {
  if(mode==='rewards' && scene.querySelector('.prize')) {burst(scene,'.prize',()=>false);tick(true)}
  if(mode==='achievements')tick()
  if(mode!=='xp')return
  const gain=scene.querySelector('[data-gain]'),bar=scene.querySelector('.track div'),flag=scene.querySelector('.levelFlag')
  let frame,last=0
  const start=performance.now()
  flag.hidden=true
  function draw(t){
    const u=Math.min(1,(t-start)/1150),n=Math.round(row.netXp*(1-(1-u)**3))
    gain.textContent=signed(n)
    if(bar){
      const p=progress(Math.max(0,row.pre+n))
      bar.style.width=(p.atMax?100:p.pct*100)+'%'
      scene.querySelector('[data-total]').textContent=fmt(p.xp)+' XP'
      scene.querySelector('[data-level]').textContent='Level '+p.level+' · '+p.title
      scene.querySelector('[data-next]').textContent=p.atMax?'Highest level':fmt(p.toNext)+' XP to level '+(p.level+1)
      scene.querySelector('.progress .line:last-child small:last-child').textContent=fmt(p.xp+p.toNext)+' XP'
    }
    if(u===1){flag.hidden=false;burst(scene,'.xpCopy',()=>false);tick(true)}
    else {if(u-last>.15){tick();last=u} frame=requestAnimationFrame(draw)}
  }
  draw(start)
  return ()=>cancelAnimationFrame(frame)
}
