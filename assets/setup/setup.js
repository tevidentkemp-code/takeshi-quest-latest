import {createVidePrinter} from './vide.js'
import {icons,cue} from './graphics.js'
import {fragment,drawArt} from '../match-intro.js'
import {discharge} from './lightning.js'
const game=parent.SQSetup
const crest='crest.png',metalPlate='machined.webp'
let people=[],directoryStatus=''
function ranks(p){return rank.replace('Power Rank <b>–','Power Rank <b>'+html(p.power||'–'))}
function player(p){
  const pos=p.sprite
  const photo=/^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(p.custom)?'--photo:url('+p.custom+');--size:100% 100%':pos?'background-position:'+pos.x+'% '+pos.y+'%':'--photo:url(../avatars/avatar-'+Number(p.avatar_id)+'.webp);--size:100% 100%'
  return {...p,avatar:'<i aria-hidden="true" class="portrait" data-cell="'+Number(p.avatar_id)+'" style="'+photo+'"></i>'}
}
const {back,chevs,trophy,turbo,target,lock,group,rank,x,pencil,user,plus,qr,tick,find,go,alert:warning,arrow}=icons;
const root=document.querySelector('main.ps'),base=document.querySelector('.body'),modals=document.querySelector('#modals');
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=s=>s.trim().toLowerCase();
const label=i=>String(i+1).padStart(2,'0');
const titles={classic:'CLASSIC',turbo:'TURBO',practice:'PRACTICE'};
let mode='classic';
let solo=mode==='practice',minimum=solo?1:2;
let stage='players',games=3,auto=true,order=[],snapshot=[];
let roster=Array(5).fill(null),at=0,screen='',selection=[],query='',sort='recent';
root.classList.add(mode);
const btn=(act,cl,inner,name='',off=false)=>'<button type="button" data-action="'+act+'" class="'+cl+'" '+(off?'disabled ':'')+(name?'aria-label="'+html(name)+'"':'')+'>'+inner+'</button>';
const occupied=()=>roster.filter(Boolean).length;
const conflict=name=>roster.some((p,i)=>i!==at&&p&&key(p.name)===key(name));
const places=()=>[at,...[1,2,3,4].map(n=>(at+n)%5).filter(i=>!roster[i])];
function line(i,first){
  let p=roster[i],value=p?html(p.name):'';
  let core='<span class="slotno">'+label(i)+'</span>';
  core+=p?p.avatar+'<span class="info"><span class="playername">'+value+'</span>'+(p.guest?'<span class="guesttag">'+pencil+'Guest · This game only</span>':p.pending?'<span class="guesttag">Awaiting approval</span>':ranks(p))+'</span>':'<i class="placeholder">'+plus+'</i><span class="open">SELECT PLAYER</span><span class="more">'+arrow+'</span>';
  return '<div class="slot '+(p?'in':'out')+(first===i?' focus':'')+'">'+btn('row'+i,'cell',core,(p?'Change '+p.name:'Select player')+' in row '+(i+1))+(p?btn('remove'+i,'remove',x,'Remove '+p.name):'')+'</div>';
}
function draw(focus=-1){
  if(stage!=='players')return drawSetup();
  root.dataset.stage=stage;
  let n=occupied(),need=minimum-n,ready=need<=0;
  const note=game.guest&&ready?'Guest game · Scores stay on this device until you exit.':roster.some(p=>p?.pending)?'Provisional · Results held for approval.':ready && mode==='classic' ? (roster.filter(p=>p?.id&&!p.guest).length>=2
    ? 'Official game · '+n+' players ready.' : 'Practice game · 2 saved players needed for official scores.') : ready?(n===5?'5 players ready. Tap a row to change a player.':n+' player'+(n===1?'':'s')+' ready.'):'Add '+need+(n?' more':'')+' player'+(need===1?'':'s')+' to continue.';
  const meta='<div class="meta"><div class="mode">'+({classic:trophy,turbo,practice:target})[mode]+titles[mode]+'</div>'+(solo||game.guest?'':btn('profile','panel register night',qr+'JOIN BY QR','',n===5))+'</div>';
  const first=roster.indexOf(null);
  const board='<div class="board"><div class="scorehead"><strong>YOUR LINE-UP</strong><i></i><div class="total"><b>'+n+'</b><span>/</span>5</div></div><div class="grid">'+roster.map((_,i)=>line(i,first)).join('')+'</div></div>';
  const footer='<div class="hint '+(ready?'ready':'')+'" role="status">'+(ready?go:'')+note+'</div><div class="foot">'+btn('home','panel night prev',back+'BACK')+btn('length','panel progression '+(ready?(solo?'cool':'hot'):'dim'),(ready?'':lock)+'SELECT MATCH LENGTH'+(ready?chevs:''),'',!ready)+'</div>';
  if(!base.firstElementChild){
    base.innerHTML='<div class="mast"><img alt="Shateki Quest" src="'+crest+'"></div><div class="heading"><i></i><h1>PLAYER SELECT</h1><i></i></div>'+meta+board+footer;
  } else {
    const next=document.createElement('template')
    next.innerHTML=meta+board+footer
    for(const el of [...next.content.children]){
      let cur=base.querySelector('.'+el.classList[0])
      if(!cur.isEqualNode(el))cur.replaceWith(el)
    }
  }
  if(focus>=0)playerIn(focus);
  if(focus>=0)base.querySelector('[data-action="row'+focus+'"]').focus({preventScroll:true});
}
function hide(){

  if(screen && !root.hidden)sheetOut();
  modals.innerHTML='';base.inert=false;root.classList.remove('under');screen='';
  if(previous)base.querySelector('[data-action="'+previous+'"]')?.focus({preventScroll:true});
}
let previous='';
function show(what,title,markup,big=false,focus=''){
  const was=screen;screen=what;base.inert=true;root.classList.add('under');
  modals.innerHTML='<div class="cover '+(big?'':'small')+'"><div class="drawer '+(big?'large':'')+'" role="dialog" aria-modal="true" aria-labelledby="popTitle"><div class="sheethead">'+btn('back','tap return',back,'Back')+'<h2 id="popTitle">'+title+'</h2>'+btn('close','tap exit',x,'Close')+'</div>'+markup+'</div></div>';
  sheetIn(was,what);
  (modals.querySelector(focus||'.return')||modals.querySelector('.return')).focus({preventScroll:true});
}
function choose(){
  if(game.guest)return guest();
  const choice=(act,kind,icon,title,desc)=>btn(act,'panel action '+kind,icon+'<span class="labelblock">'+title+'<span>'+desc+'</span></span>'+arrow);
  show('choose','SELECT PLAYER','<div class="role">Player '+label(at)+'</div>'+choice('saved','hot',group,'SAVED PLAYER','Choose one or more')+choice('guest','cool',user,'GUEST PLAYER','Enter a name for this game'));
}
async function picker(){
  selection=[];query='';sort='recent';
  show('saved','SAVED PLAYERS','<label class="search">'+find+'<input aria-label="Search players" placeholder="Search players" autocomplete="off" type="search"></label><div class="filters">'+btn('recent','on','RECENT')+btn('az','','A–Z')+btn('rank','','RANK')+'</div><div id="note"></div><div class="options"></div><div class="commit"></div>',true);
  modals.querySelector('input').oninput=e=>{query=key(e.target.value);savedRows()};
  const list=modals.querySelector('.options');
  list.setAttribute('aria-busy','true');
  people=[]; directoryStatus='Loading saved players…';savedRows();
  try {
    const result=await game.directory();
    if(!list.isConnected)return;
    people=result.players.map(player);
    directoryStatus=result.synced?(people.length?'':'No saved players yet.'):'Offline. Showing cached players.';
  } catch {
    directoryStatus='Saved players are unavailable. Try again or add a guest.';
  }
  if(!list.isConnected)return;
  list.removeAttribute('aria-busy');savedRows();
}
function savedRows(){
  let ids=people.map((_,i)=>i).filter(i=>key(people[i].name+' '+(people[i].nickname||'')).includes(query));
  ids.sort((a,b)=>{
    const A=people[a],B=people[b];
    const diff=sort==='rank'?(A.power||Infinity)-(B.power||Infinity):sort==='recent'?String(B.joinedAt||'').localeCompare(String(A.joinedAt||'')):0;
    return diff||A.name.localeCompare(B.name);
  });
  let max=places().length,cap=selection.length>=max;
  modals.querySelector('#note').innerHTML=directoryStatus?'<div class="sortnote" role="status">'+html(directoryStatus)+'</div>':cap?'<div class="sortnote">All places filled. Deselect to change your pick.</div>':'';
  modals.querySelectorAll('.filters button').forEach(b=>{b.classList.toggle('on',b.dataset.action===sort);b.setAttribute('aria-pressed',String(b.dataset.action===sort))});
  modals.querySelector('.options').innerHTML=ids.map(i=>{
    let p=people[i],active=selection.includes(i),used=conflict(p.name);
    return btn('pick'+i,'slot in pick'+(active?' chosen':''),p.avatar+'<span class="info"><span class="playername">'+html(p.name)+'</span>'+ranks(p)+'</span><span class="mark">'+(used?'IN LINE-UP':active?tick:'')+'</span>',p.name+(used?' already in line-up':''),used||(!active&&cap));
  }).join('')||(directoryStatus?'':'<span class="emptymsg">No players match your search.</span>');
  modals.querySelectorAll('.pick').forEach(b=>b.setAttribute('aria-pressed',String(b.classList.contains('chosen'))));
  modals.querySelector('.commit').innerHTML=btn('commit','panel progression '+(selection.length?'hot':'dim'),'CONFIRM PLAYERS'+(selection.length?' ('+selection.length+')':'')+chevs,'',!selection.length);
}
function guest(){
  const old=roster[at]?.guest?roster[at].name:'';
  show('guest','GUEST PLAYER','<form><label class="formtext" for="guestname">GUEST NAME</label><input id="guestname" required class="entry" aria-describedby="feedback" value="'+html(old)+'" type="text" enterkeyhint="done" autocomplete="off" placeholder="Enter a name"><div class="description" id="feedback" role="status"></div><button class="panel progression dim" type="submit" disabled>SAVE</button></form>',false,'input');
  const form=modals.querySelector('form'),input=form.querySelector('input'),cta=form.querySelector('button'),msg=form.querySelector('#feedback');
  function validate(){
    const name=input.value.trim();
    let error=conflict(name)?'That name is already in the line-up. Add an initial.':['shadow','vs shadow'].includes(key(name))?'That name is reserved. Choose another.':[...name].length>80?'Use 80 characters or fewer.':'';
    input.setAttribute('aria-invalid',String(!!error));msg.textContent=error||'For this game only. No profile will be created.';
    msg.classList.toggle('error',!!error);cta.disabled=!name||!!error;cta.className='panel progression '+(cta.disabled?'dim':solo?'cool':'hot');
    return !cta.disabled;
  }
  input.oninput=validate;validate();
  form.onsubmit=e=>{e.preventDefault();if(!validate())return;
  roster[at]={name:input.value.trim(),guest:true,type:'guest',avatar:'<i class="placeholder">'+user+'</i>'};game.card(roster.filter(Boolean));hide();draw(at)};
}
function goBack(){if(game.guest)return hide();if(screen==='saved'||screen==='guest')choose();else hide()}
root.addEventListener('click',e=>{
  const button=e.target.closest('button[data-action]');if(!button||button.disabled)return;
  const a=button.dataset.action;if(!screen)previous=a;
  if(stage==='order' && a!=='start')game.edit()
  if(a.startsWith('row')){at=Number(a.slice(3));choose()}
  else if(a.startsWith('remove')){let i=Number(a.slice(6));roster[i]=null;game.card(roster.filter(Boolean));draw(i)}
  else if(a==='close')hide();
  else if(a==='back')goBack();
  else if(a==='saved')picker();
  else if(a==='guest')guest();
  else if(['recent','az','rank'].includes(a)){sort=a;savedRows()}
  else if(a.startsWith('pick')){
    const i=Number(a.slice(4));if(selection.includes(i))selection=selection.filter(k=>k!==i);
    else if(selection.length<places().length&&!conflict(people[i].name))selection.push(i);
    savedRows();lightPick(a);modals.querySelector('[data-action="'+a+'"]')?.focus({preventScroll:true});
  }else if(a==='commit'){
    const open=places();selection.forEach((id,j)=>{if(j<open.length)roster[open[j]]=people[id]});game.card(roster.filter(Boolean));hide();draw(at);rosterPop(open.slice(0,selection.length))
  }else if(a==='home')selectGame(true);else if(a==='profile')game.profile(roster.filter(Boolean));else setupAction(a);
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!root.hidden&& !document.querySelector('#sqOpening')){e.preventDefault();if(screen)goBack();else if(stage!=='players')navigate(stage==='order'?'length':'players');else selectGame(true)}
 if(e.key==='Tab'&&screen){
 const nodes=[...modals.querySelectorAll('button:enabled,input')];
 if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}
 else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}
 }
});
// Keep the throw sequence separate from the selected line-up.
function navigate(to){
  if(to!=='players'&&occupied()<minimum)return;
  if(stage==='order')game.edit()
  if(to==='order'){
    const active=roster.filter(Boolean);
    if(active.length!==snapshot.length||active.some((v,i)=>v!==snapshot[i])){
      order=active.slice(); snapshot=active.slice();
    }
  }
  rememberField();
  if(stage==='players'||to==='players')base.replaceChildren();
  const out=stage;stage=to;draw();animateStage(out);
  const heading=base.querySelector('h1');
  heading.tabIndex=-1;heading.focus({preventScroll:true})
}
function countText(k,word){return k+' '+word+(k===1?'':word===word.toUpperCase()?'S':'s')}
function dial(){
  const pt=(r,t)=>[160+r*Math.sin(t*Math.PI/180),160-r*Math.cos(t*Math.PI/180)].map(x=>x.toFixed(2)).join(' ');
  const arc=(r,start,end)=>'M'+pt(r,start)+'A'+r+' '+r+' 0 0 1 '+pt(r,end);
  const wedge=(t,R,r)=>arc(R,t-35,t+35)+'L'+pt(r,t+34.35)+'A'+r+' '+r+' 0 0 0 '+pt(r,t-34.35)+'Z';
  const linear=(id,stops,dir='x1="0" y1="0" x2="0" y2="1"')=>'<linearGradient id="'+id+'" '+dir+'>'+stops.map(([at,c])=>'<stop offset="'+at+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
  const circle=(r,fill,stroke='none',width=1,extra='')=>'<circle cx="160" cy="160" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" '+extra+'/>';
  let svg='<svg xmlns="http://www.w3.org/2000/svg" class="dial" viewBox="0 0 320 320" role="group" aria-label="'+(solo?'Number of practice games':'Wins needed to take the match')+'"><defs>';
  svg+=linear('rim',[[0,'#a6d8ff'],[.1,'#395988'],[.32,'#15264c'],[.54,'#689bd6'],[.55,'#27477d'],[.87,'#162b48'],[1,'#5888b8']]);
  svg+=linear('hubTrim',[[0,'#84cbff'],[.2,'#395887'],[.53,'#0a1834'],[1,'#5081be']]);
  svg+=linear('keyTop',[[0,'#bedeff'],[.45,'#4274ad'],[1,'#24406a']]);
  svg+=linear('keyFace',[[0,'#224576'],[.44,'#133465'],[1,'#091d42']],'x1="0" x2=".3" y1="0" y2="1"');
  svg+=linear('activeFace',({classic:[[0,'#ffd977'],[.27,'#ffaf37'],[.82,'#ff741b'],[1,'#fe5515']],turbo:[[0,'#fff'],[.4,'#bcfcff'],[.8,'#57d7ff'],[1,'#1b8aff']],practice:[[0,'#19d89e'],[.34,'#00966c'],[1,'#005861']]})[mode],'x1="0" y1="0" x2=".3" y2="1"');
  svg+='<radialGradient id="hubLight" cx=".5" cy=".23" r=".76"><stop stop-color="#193970"/><stop offset=".63" stop-color="#081938"/><stop offset="1" stop-color="#030b1e"/></radialGradient><pattern id="mesh" patternUnits="userSpaceOnUse" width="3.5" height="3.5"><circle cx="1.5" cy="1.5" r=".66" fill="#89b4ed" opacity=".14"/></pattern></defs>';

  for(let i=1;i<=5;i++){
    const t=(i-1)*72,[cx,cy]=pt(114,t).split(' ');
    const desc=solo?countText(i,'game'):'First to '+countText(i,'win');
    svg+='<g class="segment" data-n="'+i+'" tabindex="0" role="button" aria-pressed="'+(i===games)+'" aria-label="'+desc.toLowerCase()+'">';
    svg+='<path d="'+wedge(t,144,84)+'" fill="transparent" stroke="transparent" stroke-width="5"/>';
    svg+='<path class="keycap" d="'+wedge(t,140,87)+'"/><path class="keytexture" d="'+wedge(t,139,88)+'" fill="url(#mesh)"/>';
    svg+='<path class="outerRail" d="'+arc(140,t-31,t+31)+'" fill="none" stroke-width="1.9"/><path class="indicator" d="'+arc(150,t-25,t+25)+'" fill="none" stroke-width="3"/>';
    svg+='<text x="'+(+cx-3.2)+'" y="'+(+cy+13.5)+'" class="digit">'+i+'</text></g>';
  }
  svg+=circle(74.3,'url(#hubLight)','#243854',.65)+circle(73,'url(#mesh)')+circle(74,'none','var(--accent)',.9,'opacity=".7"');
  svg+='<g class="hub" aria-hidden="true"><g transform="translate(149 95) scale(.92)" color="var(--accent)">'+(solo?target:trophy).replace('<svg ','<svg width="24" height="24" ')+'</g>';
  svg+='<text class="read" x="158.6" y="137">'+(solo?'PLAY':'FIRST TO')+'</text><text class="large" x="154" y="195">'+games+'</text><text class="read" x="158.6" y="218">'+(solo?'GAME':'WIN')+(games===1?'':'S')+'</text></g></svg>';
  return '<div class="wheel"><div class="bezel" aria-hidden="true"></div>'+svg+'</div>';
}
function setupMeta(){
  let players=roster.filter(Boolean);
  const flag='<svg class="flag" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 21.5V3.25Q8.2 1.8 12 3.5T21 3V14q-4.7 2-9 .5T3.5 14"/><path d="M4 3.6Q6 3 8 3v5.2q-2-.2-4 .55zM8 8.2q2 .2 4 1v4.5q-2-.7-4-.7zm4-4.4q2 1.1 4 1v5q-2 .1-4-.68zM16 9.8q2 .1 5-1v5q-3 1-5 1z" fill="currentColor" stroke="none"/></svg>';
  let detail=stage==='length'?'<div class="playersMini" aria-hidden="true">'+players.map(p=>p.avatar).join('')+'</div><span class="playerCount"><b>'+players.length+'</b> PLAYER'+(players.length===1?'':'S')+'</span>':flag+(solo?countText(games,'GAME'):'FIRST TO '+games);
  return '<div class="meta"><div class="mode">'+({classic:trophy,turbo,practice:target})[mode]+titles[mode]+'</div><div class="detail">'+detail+'</div></div>';
}
function sequence(){
  const n=order.length;
  const arrows='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';
  const rotateIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 11a9 9 0 0 1 15-6l2 2m.5-5v5.5H15M21 13a9 9 0 0 1-15 6l-2-2m-.5 5v-5.5H9"/></svg>';
  let rows=order.map((p,i)=>{
    const move=btn('up'+i,'move up',arrows,'Move '+p.name+' earlier',i===0)+btn('down'+i,'move down',arrows,'Move '+p.name+' later',i===n-1);
    return '<li class="turn'+(!i?' starter':'')+'"><span class="position">'+label(i)+'</span>'+p.avatar+'<span class="who"><strong title="'+html(p.name)+'">'+html(p.name)+'</strong>'+(!i?'<small>THROWS FIRST</small>':'')+'</span>'+(n===1?'':'<div class="moves">'+move+'</div>')+'</li>';
  }).join('');
  const policy=solo?'<div class="rule practiceRule">'+target+'<span><strong>'+(n===1?'SOLO PRACTICE':'MANUAL ORDER')+'</strong><small>'+(n===1?'You take every turn.':games===1?'Set the order for this game.':'Choose the order before each game.')+'</small></span></div>':
  '<button type="button" data-action="auto" class="rule" role="switch" aria-label="Auto Rotate" aria-describedby="ruleText" aria-checked="'+auto+'">'+rotateIcon+'<span><strong>AUTO ROTATE</strong><small id="ruleText">'+(auto?'The next player starts each game.':'Choose who starts each game.')+'</small></span><i class="toggle">'+(auto?'ON':'OFF')+'</i></button>';
  return '<div class="board sequence" data-total="'+n+'"><div class="scorehead"><strong>GAME 1</strong><i></i><div class="howmany">'+countText(n,'PLAYER')+'</div></div><ol class="turns" aria-label="Throw order">'+rows+'</ol>'+policy+'</div>';
}
function drawSetup(){
  const length=stage==='length',title=length?'MATCH LENGTH':'THROW ORDER';
  const desc=length?(solo?'Play '+games+' practice game'+(games===1?'':'s')+'.':'Win '+games+' game'+(games===1?'':'s')+' to take the match.'):order.length===1?'Ready to practise.':'Use the arrows to change the order.';
  const footer='<div class="hint ready" role="status">'+(!length&&order.length===1?go:'')+desc+'</div><div class="foot">'+btn(length?'players':'length','panel night prev',back+'BACK')+btn(length?'order':'start','panel progression '+(solo?'cool':'hot'),(length?'SET THROW ORDER':'START GAME')+chevs)+'</div>';
  root.dataset.stage=stage;
  if(!base.firstElementChild)base.innerHTML='<div class="mast"><img alt="Shateki Quest" src="'+crest+'"></div><div class="heading"><i></i><h1></h1><i></i></div>';
  base.querySelector('h1').textContent=title;
  while(base.children.length>2)base.lastElementChild.remove();
  base.insertAdjacentHTML('beforeend',setupMeta()+(length?dial():sequence())+footer);
  if(length){
    base.querySelectorAll('[data-n]').forEach(el=>{
      const select=(i,focus=false)=>{
        if(games===i)return;const previousChoice=games;games=i;drawSetup();dialIn(previousChoice);
        if(focus)base.querySelector('[data-n="'+i+'"]').focus({preventScroll:true});
      };
      el.onclick=()=>select(Number(el.dataset.n));
      el.onkeydown=e=>{
        const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key];
        if(dir||e.key==='Enter'||e.key===' '){
          e.preventDefault();select(((Number(el.dataset.n)-1+(dir||0)+5)%5)+1,true);
        }
      };
    })
  }
}
function setupAction(a){
  if(['length','order','players'].includes(a))return navigate(a);
  if(a==='start'){game.start(order,games,auto);return}
  if(a==='auto'){auto=!auto;drawSetup();switchSlide(auto);base.querySelector('[data-action="auto"]').focus({preventScroll:true});return}
  if(/^(up|down)\d$/.test(a)){
    const i=Number(a.slice(-1)),up=a.startsWith('up'),j=i+(up?-1:1);
    if(!order[i]||!order[j])return;
    [order[i],order[j]]=[order[j],order[i]];
    drawSetup();
    animateSwap(i,j);
    const row=base.querySelectorAll('.turn')[j];
    (row.querySelector((up?'.up':'.down')+':enabled')||row.querySelector('button:enabled')).focus({preventScroll:true})
  }
}

