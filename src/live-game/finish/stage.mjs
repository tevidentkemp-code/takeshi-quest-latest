function crowd(ctx,w,h,t,fans){
 const tau=Math.PI*2
 ctx.save()
 ctx.translate(0,h*.94)
 const unit=Math.min(w*.425,h*.193)
 const haze=ctx.createLinearGradient(0,-unit,0,0)
 haze.addColorStop(0,'#00164900');haze.addColorStop(.48,'#0b2056b0');haze.addColorStop(1,'#010719')
 ctx.fillStyle=haze;ctx.fillRect(0,-unit,w,unit+h*.06)
 for(let i=0;i<23;i++){
  const x=(i+.25)*w/22,beat=6.5*t+i*21+.96*Math.sin(t*1.5+i),up=Math.max(0,Math.cos(beat))
  ctx.save();ctx.translate(x,-unit*(.49+.09*Math.cos(i*3.6)+up*.07));const depth=(.9+.11*Math.sin(16*i))*unit/155;ctx.scale(depth,depth)
  const rim=i%3?'#426bc271':'#dc884955',base=i%2?'#0b1633':'#07102b'
  ctx.lineCap='round'
  for(const side of [-1,1]){
   const clap=i%3===0,reach=.5+.5*Math.cos(beat+side*.45)
   const handX=side*(clap?3.2+reach*14:12+8*Math.sin(i+t)),handY=clap?-27:-7-28*reach
   const dx=handX-9*side,dy=handY-5,r=Math.hypot(dx,dy),bend=Math.sqrt(Math.max(0,22**2-r*r*.25))
   const ex=side*9+dx/2-side*bend*dy/r,ey=5+dy/2+side*bend*dx/r
   for(const glow of [1,0]){
    ctx.strokeStyle=glow?rim:base;ctx.lineWidth=glow?8:7
    ctx.beginPath();ctx.moveTo(side*9,5);ctx.lineTo(ex,ey);ctx.lineTo(handX,handY);ctx.stroke()
    ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();ctx.ellipse(handX,handY-2,3.6+.5*glow,5+.5*glow,side*.25,0,tau);ctx.fill()
   }
  }
  ctx.fillStyle=base;ctx.strokeStyle=rim;ctx.lineWidth=1.1
  ctx.beginPath();ctx.ellipse(0,-4,8,10,0,0,tau);ctx.stroke();ctx.fill()
  ctx.beginPath();ctx.ellipse(0,22,16,23,0,0,tau);ctx.fill();ctx.restore()
 }
 // Rigid front-row groups rock from the feet and jump with a staggered landing.
 if(fans.naturalWidth){
  function group(cell,x,size,base,phase){
   const u=size*unit
   const beat=t*(1.45+phase*.015)+phase
   const air=beat%1
   const jump=4*air*(1-air)*(.55+.45*Math.cos(1.96*t+phase))
   ctx.save();ctx.translate(x*w+u*.022*Math.sin(3*t+phase),unit*base-u*.108*jump)
   ctx.rotate(.054*Math.sin(3.2*t+phase)+.024*Math.sin(t*5.4+phase))
   ctx.drawImage(fans,cell%3*512+3,cell<3?0:522,506,cell<3?499:472,-u/2,-u,u,u)
   ctx.fillStyle='#0a1222';ctx.fillRect(-u*.49,-1,u*.98,unit*.47)
   ctx.restore()
  }
  group(3,.29,.74,-.046,3);group(5,.65,.84,-.03,6)
  group(0,.229,1.02,.08,.2);group(2,.878,1.05,.09,3.8)
  group(1,.497,1.02,.087,1.56);group(4,.33,1.13,.52,5.1)
 }
 const lights=ctx.createLinearGradient(0,-unit,0,0)
 lights.addColorStop(0,'#00133900');lights.addColorStop(.53,'#05258b20');lights.addColorStop(.83,'#020b207a');lights.addColorStop(1,'#020b20')
 ctx.fillStyle=lights;ctx.fillRect(0,-unit,w,unit+h*.06)

 ctx.restore()
}
// Remotion spring, sampled at 60 fps for a dependency-free preview.
const settle=[0,0.02472,0.08783,0.17514,0.27552,0.38044,0.48368,0.5809,0.66931,0.74736,0.81441,0.87056,0.91635,0.95268,0.9806,1.00127,1.01585,1.02542,1.03101,1.03352,1.03373,1.0323,1.02977,1.0266,1.0231,1.01955,1.01612,1.01294,1.01008,1.00759,1.00547,1.00371,1.0023,1.00119,1.00035,0.99973,0.99931,0.99905,0.9989,0.99885,0.99887,0.99894,0.99903,0.99915,0.99927,0.99939,0.9995,0.9996,0.99969,0.99977,0.99984,0.9999,0.99994,0.99997,1,1.00002,1.00003,1.00003,1.00004,1.00004,1.00004]
const clamp=x=>Math.min(1,Math.max(0,x))
function arrival(t){
 const f=60*clamp(t),a=Math.floor(f)
 return settle[a]+((settle[a+1]??1)-settle[a])*(f-a)
}
// Stage positions in the 941 x 1672 clean plate. Each lamp bank has its own
// fade curve. A new seed on each presentation keeps the light show changing.
function lightRig(ctx,w,h,seed){
 const groups=[
  [10,286,2],[151,244,3],[350,215,3],[591,215,3],[793,245,3],[931,288,2],
  [71,277,1],[251,237,1],[694,237,1],[873,280,1],
  [262,324,0],[465,320,0],[681,324,0]
 ]
 const sample=(i,n)=>{let x=Math.imul((seed+13*i+457*n)|0,0x7feb352d); x=Math.imul(x^x>>>16,0x846ca68b);return ((x^x>>>16)>>>0)/4294967296}
 const glow=(x,y,size,hue,opacity,ratio=1)=>{
  ctx.save();ctx.translate(x,y);ctx.scale(1,ratio);ctx.globalAlpha=clamp(opacity)
  const g=ctx.createRadialGradient(0,0,0,0,0,size)
  g.addColorStop(0,hue+'ff');g.addColorStop(.32,hue+'85');g.addColorStop(.69,hue+'29');g.addColorStop(1,hue+'00')
  ctx.fillStyle=g;ctx.fillRect(-size,-size,size*2,size*2);ctx.restore()
 }
 return (t,fade)=>{
  ctx.save()
  for(const [i,[x,y,count]] of groups.entries()){
   const q=t*(.84+.66*sample(i,178))+7*sample(i,297)
   const n=Math.floor(q),p=q-n
   // Smoothly interpolate between irregular peaks. No rapid strobing.
   const a=sample(i,n),b=sample(i,n+1)
   let intensity=(a+(b-a)*p*p*(3-2*p))**1.52
   intensity=clamp(intensity+.4*Math.exp(-Math.max(0,t-1.06)*3.7))
   const xx=x*w/941,yy=y*h/1672,blue=count===1
   const hot=blue?(x<470?'#d33aff':'#22cfff'):x<250?'#ff398c':x>740?'#46caff':'#ff982c',size=(count>1?.161:.104)*w
   ctx.globalCompositeOperation='source-over'
   glow(xx,yy,size*.66,'#010514',fade*(1-intensity)*.46,blue?1:.78)
   ctx.globalCompositeOperation='lighter'
   glow(xx,yy,size,hot,fade*intensity*.88)
   glow(xx,yy,size*1.77,hot,fade*intensity**1.5*.58,.049)
   if(count>1){
    for(let j=0;j<count;j++){
     let offset=(j-(count-1)*.5)*w*.026
     glow(xx+offset,yy+offset*(x<470?-.18:.18),w*.051,x<250?'#ffbfdc':x>740?'#bbfaff':'#ffd881',fade*intensity*.68)
    }
   }
   if(count===0)continue
   const phase=i*8.47+seed*.01
   ctx.save();ctx.translate(xx,yy)
   ctx.rotate((x/941-.5)*.82+.49*Math.sin(phase+t*(.78+sample(i,91))+.72*Math.sin(t*.59+phase)))
   const beam=ctx.createLinearGradient(0,0,0,h*.54)
   beam.addColorStop(0,hot);beam.addColorStop(1,hot+'00')
   ctx.fillStyle=beam
   for(let l=1;l<=4;l++){
    ctx.globalAlpha=fade*(.019+intensity*(blue?.103:.049))
    const edge=w*(.05+l*.046)
    ctx.beginPath();ctx.moveTo(-3,0);ctx.lineTo(-edge,h*.54);ctx.lineTo(edge,h*.54);ctx.lineTo(3,0);ctx.fill()
   }
   ctx.restore()
  }
  ctx.restore()
 }
}
// Hot fragments are launched in two narrow cones. Calculate the trajectory
// at both ends of a short exposure to give each spark its own moving tail.
function sparkFountains(ctx,w,h,random){
 const particles=Array.from({length:812},(_,i)=>({
  side:i%2?1:-1,period:.48+.28*random(),phase:random(),speed:.89+.58*random(),
  spread:(random()+random()-1)*.253+.021,width:.54+random()*1.02,exposure:.007+.018*random(),tint:random()
 }))
 return t=>{
  const elapsed=t-.92
  if(elapsed<=0)return
  ctx.save();ctx.globalCompositeOperation='lighter';ctx.lineCap='round'
  for(const side of [-1,1]){
   const x=w*(.5+side*.465)
   const g=ctx.createRadialGradient(x,h*.535,0,x,h*.535,w*.139)
   ctx.globalAlpha=clamp(elapsed/.15)*(.75+.16*Math.sin(18*t+side))
   g.addColorStop(0,'#ff9f3af7');g.addColorStop(.36,'#ff70229c');g.addColorStop(1,'#ff650000')
   ctx.fillStyle=g;ctx.fillRect(0,h*.4,w,h*.23)
  }
  for(const p of particles){
   const {side,period,phase,speed,exposure}=p
   const age=(elapsed+period*phase)%period
   if(age>elapsed)continue
   const launch=elapsed-age
   const v=speed+.077*Math.sin(launch*4.4+side*1.4)+.062*Math.sin(launch*8+phase)
   const vx=p.spread+.028*Math.sin(launch*5+side)
   const x=w*(.5+side*(.465-age*vx))
   const y=h*(.595-age*(v-1.92*age))
   if(y>.594*h||x<0||x>w)continue
   const heat=clamp(1-age/period)
   ctx.globalAlpha=heat**.56*(.78+.22*Math.cos(phase*418+age*36))
   ctx.strokeStyle=heat<.34?'#ff8821':p.tint>.31?'#ffce66':'#fffae2'
   ctx.lineWidth=p.width
   ctx.beginPath();ctx.moveTo(x,y)
   ctx.lineTo(x+w*side*vx*exposure,y+h*exposure*(v-3.84*age)+1.05)
   ctx.stroke()
  }
  ctx.restore()
 }
}

