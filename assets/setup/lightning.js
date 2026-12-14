// Shared Turbo lightning. No separate animation loop: the menu set and match film
// supply their own time in seconds. Every frame can be reconstructed or replayed.
export const discharge=(()=>{
 const canvas=document.querySelector('#currentArcs'),ctx=canvas?.getContext('2d')
 const clamp=x=>Math.min(1,Math.max(0,x))
 const mix=(a,b,t)=>a+(b-a)*t
 const pulse=(s,at,lifetime)=>s<at?0:Math.exp((at-s)/lifetime)
 const moving=(t,key)=>.67*Math.sin(t*5.1+key*17.2)+.33*Math.cos(t*10.7+key*53.7)
 // Subdivide each channel at several scales. Smaller forks move faster than
 // the main conductor, with a short travelling white core and a longer blue wake.
 function line(x,y,xx,yy,t,seed,jag,depth){
  const pts=[[x,y]]
  function split(ax,ay,bx,by,spacing,n,k){
   if(!n){pts.push([bx,by]);return}
   const r=t*(1.06-n*.126),w=.5+.13*moving(r,k+9)
   const mx=mix(ax,bx,w)+spacing*moving(r,k+20)
   const my=mix(ay,by,w)+spacing*moving(r,k+1)
   split(ax,ay,mx,my,spacing*.58,n-1,k*2+2)
   split(mx,my,bx,by,spacing*.58,n-1,k*2+3)
  }
  split(x,y,xx,yy,jag,depth,seed)
  return pts
 }
 function trace(c,pts,from=0,to=1){
  const count=pts.length-1,l=clamp(from)*count,r=clamp(to)*count
  if(l>=r)return
  function point(index){
   const a=Math.min(count-1,Math.floor(index)),k=index-a
   return [mix(pts[a][0],pts[a+1][0],k),mix(pts[a][1],pts[a+1][1],k)]
  }
  c.moveTo(...point(l))
  for(let i=Math.floor(l)+1;i<r;i++)c.lineTo(...pts[i])
  c.lineTo(...point(r))
 }
 function glow(c,x,y,r,p){
  if(p<=.005)return
  const fall=c.createRadialGradient(x,y,0,x,y,r)
  fall.addColorStop(0,'#e7ffff');fall.addColorStop(.075,'#85edff')
  fall.addColorStop(.22,'#0a91ff99');fall.addColorStop(.56,'#0565ff41');fall.addColorStop(1,'#0035ff00')
  c.globalAlpha=clamp(p);c.fillStyle=fall;c.fillRect(x-r,y-r,2*r,2*r)
 }
 function channel(c,x,y,xx,yy,t,seed,strength,thickness,branchSize,phase){
  if(strength<.025)return
  const len=Math.hypot(xx-x,yy-y),path=line(x,y,xx,yy,t,seed,len*.145,5)
  const forks=[],count=path.length-1
  const head=phase*1.62
  const energy=strength*(.68+.32*Math.sin(Math.min(1,phase*1.65)*Math.PI))
  c.lineJoin='round';c.lineCap='round'
  function stroke(w,tint,a){c.strokeStyle=tint;c.lineWidth=w*thickness;c.globalAlpha=clamp(a);c.stroke()}
  for(let j=0;j<5;j++){
   const i=6+5*j,dir=(j%2?1:-1),s=seed*3+j*7
   const reach=branchSize*(.76+moving(t*.66,s)*.3)*(j===1||j===4?.69:1)
   const [a,b]=path[i],f=.4+moving(t*.56,s*2)*.26
   const ex=a+reach*((xx-x)*f-(yy-y)*dir)/len
   const ey=b+reach*((yy-y)*f+(xx-x)*dir)/len
   const fork=line(a,b,ex,ey,t,s,reach*.186,4)
   forks.push(fork)
   if(j%2===0){
    const [px,py]=fork[9]
    forks.push(line(px,py,px+.41*(ex-a)+dir*.28*reach,py+.33*(ey-b)-.2*reach,t,s+11,reach*.065,3))
   }
  }
  c.beginPath();for(const f of forks)trace(c,f)
  stroke(5.5,'#004dfe',.15*energy);stroke(1.9,'#087eff',.33*energy);stroke(.63,'#93e7ff',.81*energy)
  c.beginPath();trace(c,path)
  stroke(22,'#004bff',.083*energy);stroke(12,'#005cff',.18*energy)
  stroke(6.5,'#047cff',.41*energy);stroke(3.4,'#20a7ff',.55*energy)
  stroke(1.78,'#69e8ff',.76*energy);stroke(1.04,'#f7ffff',.98*energy)
  if(head<1.6){
   c.beginPath();trace(c,path,head-.54,head)
   stroke(5,'#009eff',.34*strength);stroke(2.7,'#9aefff',.64*strength);stroke(1.42,'#ffffff',strength)
   let j=head*count,k=Math.min(count-1,Math.floor(j)),f=clamp(j-k)
   glow(c,mix(path[k][0],path[k+1][0],f),mix(path[k][1],path[k+1][1],f),thickness*28,clamp(1.15-head)*strength)
   c.beginPath()
   for(let i=0;i<5;i++){
    const age=(head-(6+i*5)/count)*3.5
    trace(c,forks[[0,2,3,5,6][i]],age-.78,age)
   }
   stroke(1.3,'#c2f9ff',.88*strength)
  }
 }
 function menu(time,beat){
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.save();ctx.scale(canvas.width/393,canvas.height/370)
  ctx.globalCompositeOperation='lighter'
  for(const sign of [-1,1]){
   const k=sign===1?7:3,phase=(time*(sign===1?.89:.74)+(sign===1?.58:.11))%1
   const x=196.5+sign*53,y=113+sign*9+8*Math.sin(time*2.5)
   const outer=196.5+sign*206,ey=108-sign*42+38*moving(time*.38,k)
   const amp=.93+.14*moving(time,k)+beat*.4
   channel(ctx,x,y,outer,ey,time*1.17,k,amp,1.14,45,phase)
   const extra=.11+.77*(.5-.5*Math.cos(6.283*phase))**2
   channel(ctx,x+sign*9,y+4,outer,101+sign*49+31*moving(time*.36,k+4),time,k+47,extra+.3*beat,.72,32,(phase+.67)%1)
   glow(ctx,x,y,73,.55+.4*beat)
   glow(ctx,outer-sign*35,ey,65,.14+.32*extra)
  }
  ctx.restore()
 }
 // The two channel roots follow the actual projected aisle edges in the runway shot.
 function runway(c,t,w,h){
  c.save();c.scale(w/393,h/852);c.globalCompositeOperation='lighter'
  const power=.86+.5*pulse(t,2.22,.52)+.38*pulse(t,2.77,.32)
  for(const sign of [-1,1]){
   const seed=sign===1?8:22
   function edge(y){
    const width=.67+.58*(y-.49)+.045*Math.sin(t*1.7)
    const shift=.08*Math.cos(.95*t+.4)+.066*(.5-y)
    return (shift+.5+sign*width*.47)*393
   }
   const f=(t*.93+(sign===1?.52:.09))%1,reach=.50+.075*moving(t*.4,seed)
   for(let i=0;i<3;i++){
    const a=(i-1.5)*.403+reach,b=a+.403
    const ax=edge(a)+16*moving(t*.54,seed+3*i)
    const bx=edge(b)+16*moving(t*.54,seed+3*(i+1))
    const p=power*(.52+.59*Math.exp(-Math.abs(f*3-i-.5)*1.5))
    channel(c,ax,a*852,bx,b*852,t*.97,seed+i,p,1.22,59,(f+i*.67)%1)
   }
   const at=f*1.26-.08
   glow(c,edge(at),at*852,100,.62*power)
   if(t>2.19){
    const u=((t-2.19)*1.3+(sign===1?.23:0))%1
    channel(c,edge(u),u*852,196.5+sign*36,(u+.093)*852,t*.98,seed+31,.95*Math.sin(Math.PI*u),1.18,46,u)
   }
  }
  c.restore()
 }
 // Composited under the lettering and matchup plates to preserve their contrast.
 function titles(c,t,w,h,n){
  c.save();c.scale(w/393,h/852)
  const names=t<6.24,marks=names?[3.45,3.94,5.75]:[6.24,6.9,7.72,9.04]
  const impact=marks.reduce((sum,x)=>sum+pulse(t,x,.34),0)
  const gap=852*[0,0,.294,.219,.183,.151][n]
  for(const side of [-1,1]){
   const off=side===1?17:4,phase=(t*.91+off*.23)%1
   const x=196.5+side*(146+22*moving(t*.39,off))
   const ys=names?[426-(n-1)*gap*.5-gap*.41,426+(n-1)*gap*.5+gap*.41]:[169,687]
   for(let j=0;j<2;j++){
    const direction=j===0?-1:1
    const y=ys[j]-side*11+18*moving(t*.6,off+j)
    const power=.76+.42*impact+.19*moving(t*.4,off+j)
    channel(c,x,y,196.5-side*28,y+direction*(56+64*moving(t*.47,off+j+2)),t,off+j,power,1.36,54,(phase+.61*j)%1)
    channel(c,x,y,x+side*71,y-direction*222,t,off+j+24,power*.87,1.23,53,(phase+.23*j)%1)
    glow(c,x,y,93,.57*power)
   }
   if(names){
    for(let i=1;i<n;i++){
     const y=426+(i-n*.5)*gap
     channel(c,197,y,196.5+side*217,y-side*18,t*.86,off+32+i,.71+.29*impact,.9,25,(phase+.33*i)%1)
    }
   }else{
    channel(c,196.5+side*229,345,196.5+side*75,507,t,off+36,.54+.45*impact,1.04,49,phase)
   }
  }
  c.restore()
 }
 // The Turbo panel uses the same channels and the same clock as the runway.
 function select(c,time,beat){
  if(!c)return
  c.clearRect(0,0,c.canvas.width,c.canvas.height)
  c.save()
  c.scale(c.canvas.width/210,c.canvas.height/120)
  c.globalCompositeOperation='lighter'
  for(let i=0;i<4;i++){
   const phase=(time*.67+i*.26)%1
   const x=i%2?222:-10, y=i<2?18:109
   channel(c,121,56,x,y+moving(time*.5,i)*43,time,i+63,.86+beat*.25,.84,28,phase)
  }
  glow(c,124,55,78,.49+beat*.34)
  c.restore()
 }
 return {menu,runway,titles,select}
})()