const home=document.querySelector('main.B');
const pref=matchMedia('(prefers-reduced-motion: reduce)');
let inView='opening';
const preferenceSignal=Object.assign(new EventTarget(),{matches:pref.matches});
const reduced=()=>preferenceSignal.matches;
function report(view){inView=view;auditorium.state(view);printer.show(view==='home')}
function syncMotion(){
  preferenceSignal.matches=pref.matches;
  document.body.classList.toggle('quiet',reduced());
  if(reduced()){
    document.getAnimations?.().forEach(a=>{if(!a.animationName)a.cancel()});
     }
  preferenceSignal.dispatchEvent(new Event('change'));;
}
pref.addEventListener('change',syncMotion)
function playMotion(el,frames,duration=235,delay=0,easing='cubic-bezier(.2,.8,.23,1)'){
 if(!el||reduced()||!el.animate)return;
 return el.animate(frames,{duration,delay,easing,fill:'backwards'})
}
function animateIn(el,x=0,y=0,duration=255,delay=0){
 playMotion(el,[{opacity:.03,transform:'translate3d('+x+'px,'+y+'px,0)'},{opacity:1,transform:'none'}],duration,delay)
}
function fade(el,ms=230,delay=0){playMotion(el,[{opacity:.08},{opacity:1}],ms,delay)}
function glint(el,reverse=false){
 if(!el||reduced())return;
 el.querySelector('.glint')?.remove();
 const streak=document.createElement('i');streak.className='glint';streak.setAttribute('aria-hidden','true');el.append(streak);
 const dir=reverse?-1:1;
 const a=playMotion(streak,[{transform:'translateX('+(-105*dir)+'%)'},{transform:'translateX('+(105*dir)+'%)'}],430,0,'cubic-bezier(.33,.01,.22,1)');
 if(a)a.onfinish=a.oncancel=()=>streak.remove();else streak.remove();
}
function homeEntry(){
 if(!home.hidden){
  report('home');fade(home.querySelector('section'),280);
  fade(home.querySelector('.vide'),270,70);fade(home.querySelector('.nav'),260,110);
  glint(home.querySelector('.hero'));home.querySelector('#startGameBtn')?.focus({preventScroll:true})
 }
}
function playerIn(at){
 base.querySelectorAll('.grid .in .portrait,.grid .in .placeholder').forEach((el,i)=>animateIn(el,-5,0,185,i*19))
 glint(base.querySelector('.grid .slot.focus'))
}
function crestFlight(from,to){
 if(!from||!to||reduced())return
 const end=to.getBoundingClientRect()
 if(!from.height||!end.height)return;
 const size=Math.min(from.width,from.height)/Math.min(end.width,end.height)
 const y=(from.top+from.height/2)-(end.top+end.height/2)
 playMotion(to,[{transform:'translate(-50%,-50%) translateY('+y+'px) scale('+size+')'},{transform:'translate(-50%,-50%) translateY(0) scale(1)'}],340)
}
const newGame=home.querySelector('#startGameBtn')
const gameSelect=home.querySelector('#gameSelect')
const gameArcs=gameSelect.querySelector('canvas').getContext('2d')
const options=[...gameSelect.querySelectorAll('[data-pick]')]
function selectGame(fromPlayers=false){
 const origin=fromPlayers?base.querySelector('.mast img'):home.querySelector('.hero img')
 const from=origin.getBoundingClientRect()
 if(screen)hide()
 if(fromPlayers)game.home()
 clearEffects()
 root.hidden=true
 home.hidden=false
 home.classList.add('choosing')
 report('select')
 const heading=gameSelect.querySelector('h1')
 animateIn(heading,fromPlayers?-16:16,0)
 glint(gameSelect.querySelector('.heading'),fromPlayers)
 options.forEach((el,i)=>{
   run(el,cue.lock,k=>({transform:'translateX('+((1-k)*(fromPlayers?-25:25))+'px)',
     opacity:Math.min(1,k*1.7)}),30+i*46)
 })
 fade(gameSelect.querySelector('.prev'),180,130)
 crestFlight(from,home.querySelector('.hero img'))
 const focus=fromPlayers?options.find(el=>el.dataset.pick===mode):heading
 focus.focus({preventScroll:true})
}
function returnHome(){
 const logo=home.querySelector('.hero img'),from=logo.getBoundingClientRect()
 home.classList.remove('choosing')
 homeEntry()
 showHome(from)
 crestFlight(from,logo)
}
function begin(m){
 if(home.hidden || !home.classList.contains('choosing') || !game.begin(m))return;
 if(screen)hide();
 roster.fill(null);order=[];snapshot=[];auto=true;games=3;selection=[]
 mode=m;solo=m==='practice';minimum=solo?1:2;
 root.className='ps '+m;stage='players';previous='';base.replaceChildren();
 const origin=home.hidden?null:home.querySelector('.hero img').getBoundingClientRect();home.hidden=true;home.classList.remove('choosing');root.hidden=false;draw();animateStage('home');crestFlight(origin,base.querySelector('.mast img'));
 const h=base.querySelector('h1');h.tabIndex=-1;h.focus({preventScroll:true})
}
function wire(el,action,label){
 el.setAttribute('role','button');el.setAttribute('tabindex','0');
 if(label)el.setAttribute('aria-label',label)
 el.addEventListener('click',action)
 el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();action()}})
}
home.querySelector('.hero').insertAdjacentHTML('afterbegin','<div class="rays" aria-hidden="true"><i></i><i></i></div>');
newGame.onclick=()=>selectGame()
gameSelect.querySelector('.prev').onclick=returnHome
for(const el of options)el.onclick=()=>begin(el.dataset.pick)
document.addEventListener('keydown',e=>{
 if(e.key==='Escape' && !e.defaultPrevented && !home.hidden && home.classList.contains('choosing')){
  e.preventDefault()
  returnHome()
 }
})