export function mountStage({scene,btn,winner,places,celebrate,backButton,muted,reduce,replay,onAction}){
 const play=replay&&!reduce
 const fans=new Image()
 fans.src='./assets/finish/fans.png'
 let camera=0,clip,cheer,sound=!muted,disposed=false
 const runway=document.createElement('video')
 runway.muted=true;runway.playsInline=true;runway.className='runway'
 runway.setAttribute('aria-hidden','true')

 function playSound(intro=false){
  if(!sound||document.hidden)return
  if(intro){
   clip=new Audio('./assets/finish/arena.mp3')
   clip.volume=.64;clip.play().catch(()=>{})
  }
  cheer??=new Audio('./assets/finish/cheer.mp3')
  cheer.loop=true;cheer.volume=intro?.038:.16
  cheer.play().catch(()=>{})
 }
 function toggle(enabled){
  sound=enabled
  const button=scene.querySelector('[data-do=fx]')
  button.textContent=enabled?'Sound on':'Sound off'
  button.setAttribute('aria-pressed',String(enabled))
  if(enabled)playSound()
  else{clip?.pause();cheer?.pause()}
 }
 scene.className='arena'
 scene.innerHTML=`<div class="set"><div class="venue"></div><canvas class="lights"></canvas>
 <div class="topline"><i>Shateki <em>Quest</em></i>${btn('fx',sound?'Sound on':'Sound off','','aria-pressed="'+sound+'"')}</div>
 <div class="crown"><span>★</span> Match winner <span>★</span></div>
 <div class="champ"></div>
 <div class="ribbon"><div class="trim"></div><h1 tabindex="-1">${winner.name}</h1></div>
 <div class="stageScores">${places.map(p=>'<div><small>'+p.name+'</small><b>'+p.wins+'</b></div>').join('')}</div>
 <canvas class="show"></canvas></div>
 <div class="stageTools">${backButton+(reduce?'':btn('again','↻ Replay'))+btn('standings','Leaderboard ›','primary')}</div>
 ${play?btn('skip','Skip ››','skipShow'):''}`
 const el=s=>scene.querySelector(s),stageBox=el('.set')
 el('h1').focus({preventScroll:true})
 celebrate(el('.champ'),winner.i)
 const name=el('h1')
 function fitWinner(){
  name.style.fontSize=''
  const size=parseFloat(getComputedStyle(name).fontSize)
  name.style.fontSize=Math.min(size,size*stageBox.clientWidth*.76/Math.max(1,name.offsetWidth))+'px'
 }
 fitWinner()
 const sizing=new ResizeObserver(fitWinner)
 sizing.observe(stageBox)
 el('.stageScores').style.setProperty('--count',places.length)
 if(play){
  runway.src='./assets/finish/victory.mp4';runway.style.opacity=1;stageBox.append(runway)
  runway.play().catch(()=>{if(!disposed&&stageBox.contains(runway))onAction('skip')})
 }
 playSound(play)
 const w=stageBox.clientWidth,h=stageBox.clientHeight,d=Math.min(devicePixelRatio||1,2)
 const ctx=selector=>{const c=el(selector);c.width=w*d;c.height=h*d;let q=c.getContext('2d');q.scale(d,d);return q}
 const front=ctx('.show'),back=ctx('.lights')
 const curtain=el('.venue'),face=el('.champ'),label=el('.crown'),plate=el('.ribbon'),score=el('.stageScores'),tools=el('.stageTools')
 // Each particle has its own launch velocity, depth and angular motion.
 let seed=89813
 const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)
 const foil=Array.from({length:158},(_,k)=>({sign:k%2?1:-1,age:random()*.58,depth:.45+random()*.94,drift:random()*.54,v:.55+random()*.66,angle:random()*24,spin:5+random()*10}))
 const lights=lightRig(back,w,h,Math.floor(Math.random()*1e7))
 const sparks=sparkFountains(back,w,h,random)
 // Dissolve on the crest's last 160 ms, timed to playback rather than loading.
 const duration=3.1, flash=1.02, dissolve=.16

 const start=performance.now()
 let revealAt=play?null:start-7000,last=-Infinity
 function draw(now){
  if(disposed||!stageBox.isConnected||document.hidden)return
  if(revealAt===null){
   if(!runway.ended&&runway.currentTime<duration-dissolve&&now-start<7300){
    if(clip&&sound&&!clip.paused&&Math.abs(clip.currentTime-runway.currentTime)>.135)clip.currentTime=runway.currentTime
    tools.inert=true;tools.style.opacity=0
    camera=requestAnimationFrame(draw);return
   }
   revealAt=now-1000*(runway.currentTime-(duration-flash))
   if(now-start>=7300)revealAt=now-1020
  }
  const t=(now-revealAt)/1000
  if(t>4&&now-last<32&&!reduce){camera=requestAnimationFrame(draw);return}
  last=now
  const rise=(s,len)=>clamp((t-s)/len)
  const enter=arrival(t-.94),shine=rise(.68,.6),reveal=rise(1.05,.31)
  front.clearRect(0,0,w,h);back.clearRect(0,0,w,h)
  curtain.style.opacity=.06+.94*shine
  face.style.opacity=reveal
  face.style.transform='translateY('+((1-reveal)*5)+'%)'
  label.style.opacity=rise(.9,.35)
  label.style.transform='translateX(-50%) skew(-10deg) scale('+(.86+.14*arrival(t-.86))+')'
  plate.style.transform='translateY('+((1-enter)*51)+'%) scaleX('+(.8+.2*enter)+')'
  plate.style.opacity=rise(.94,.14)
  plate.lastElementChild.style.opacity=rise(1.26,.16)
  plate.lastElementChild.style.transform='skew(-10deg) scale('+(1.45-.45*arrival(t-1.26))+')'
  score.style.opacity=rise(1.69,.32)
  tools.style.opacity=rise(2.32,.25);tools.inert=t<2.32
  if(t>=2.32&&el('.skipShow')){
   const skip=el('.skipShow'),focus=scene.getRootNode().activeElement===skip
   skip.remove();if(focus)el('[data-do="standings"]').focus({preventScroll:true})
  }
  if(stageBox.contains(runway)){
   runway.style.opacity=1-rise(flash-dissolve,dissolve)
   if(t>=1.02){runway.pause();runway.remove()}
  }
  if(cheer)cheer.volume=.038+.122*rise(.92,1.2)
  lights(t,shine)
  sparks(t)
  if(t>.76&&t<1.4){
   front.fillStyle='rgba(255,233,179,'+(.74*Math.exp(-Math.abs(t-1.02)*9))+')'
   front.fillRect(0,0,w,h)
  }
  if(t>1.04){
   back.save();back.globalAlpha=rise(1.04,.44);crowd(back,w,h,t,fans);back.restore()
   // A thin fall of foil continues after the opening burst.
   front.save();front.beginPath();front.rect(0,0,w,h*.575);front.rect(0,h*.746,w,h*.254);front.clip()
   for(let k=0;k<54;k++){
    const p=foil[k],a=(t*(.12+.064*p.v)+p.angle)%1
    const x=.5+p.sign*(.24+.44*p.drift+.046*Math.sin(p.angle+t*2))
    front.save();front.translate(w*x,h*a);front.rotate(t*p.spin*.42+p.angle)
    front.globalAlpha=.83*rise(1.04,2)*clamp((.95-a)*10)
    front.fillStyle=['#66eaff','#ff76ca','#ffce59','#fceaff'][k%4]
    front.fillRect(-1,-2,3.1*Math.cos(7*t+p.angle),6*p.depth);front.restore()
   }
   front.restore()
   for(const p of foil){
    const a=t-p.age-1.04
    if(a<0||a>4.8)continue
    const y=.69-p.v*a+.37*a*a
    const x=.5+p.sign*(.49-p.drift*(1-Math.exp(-a*1.55)))+.024*Math.sin(p.angle+3*a)
    if(y>1||y<0||(y>.57&&y<.75))continue
    front.save();front.translate(w*x,h*y);front.rotate(p.spin*a+p.angle)
    front.globalAlpha=(.66+.31*Math.cos(a*p.spin))*(x>.26&&x<.74?.47:1)
    front.fillStyle=p.angle<5?'#57cfff':p.angle<11?'#ff72bd':p.angle<17?'#ffb429':'#fff0a3'
    front.fillRect(-2,-3,p.depth*4*Math.cos(7*a+p.angle),7*p.depth);front.restore()
   }
  }
  if(t>1.55&&t<2.55){
   const x=(t-1.55)*w*1.55-.2*w,y=.579*h,g=front.createRadialGradient(x,y,0,x,y,w*.14)
   g.addColorStop(0,'#fff');g.addColorStop(.16,'#ffdc8fbb');g.addColorStop(1,'#ff910000');front.fillStyle=g;front.fillRect(0,0,w,h)
  }
  if(!reduce)camera=requestAnimationFrame(draw)
 }
 draw(start)
 if(reduce&&!fans.naturalWidth)fans.decode().then(()=>draw(start)).catch(()=>{})

 return {toggle,stop(){
  disposed=true
  sizing.disconnect()
  cancelAnimationFrame(camera)
  runway.pause();runway.remove()
  clip?.pause();cheer?.pause()
 }}
}