// The intro and the live set share the same procedural noise, optical falloff and LED grid.
const auditorium=(()=>{
 const canvas=document.getElementById('arena')
 let choosing=false,charged=false,gl,program,timeLoc,resLoc,keyLoc,pearlLoc,energyLoc,pitchLoc,raf=0,last=0,life=1.44,hit=0,clock=0,level=0,paused=false
 const tints={home:[1,.207,.028,.068,.234,.95],classic:[1,.236,.018,.1,.218,.54],turbo:[.075,.31,1,.048,.38,1],practice:[.02,.82,.585,.01,.34,.54]}
 let shade=tints.home.slice(),dest=shade.slice(),lastColour='',pending=false
 const shader='precision highp float;uniform sampler2D runway;uniform vec2 size;uniform vec3 key,rim;uniform float t,energy,pitch;'+fragment.slice(fragment.indexOf('float hash'),fragment.indexOf('void main')).replace('i<5','i<4')+`
 void main(){
   vec2 uv=gl_FragCoord.xy/size;uv.y=1.-uv.y;
   float x=uv.x-.5, y=uv.y;
   vec2 q=vec2(x*2.92,y*5.4)+vec2(-.104*t,-.157*t);
   vec2 warp=vec2(fBm(q*.69+.11*t),fBm(q*.87+vec2(37.,.156*t)));
   float n=fBm(q+warp*2.65+vec2(.0,.12*t));
   float curl=fBm(q*1.8+3.2*warp+n*2.);
   float plumes=pow(clamp(.74*n+.55*curl-.23,0.,1.),2.6)*5.5;
   float halo=exp(-pow(abs((y-pitch)*6.6),1.6));
   float mixA=rr(.19,.46,abs(x+.085*cos(.85*t+5.*y))+.14*(warp.x-.47)+.07*sin(.76*t+x*5.));
   vec3 tint=mix(key,rim,mixA);
   float scroll=fract(.137*t+.094);
   float bloom=rr(.45,.61,scroll)*(1.-rr(.74,.95,scroll));
   tint=mix(tint,mix(vec3(.89,.035,.60),vec3(.02,.49,1.),rr(.032,.23,y+.11*(n-.45))),.46*bloom);
   vec3 white=vec3(.69,.84,1.);
   vec3 c=vec3(.011,.025,.061)+vec3(.02,.047,.1)*n;
   c+=tint*plumes*(.108+.63*halo)+white*plumes*plumes*.051*halo;
   c+=key*(.175+.15*energy)*halo*beam(x,.33);
   float s=y-.17;
   float width=.58+.59*(y-.09)+.006*sin(.57*t);
   float shift=.006*sin(.72*t+.3);
   vec2 plane=vec2((x-shift)/width+.5,.5+.67*(y-.26)/width);
   float e=abs(plane.x-.5)-.5;
   vec2 st=vec2(plane.x,fract((plane.y-.35)*1.02+scroll));
   vec4 face=texture2D(runway,st);
   c+=face.rgb*face.a*(.37+.14*halo)*(.71+.28*n)*(1.-rr(-.022,.0,e));
   c+=tint*plumes*bloom*.24*halo;
   float railY=plane.y*9.5;
   float cell=fract(railY);
   float d=abs(cell-.50+1.42*(e-.08));
   float railing=rr(.0,.012,e)*(1.-rr(.2,.226,e));
   vec3 strip=mix(key,rim,step(.5,fract(floor(railY)*.5)));strip*=.54+.55*pow(.5+.5*cos(railY*1.7-2.75*t),2.);
   vec3 side=vec3(.004,.009,.032)+.76*rim*plumes;
   side+=vec3(.02,.054,.096)*noise(floor(plane*vec2(31,68)));
   side+=vec3(.31,.62,1.)*rr(.95,1.,hash(floor(plane*vec2(94.,144.))))*(.6+.39*cos(railY*10.+1.7*t));
   side=mix(side,vec3(.007,.015,.03)+vec3(.023,.04,.09)*cell,railing*.89);
   side+=strip*(beam(d,.112)*.78+2.6*beam(d,.019)+beam(d-.083,.008))*rr(.008,.028,e)*(1.-rr(.174,.19,e));
   side+=vec3(.38,.5,.69)*(beam(e-.20,.003)+beam(e-.026,.002));
   side+=rim*.23*beam(abs(cell-.5)-.49,.015);
   float lamp=length(vec2(e-.168,(cell-.16)*.24));
   side+=vec3(.65,.84,1.)*(beam(lamp,.026)+2.*(1.-rr(.01,.02,lamp)));
   c=mix(c,side,rr(-.003,.002,e)*.9);
   c+=mix(key,rim,.57)*(beam(e,.03)*.18+beam(e,.0027)*1.1);
   float crossA=x+.386-(s+.09)*(.77+1.45*sin(.77*t+.1));
   float crossB=x-.411+(s+.13)*(1.05+1.22*cos(.57*t));
   float shine=beam(crossA,.091)+.37*beam(crossA-.109,.021)+beam(crossB,.062);
   c+=mix(white,tint,.68)*shine*(.11+.29*halo)*(.26+n*1.1);
   c+=tint*(.29+n*.26)*beam(s-.014-.082*x,.053)*energy;
   c+=(key*.48+white*.52)*halo*(.264*beam(y-pitch+.055*x,.002)+.21*beam(y-pitch+.055*x,.019));
   c+=rim*.24*beam(abs(x)-.495,.033)*(.62+.38*sin(t*1.9+y*16.));
   c=mix(c,vec3(.006,.016,.048),rr(.16,.64,y)*.76);
   c*=1.-.58*smoothstep(.30,.64,x*x+(y-.45)*(y-.45));
   c+=(hash(gl_FragCoord.xy)-.5)*.026;
   gl_FragColor=vec4(c,1.);
 }`
 function size(){
   const w=Math.round(Math.min(468,innerWidth*(devicePixelRatio>1?1.19:.91))*(level===0?1:level===1?.79:.62))
   const h=Math.round(w*innerHeight/innerWidth)
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   gl.viewport(0,0,w,h);gl.uniform2f(resLoc,w,h)
 }
 function paint(){
   if(choosing && !paused)discharge.select(gameArcs,life,hit)
   if(charged&&!paused&&!reduced())discharge.menu(life,hit)
   if(!gl||!program||gl.isContextLost())return
   gl.uniform1f(timeLoc,life);gl.uniform1f(energyLoc,hit);
   gl.uniform1f(pitchLoc,innerHeight<610?.121:.139)
   gl.uniform3f(keyLoc,...shade.slice(0,3));gl.uniform3f(pearlLoc,...shade.slice(3))
   gl.drawArrays(gl.TRIANGLES,0,3)
 }
 function init(){
   gl=canvas.getContext('webgl',{antialias:false,alpha:false,depth:false,stencil:false,powerPreference:'low-power',preserveDrawingBuffer:false})
   if(!gl)return
   program=gl.createProgram()
   function attach(type,src){
     const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s)
     if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s))
     gl.attachShader(program,s);gl.deleteShader(s)
   }
   attach(gl.VERTEX_SHADER,'attribute vec2 pos;void main(){gl_Position=vec4(pos,0.,1.);}')
   attach(gl.FRAGMENT_SHADER,shader)
   gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
   gl.useProgram(program)
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
   const a=gl.getAttribLocation(program,'pos')
   gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0)
   ;[timeLoc,resLoc,keyLoc,pearlLoc,energyLoc,pitchLoc]=['t','size','key','rim','energy','pitch'].map(k=>gl.getUniformLocation(program,k))
   const roll=document.createElement('canvas')
   roll.width=512;roll.height=2048
   const ctx=roll.getContext('2d')
   ctx.save();ctx.scale(512/720,512/720)
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=1.6
   ctx.font='800 135px SQIntroBody';ctx.fillStyle='#e0ecff'
   for(const [i,letter] of Array.from('SHATEKI QUEST').entries()){
     ctx.fillText(letter,360,86+i*119,159)
   }
   ctx.save();ctx.translate(0,1560)
   ctx.beginPath();ctx.rect(0,0,720,1200);ctx.clip()
   drawArt(ctx,2.53,720,1536,[])
   ctx.restore()
   for(const sign of [-1,1]){
    ctx.save();ctx.translate(360+sign*270,1440);ctx.rotate(sign*Math.PI*.5)
    ctx.font='800 57px SQIntroDisplay';ctx.strokeStyle='#e0f2ff';ctx.lineWidth=2.1
    for(let i=-2;i<3;i++)ctx.strokeText('SHATEKI QUEST',i*600,0,536)
    ctx.restore()
   }
   ctx.restore()
   const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,roll);gl.generateMipmap(gl.TEXTURE_2D)
   size();paint();document.body.classList.add('onSet')
 }
 function idle(){return document.hidden||paused||reduced()}
 function stop(){cancelAnimationFrame(raf);raf=last=0}
 let slow=0
 function tick(now){
   raf=0;if(idle()||(!program&&!charged&&!choosing))return;
   if(!last||now-last>=(level===2?41:32)){
    const elapsed=last?now-last:33;
    if(elapsed>51&&elapsed<190){slow++}else slow=Math.max(0,slow-.35)
    if(slow>8&&level<2){level++;size();slow=0}
    const delta=Math.max(0,Math.min(.08,elapsed/1000));last=now;
    life+=delta;hit*=Math.exp(-5.8*delta)
    shade=shade.map((v,i)=>v+(dest[i]-v)*(1-Math.exp(-11*delta)))
    paint()
   }
   raf=requestAnimationFrame(tick)
 }
 function start(){if((program||charged||choosing)&&!idle()&&!raf)raf=requestAnimationFrame(tick)}
 function prepare(){
  if(pending)return
  pending=true
  try{init()}catch(e){program=null;document.body.classList.remove('onSet');console.warn(e)}
 }
 function state(view){
   paused=['opening','reveal'].includes(view)
   if(paused){stop();return}
   choosing=view==='select'
   const colour=view==='home'||choosing?'home':mode
   charged=colour==='turbo'
   dest=tints[colour]
   if(reduced()||!lastColour)shade=dest.slice()
   if(lastColour!==colour&&!reduced())hit=.86
   lastColour=colour
   prepare()
   if(choosing&&!reduced())discharge.select(gameArcs,life,hit)
   if(charged&&!reduced())discharge.menu(life,hit)
   if(reduced()){stop();hit=0;paint()}else start()
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stop();program=null;document.body.classList.remove('onSet')})
 canvas.addEventListener('webglcontextrestored',()=>{pending=false;state(inView)})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else start()})
 window.addEventListener('resize',()=>{if(program){size();paint()}})
 preferenceSignal.addEventListener('change',()=>state(inView))
 return {state,prepare,beat:(strength=.72)=>{if(!reduced())hit=Math.max(hit,strength)}}
})()

// Short input feedback, continuous light, and reversible on-air cuts.
const duration=frames=>(frames.length-1)*1000/60
const run=(el,seq,calc,delay=0)=>playMotion(el,seq.map((k,i)=>calc(k,i/Math.max(1,seq.length-1))),duration(seq),delay,'linear')
const finishEffect=(el,animation)=>{
 if(!animation){el.remove();return}
 animation.onfinish=animation.oncancel=()=>el.remove()
}
let outgoing=null
function rememberField(){
 clearEffects()
 const field=base.querySelector('.board,.wheel')
 if(reduced()||!field||root.hidden)return
 const {left,top,width,height}=field.getBoundingClientRect()
 const layer=document.createElement('div')
 layer.className='body previousField';layer.inert=true;layer.setAttribute('aria-hidden','true')
 Object.assign(layer.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'})
 layer.append(field);root.append(layer)
 for(const el of field.querySelectorAll('[data-action],[data-n],button')){el.removeAttribute('data-action');el.removeAttribute('data-n');el.setAttribute('tabindex','-1')}
 outgoing=layer
}
function clearEffects(){
 root.querySelectorAll('.previousField,.cutLine,.sheetGhost').forEach(el=>el.remove())
 outgoing=null
}
function aperture(current,direction){
 if(reduced()||!current)return
 const bar=document.createElement('div')
 bar.className='cutLine';bar.setAttribute('aria-hidden','true');
 const rect=current.getBoundingClientRect()
 Object.assign(bar.style,{left:rect.left+'px',width:rect.width+'px',top:rect.top+'px',height:rect.height+'px'})
 bar.innerHTML='<div><b></b></div>';root.append(bar)
 const boundary=(k,old=false)=>{
  const a=-21+k*141,b=a+19
  function pt(x,y){return (direction===1?x:100-x)+'% '+y+'%'}
  const s=old?145:-45
  return 'polygon('+[pt(s,-16),pt(b+4,-16),pt(a-4,116),pt(s,116)].join(',')+')'
 }
 if(outgoing){
   const prev=outgoing;outgoing=null;
   finishEffect(prev,run(prev,cue.cut,(k,u)=>({clipPath:boundary(k,true),opacity:Math.min(1,(1-u)*2)})))
 }
 run(current,cue.cut,k=>({clipPath:boundary(k)}))
 const pane=bar.firstElementChild
 const effect=run(pane,cue.cut,(k,u)=>({
   opacity:Math.min(1,Math.min(u,1-u)*4.6),
   transform:'translateX('+((direction>0?(-11.5+141*k):(111.5-141*k)))+'%)'
 }))
 if(direction<0)pane.firstChild.style.transform='skewX(9deg) scaleX(-1)'
 finishEffect(bar,effect)
}
function animateStage(out){
 const route=['home','players','length','order'],dir=route.indexOf(out)>route.indexOf(stage)?-1:1
 report(stage);auditorium.beat(.86)
 const title=base.querySelector('h1')
 run(title,cue.lock,k=>({transform:'translate3d('+(1-k)*dir*23+'px,0,0)',opacity:Math.min(1,k*1.9)}))
 glint(base.querySelector('.heading'),dir<0)
 const meta=base.querySelector('.meta')
 fade(meta.querySelector('.detail,.register'),215,50)
 if(out==='home')animateIn(meta,0,7,240)
 const field=base.querySelector('.board,.wheel')
 aperture(field,dir)
 if(stage==='length'){
   run(base.querySelector('.dial'),cue.lock,k=>({transform:'scale('+(.942+.058*k)+')'}),40)
   dialIn()
 }else{
   base.querySelectorAll('.grid .slot,.turn').forEach((row,i)=>{
     const delay=47+i*21
     run(row,cue.glide,k=>({opacity:.36+.64*k,transform:'translateX('+dir*9*(1-k)+'px)'}),delay)
   })
 }
 fade(base.querySelector('.hint'),225,100);fade(base.querySelector('.progression'),195,70)
}
function showHome(from){
 clearEffects();if(!from||reduced())return;
 home.querySelectorAll('section,.vide,.nav').forEach((v,i)=>run(v,cue.lock,k=>({transform:'translateY('+(1-k)*[10,15,18][i]+'px)'}),i*34))
}
function dialIn(prev){
 if(reduced())return;
 const dial=base.querySelector('.dial'),hub=dial.querySelector('.large')
 const selected=dial.querySelector('[aria-pressed=true]')
 run(hub,cue.select,k=>({transform:'scale('+(.8+.2*k)+')',opacity:Math.min(1,.28+.92*k)}))
 const keycap=selected.querySelector('.keycap')
 playMotion(keycap,[{opacity:.54,filter:'brightness(1.52)'},{opacity:1,filter:'brightness(1)'}],240)
 if(!prev)return
 const d=((prev-games+7)%5-2)*72
 const led=selected.querySelector('.indicator')
 run(led,cue.lock,k=>({transform:'rotate('+(d*(1-k))+'deg)'}))
 const digit=selected.querySelector('.digit')
 run(digit,cue.select,k=>({transform:'scale('+(.84+.16*k)+')'}))
}
function animateSwap(i,j){
 const rows=base.querySelectorAll('.turn'),dy=rows[j].offsetTop-rows[i].offsetTop
 for(const n of [i,j]){
   const dir=n===i?1:-1
   for(const el of rows[n].querySelectorAll('.portrait,.who,.placeholder')){
    run(el,cue.lock,(k,u)=>({opacity:1-.32*Math.sin(Math.PI*u),transform:'translate3d('+(-dir*Math.sin(Math.PI*u)*6)+'px,'+dir*dy*(1-k)+'px,0)'}))
   }
 }
 glint(rows[j])
}
function sheetIn(was,to){
 if(reduced())return
 const cover=modals.querySelector('.cover'),drawer=cover.querySelector('.drawer')
 const back=was&&to==='choose'?-1:1
 if(!was)fade(cover,175)
 if(!was||to==='saved'){
  run(drawer,cue.lock,k=>({transform:'translate3d(0,'+(1-k)*(to==='saved'?72:24)+'px,0) scale('+(.975+.025*k)+')',opacity:Math.min(1,.54+.84*k)}))
 }else animateIn(drawer,back*21,0,210)
 drawer.querySelectorAll('.action,.commit').forEach((el,i)=>fade(el,180,90+i*41))
}
function sheetOut(){
 if(reduced())return
 const old=modals.firstElementChild;if(!old)return
 old.classList.add('sheetGhost');old.inert=true;old.setAttribute('aria-hidden','true')
 old.querySelectorAll('[id],[data-action]').forEach(el=>{el.removeAttribute('id');el.removeAttribute('data-action')})
 root.append(old)
 const drawer=old.firstElementChild
 playMotion(drawer,[{transform:'none'},{transform:'translateY(30px) scale(.974)'}],175)
 finishEffect(old,playMotion(old,[{opacity:1},{opacity:0}],158))
}
function lightPick(action){
 const cell=modals.querySelector('[data-action="'+action+'"]')
 if(!cell)return
 glint(cell);run(cell.querySelector('.mark'),cue.select,k=>({transform:'scale('+(.58+.42*k)+')'}))
 fade(modals.querySelector('.commit'),135)
}
function rosterPop(ids){
 ids.forEach((n,i)=>{
   const row=base.querySelectorAll('.grid .slot')[n];if(!row)return
   run(row,cue.glide,k=>({transform:'translateX('+11*(k-1)+'px)',opacity:.36+.64*k}),60+i*39)
 })
}
function switchSlide(on){
 const el=base.querySelector('.toggle')
 if(!el||reduced())return
 el.classList.add(on?'turnedOn':'turnedOff')
}
const selector='button,[role="button"]'
let active=null
function release(){
 if(!active)return
 active.classList.remove('depressed')
 active=null
}
function press(el){
 release()
 if(reduced()||!el||el.disabled||el.closest('[inert],#sqOpening,.reveal'))return
 active=el;el.classList.add('depressed')
}
document.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)press(e.target.closest(selector))},{capture:true,passive:true})
for(const ev of ['pointerup','pointercancel','lostpointercapture','blur','keyup'])window.addEventListener(ev,release,true)
document.addEventListener('keydown',e=>{if(!e.repeat&&(e.key==='Enter'||e.key===' '))press(e.target.closest(selector))},true)
document.addEventListener('click',e=>{
 const el=e.target.closest(selector)
 if(!el||el.disabled||reduced()||el.closest('.reveal,#sqOpening,[inert]'))return
 const rect=el.getBoundingClientRect();if(!rect.width)return
 auditorium.beat(el.closest('.foot,.formats,section')?1:.54)
 if(el.tagName.toLowerCase()!=='g'){
  const pulse=document.createElement('div');pulse.className='pressFlash';pulse.setAttribute('aria-hidden','true')
  Object.assign(pulse.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',color:getComputedStyle(el).getPropertyValue('--accent')||'#fff'})
  if(el.classList.contains('panel'))pulse.classList.add('angled')
  document.body.append(pulse)
  finishEffect(pulse,playMotion(pulse,[{opacity:.92},{opacity:.25,offset:.35},{opacity:0}],185,0,'ease-out'))
 }
},true)
preferenceSignal.addEventListener('change',()=>{if(reduced()){release();clearEffects()}})
const plateCache=new Image;plateCache.src=metalPlate

document.documentElement.style.setProperty('--rim-plate','url("'+metalPlate+'")')
Promise.all([document.fonts.load('800 54px SQIntroDisplay'),document.fonts.load('800 54px SQIntroBody')]).catch(()=>{}).then(()=>requestAnimationFrame(()=>auditorium.prepare()))

// The host owns the feed, navigation and the entire secure game lifecycle.
const [hub,stats,league]=home.querySelectorAll('.nav>div')
const [admin,version]=home.querySelectorAll('footer span')
const pause=home.querySelector('.pause'),pauseIcon=pause.innerHTML
const resume=document.createElement('button')
resume.type='button';resume.className='resume';resume.hidden=true
resume.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M6 3v18l15-9Z"/></svg>CONTINUE GAME'
resume.onclick=()=>game.open('resume')
home.querySelector('section').append(resume)
if(game.guest){
  const nav=home.querySelector('.nav')
  nav.replaceChildren(hub)
  nav.style.gridTemplateColumns='1fr'
  hub.style.cssText='width:100%;max-width:none;justify-content:center;flex:1'
  hub.textContent='‹‹ EXIT GAME'
  wire(hub,game.exitGuest,'Exit game')
  admin.style.display='none'
  const feed=home.querySelector('.vide')
  feed.style.visibility='hidden'
  feed.inert=true
  const note=document.createElement('div')
  note.textContent='GUEST MODE · RESULTS ARE NOT SAVED'
  note.style.cssText='position:absolute;top:67%;width:100%;text-align:center;font:700 3vw system-ui;color:#9dbbdd;letter-spacing:.05em'
  home.append(note)
}else wire(hub,()=>game.open('playerHubBtn'),'Player Hub')
wire(stats,()=>game.open('playerStatsBtn'),'Stats')
wire(league,()=>game.open('leagueRankingsBtn'),'League')
wire(admin,()=>game.open('admin'),'Admin')
if(!game.guest){
  const top=home.querySelector('.vide .top'),notice=document.createElement('button')
  notice.hidden=true
  notice.type='button'
  notice.style.cssText='background:#ffad54;color:#111b2b;border:0;border-radius:4px;padding:.3em .5em;font:inherit;letter-spacing:0;cursor:pointer'
  top.insertBefore(notice,top.querySelector('.line'))
  notice.onclick=()=>parent.document.querySelector('[data-review-players]')?.click()
  let expiry
  const update=n=>{
    clearTimeout(expiry)
    notice.hidden=!(n>0)
    top.querySelector('.feedTitle').hidden=n>0
    notice.textContent=n>0?n+' WAITING':''
    if(n>0)expiry=setTimeout(()=>update(null),65000)
  }
  const changed=e=>update(e.detail)
  parent.addEventListener('sq:requests',changed)
  const check=()=>{
    if(home.hidden||parent.document.hidden||!parent.SQ_ENTRY?.active)return
    try{if(parent.localStorage.getItem('sq.admin.auth.v1'))parent.sqAdminCount?.()}catch{update(null)}
  }
  const timer=setInterval(check,60000)
  const observer=new MutationObserver(()=>{if(!home.hidden)check()})
  observer.observe(home,{attributes:true,attributeFilter:['hidden']})
  parent.document.addEventListener('visibilitychange',check)
  window.addEventListener('pagehide',()=>{
    clearInterval(timer);clearTimeout(expiry);observer.disconnect()
    parent.removeEventListener('sq:requests',changed)
    parent.document.removeEventListener('visibilitychange',check)
  },{once:true})
  check()
}
wire(version,()=>game.open('sqReleaseVersionBtn'),'Release notes')
wire(pause,()=>game.open('homeLivePauseBtn'),'Pause live updates')
const display=home.querySelector('.display')
const roll=display.appendChild(document.createElement('div'))
roll.className='videRoll'
function feedHeading(mode,result){
  if(!mode)return ''
  const heading='<div class="key">'+html(mode.toUpperCase())+'</div>'
  if(!result)return '<div class="matchHead">'+heading+'</div>'
  const medals=result.medals.map(({icon,name})=>'<span>'+html(icon)+' '+html(name)+'</span>').join(' ')
  return '<div class="matchHead podium" role="group" aria-label="'+html(result.label)+'">'+
    heading+'<b>RESULT</b><div class="scores">'+medals+'</div></div>'
}
function feedLine({kind,badge,text,time,score,winner,label}){
  if(kind){
    const chip=badge?'<b>'+html(badge)+'</b> ':''
    const detail=badge==='NEW GAME RECORD SCORE' && text ?
      '<span class="recordDetail">'+html(text)+'</span>' : html(text)
    return '<div class="lineup event '+kind+'">'+chip+detail+'</div>'
  }
  let names=html(score)
  if(winner){
    // Only colour an explicit winner supplied by the printer.
    const lead=html(winner).replace(/ (\(\d+\))$/,' <b>$1</b>')
    const rest=score.slice(winner.length).trim().split(/\s+/)
    const versus=rest.shift()
    const opponents=rest.join(' ').split(/\)\s*,\s*/)
    names='<strong>'+lead+'</strong> <small>'+html(versus)+'</small> '+
      opponents.map((p,i)=>'<span>'+html(p)+(i<opponents.length-1?'),':'')+'</span>').join(' ')
  }
  const description=label?' role="group" aria-label="'+html(label)+'"':''
  return '<div class="lineup"'+description+'><time>'+html(time)+'</time><div class="scores">'+names+'</div></div>'
}

// Fit from the newest update back, reserving each known date and match
// heading once. A score and its attached records always scroll off together.
function fitFeed(){
  const height=display.getBoundingClientRect().height
  if(!height)return
  const style=getComputedStyle(display)
  let room=height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)
  for(const node of display.querySelectorAll('[hidden]'))node.hidden=false
  const rows=[]
  let date
  for(const group of roll.children){
    if(group.firstElementChild.classList.contains('date'))date=group
    const entries=group.querySelectorAll('.entry')
    if(entries.length){
      for(const entry of entries)rows.push({date,group,entry})
    }else rows.push({date,group})
  }
  const visible=new Set()
  for(const {date,group,entry} of rows.reverse()){
    if(!visible.has(group))room-=group.firstElementChild.getBoundingClientRect().height
    if(date && date!==group && !visible.has(date))room-=date.getBoundingClientRect().height
    if(entry)room-=entry.getBoundingClientRect().height
    if(room < -.5 && visible.size)break
    if(date)visible.add(date)
    visible.add(group)
    if(entry)visible.add(entry)
  }
  for(const {group,entry} of rows){
    group.hidden=!visible.has(group)
    if(entry)entry.hidden=!visible.has(entry)
  }
}
new ResizeObserver(fitFeed).observe(display)
document.fonts.ready.then(fitFeed)
const printer=createVidePrinter(roll,renderFeed,fitFeed,preferenceSignal)
let lastFeed=''
function feed(groups,paused){
  pause.setAttribute('aria-pressed',String(paused))
  if(paused!==home.classList.contains('paused')){
    home.classList.toggle('paused',paused)
    printer.pause(paused)
    pause.setAttribute('aria-label',paused?'Resume live updates':'Pause live updates')
    pause.innerHTML=paused?'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 3v18l15-9Z"/></svg>':pauseIcon
    home.querySelector('.feedTitle').textContent=paused?'PAUSED':'LIVE UPDATES'
  }
  if(paused && lastFeed)return
  const next=JSON.stringify(groups)
  if(next===lastFeed)return
  lastFeed=next
  printer.update(groups)
}
function renderFeed(groups){
  groups.forEach(({mode,rows,result},i)=>{
    let group=roll.children[i]
    if(!group){
      group=document.createElement('div')
      roll.append(group)
    }
    const markup=mode ? feedHeading(mode,result)+rows.map(row=>
      '<div class="entry">'+feedLine(row)+row.announcements.map(feedLine).join('')+'</div>'
    ).join('') : feedLine(rows[0])
    if(group.feedMarkup===markup)return
    group.className='cluster '+(mode||'bulletin')
    group.innerHTML=markup
    group.feedMarkup=markup
  })
  while(roll.children.length>groups.length)roll.lastElementChild.remove()
}
syncMotion()
game.connect(window,{
  display(isHome,paused){
    document.body.classList.toggle('suspended',paused)
    if(paused){report('reveal');return}
    if(isHome){
      if(home.classList.contains('choosing')){ report('select');return }
      if(screen)hide()
      root.hidden=true;home.hidden=false
      homeEntry()
    }else if(!root.hidden){
      report(stage)
      base.querySelector('[data-action=start]')?.focus({preventScroll:true})
    }
  },
  controls(canResume,text,label){
    resume.hidden=!canResume
    home.classList.toggle('saved',canResume)
    version.textContent=text
    version.setAttribute('aria-label',label||'Release notes')
  },
  reservation(place,profile){
    const index=roster.findIndex(p=>p?.qrPlace===place.qrPlace)
    if (profile && index>=0) {
      // The throw order and the card share these objects.
      Object.assign(roster[index],player(profile),{guest:false,qrPlace:null})
    } else if (!profile && index<0 && occupied()<5) {
      roster[roster.indexOf(null)]={...place,guest:true,avatar:'<i class="placeholder">'+user+'</i>'}
    } else return
    draw()
  },
  profile(p){
    if(p && !occupied() && !screen && stage==='players'){
      const i=roster.indexOf(null)
      roster[i]=player(p);draw(i);rosterPop([i])
    }else base.querySelector('[data-action=profile]')?.focus({preventScroll:true})
  },
  feed
})
