import {discharge} from './setup/lightning.js'
// A single surface for both the arena and the face of the LED display.
const fragment = `
precision highp float;
uniform sampler2D art;
uniform vec2 size;
uniform float t;
uniform float amber;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
float fBm(vec2 p){
  mat2 r=mat2(1.67,1.27,-1.27,1.67);
  float n=0.,a=.5;
  for(int i=0;i<5;i++){n+=a*noise(p);p=r*p+13.9;a*=.51;}
  return n;
}
float beam(float x,float w){return exp(-abs(x)/w);}
float rr(float a,float b,float x){return smoothstep(a,b,x);}
void main(){
  vec2 uv=gl_FragCoord.xy/size;uv.y=1.-uv.y;
  float wide=step(size.y,size.x);
  float x=uv.x-.5,y=uv.y;
  float open=1.-rr(2.88,3.56,t);
  float end=0.;
  float peak=rr(1.91,2.76,t-.30*y);
  float slope=mix(.58,.71,wide);
  float width=mix(.67,.575,wide)+slope*(y-.49)+.045*sin(t*1.7);
  float shift=(.08*cos(.95*t+.4)+.066*(.5-y))*(1.-wide*.48);
  vec2 plane=vec2((x-shift)/width+.5, .50+.54*(y-.50)/width);
  if(wide>.5) plane.y=.57+.24*(y-.5)/width;
  vec2 p=mix(uv,plane,open);
  vec2 q=vec2(x*size.x/size.y,y)*3.15 + vec2(-.19*t,-.34*t);
  vec2 warp=vec2(fBm(q*.69+.19*t),fBm(q*.87+vec2(37.,.26*t)));
  float n=fBm(q+warp*2.65+vec2(.0,.28*t));
  float curl=fBm(q*1.8+3.2*warp+n*2.);
  float plumes=pow(clamp(.74*n+.55*curl-.23,0.,1.),2.6)*5.5;
  vec3 ice=vec3(.035,.38,1.),pink=mix(vec3(.91,.025,.60),vec3(.96,.07,.52),amber);
  vec3 hot=vec3(1.,.235,.024);
#ifdef SQ_TURBO
  pink=vec3(.025,.115,1.);
  ice=vec3(.015,.50,1.);
  hot=vec3(.42,.92,1.);
#endif
  float zone=rr(.23,.74,y+.52*(warp.x-.5)+.19*sin(2.3*t+x*5.));
  vec3 tint=mix(pink,ice,zone);
#ifndef SQ_TURBO
  tint+=vec3(.035,.015,.28)*4.*zone*(1.-zone);
#endif
  vec3 col=vec3(.009,.024,.069)+vec3(.025,.065,.119)*n;
  float amp=.12+peak*(.84-.63*rr(3.1,3.9,t)+.35*rr(6.,6.5,t));
  amp+=.4*beam(t-7.76,.26);
  amp*=1.-.43*end;
  col+=tint*plumes*amp+vec3(.3,.46,.5)*pow(plumes,3.)*.115*amp;
  float edge=abs(plane.x-.5)-.5;
  if(open>.0){
    float railY=plane.y*12.+.32*t;
    float cell=fract(railY);
    float d=abs(cell-.47+.58*(edge-.08));
    float railing=rr(.0,.012,edge)*(1.-rr(.21,.24,edge));
    vec3 strip=mix(hot,ice,step(.5,fract(floor(railY)*.5)));
    vec3 outcol=vec3(.004,.009,.032)+.35*ice*plumes;
    outcol+=vec3(.02,.054,.096)*noise(floor(plane*vec2(31,68)));
    outcol+=vec3(.24,.54,.94)*rr(.96,1.,hash(floor(plane*vec2(103.,186.))))*(.6+.4*cos(railY*10.+5.*t));
    outcol=mix(outcol,vec3(.012,.022,.047)+vec3(.02,.05,.07)*cell,railing*.89);
    outcol+=strip*(beam(d,.12)*.64+2.*beam(d,.014)+beam(d-.08,.007)) *rr(.008,.028,edge)*(1.-rr(.174,.19,edge));
    outcol+=vec3(.38,.5,.69)*(beam(edge-.20,.003)+beam(edge-.026,.002));
    outcol+=ice*.19*beam(abs(cell-.5)-.49,.014);
    float lamp=length(vec2(edge-.168,(cell-.16)*.24));
    outcol+=vec3(.50,.84,1.)*(beam(lamp,.026)+2.*(1.-rr(.009,.016,lamp)));
    col=mix(col,outcol,rr(-.003,.002,edge)*open);
    col+=open*(beam(edge,.03)*.22+beam(edge,.002)*1.2)*vec3(.07,.49,1.);
  }
#ifdef SQ_TURBO
  float hotRail=beam(edge,.092)*open*(.28+.53*beam(fract(y-.92*t)-.5,.12));
  col+=vec3(.044,.39,1.)*hotRail;
  col+=vec3(.02,.15,.56)*(.22+.38*plumes)*beam(abs(x)-.42,.29);
#endif
  float feature=1.-rr(mix(.148,.241,wide),mix(.18,.284,wide),abs(y-.5+.054*x*size.x/size.y));
  float dots=6.;
#ifdef SQ_TURBO
  dots*=size.y/1280.;
#endif
  vec2 grid=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/dots;
  float led=1.-rr(.29,.51,length(fract(grid)-.5));
  vec2 cellUV=(floor(grid)+.5)*dots/size;
  vec2 coord=mix(p,cellUV,end*feature*.87);
  if(t<3.45) coord.y=.5+(coord.y-.5)*.6;
  vec4 mark=texture2D(art,coord);
  float cut=1.;
  if(t<2.23)cut=1.-rr(1.8,2.11,t+.18*(n-.45)+.09*(hash(floor(p*vec2(238.,486.)))-.5));
  if(t<3.45)cut*=(1.-rr(-.008,.002,edge))*rr(.0,.01,coord.y);
  float fl=beam(t-3.46,.17)+beam(t-6.28,.065)+beam(t-7.75,.085);
  vec3 light=mark.rgb*(1.+.35*beam(x-.65*sin(t*3.7),.055));
  col=mix(col,light,mark.a*cut);
  float shine=beam(x-.35*sin(3.1*t)+.55*(y-.4),.056)+beam(x+.56*cos(2.2*t)-.42*(y-.55),.041);
  col+=vec3(.06,.34,.96)*shine*(.3+.52*open)*(.56+.56*n);
  float smallLed=1.-rr(.29,.51,length(fract(grid*2.)-.5));
  col*=mix(1.,.70+.39*smallLed,open*.6+.14);
  col=mix(col,col*(.34+1.12*led)+vec3(.07,.086,.13)*led*.32,end*(.06+.94*feature));
  col+=vec3(.45,.61,.85)*fl*(.2+.65*n);
  col*=1.-.45*smoothstep(.24,.58,x*x+(y-.5)*(y-.5));
  col+=(hash(gl_FragCoord.xy)-.5)*.028;
  col*=1.-rr(12.32,12.8,t);
  gl_FragColor=vec4(col,1.);
}`;
function createSurface(canvas,electric){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
 if(!gl)return createFlatSurface(canvas,electric);
 const program=gl.createProgram();
 function compile(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s);gl.deleteShader(s)}
 compile(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}');compile(gl.FRAGMENT_SHADER,electric?'#define SQ_TURBO\n'+fragment:fragment);
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
 const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
 const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
 for(const i of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,i,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 const art=document.createElement('canvas'),c=art.getContext('2d');
 const loc=k=>gl.getUniformLocation(program,k),time=loc('t'),res=loc('size'),palette=loc('amber');
 return {gpu:true,dispose(){gl.deleteTexture(texture);gl.deleteProgram(program);gl.deleteBuffer(v);gl.getExtension('WEBGL_lose_context')?.loseContext()},draw(t,amber,players,scale){
 if(gl.isContextLost())throw Error('Match intro context lost');
 let w=canvas.width,h=canvas.height;
 const cheap=electric&&scale<1,separate=cheap&&t>=3.45;
 let aw=t<3.45?(cheap?w:720):separate?1:w,ah=t<3.45?(cheap?h*2:2560):separate?1:h;
 if(art.width!==aw||art.height!==ah){art.width=aw;art.height=ah}
 c.clearRect(0,0,aw,ah);
 if(!separate){
  if(electric&&t>=3.45)discharge.titles(c,t,aw,ah,players.length);
  c.save();
  if(t<3.45){if(cheap)c.scale(aw/720,ah/2560);c.translate(0,512)}
  drawArt(c,t,t<3.45?720:aw,t<3.45?1536:ah,players);c.restore();
 }
 gl.viewport(0,0,w,h);gl.uniform2f(res,w,h);gl.uniform1f(time,t);gl.uniform1f(palette,amber);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,art);
 gl.drawArrays(gl.TRIANGLES,0,3)
 }};
}
// Keep the same typography, dart passes and timing on devices without WebGL.
function createFlatSurface(canvas,electric){
 const c=canvas.getContext('2d');
 return {dispose(){},draw(t,amber,players){
   const {width:w,height:h}=canvas;
   const bg=c.createLinearGradient(0,0,w,h);
   bg.addColorStop(0,electric?'#0636bd':amber?'#a41561':'#861451');
   bg.addColorStop(.5+.12*Math.sin(2*t),electric?'#071223':'#351067');
   bg.addColorStop(1,electric?'#007ce8':'#10458d');
   c.fillStyle=bg;c.fillRect(0,0,w,h);
   if(electric&&t>=3.45)discharge.titles(c,t,w,h,players.length);
   c.save();
   if(t<3.45){
     const width=Math.min(w,h*.77);
     c.translate((w-width)/2,0);c.scale(width/720,h/1536);
     c.beginPath();c.rect(0,0,720,1536);c.clip();
     drawArt(c,t,720,1536,players);
   }else drawArt(c,t,w,h,players);
   c.restore();
 }};
}
function drawArt(c,t,w,h,players){
const W='#f9fcff',O='#ff6119',B='#63dfff',N='#040b1d',wide=w>h, m=Math.min(w,h);
const sat=v=>Math.min(Math.max(v,0),1),s=(start,d)=>sat((t-start)/d),ease=(a,d)=>1-(1-s(a,d))**4;
function word(txt,x,y,b,l,color=W,outline=0,slant=0,font='SQIntroDisplay'){
 c.save();c.translate(x,y);c.transform(1,0,-slant,1,0,0);
 c.font='800 200px '+font+',sans-serif';c.textAlign='center';c.textBaseline='alphabetic';
 let r=c.measureText(txt),height=c.measureText('H').actualBoundingBoxAscent||140;
 c.scale(b/r.width,l/height);c.lineJoin='round';
 if(outline){c.lineWidth=outline*height/l;c.strokeStyle=color;c.strokeText(txt,0,height/2)}
 else{c.fillStyle=color;c.fillText(txt,0,height/2)}c.restore()
}
function rect(x,y,a,b,color){c.fillStyle=color;c.fillRect(x,y,a,b)}
function poly(points,color,stroke=0){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(stroke){c.strokeStyle=color;c.lineWidth=stroke;c.stroke()}else{c.closePath();c.fillStyle=color;c.fill()}}
function dart(cx,tip,scale){
 c.save();c.translate(cx,tip);c.scale(scale,scale);c.lineJoin='round';c.lineCap='round';
 const flight=[[0,-593],[-127,-721],[-108,-836],[-24,-886],[0,-881],[24,-886],[108,-836],[127,-721],[0,-593]];
 const outline=[[0,0],[-5,-156],[-18,-169],[-28,-209],[-28,-400],[-17,-439],[-8,-450],[-6,-613],[6,-613],[8,-450],[17,-439],[28,-400],[28,-209],[18,-169],[5,-156],[0,0]];
 for(let i=0;i<3;i++){
 c.save();c.translate([0,3,-2][i],[0,2,3][i]);c.rotate([0,.0023,-.001][i]);c.globalAlpha*=i===0?.95:.32;
 c.shadowBlur=i===0?13:0;c.shadowColor='#6bdcff';poly(flight,'#d5f5ff24');poly(flight,W,i?2:5);poly(outline,W,i?2:4);
 for(const a of [-1,1]){
 poly([[0,-593],[a*24,-756],[0,-881],[0,-590]],W,3);
 poly([[a*3,-608],[a*105,-735],[a*97,-816],[a*35,-858]],W,1.8);
 for(let j=0;j<12;j++)poly([[a*(22+j*5),-698-j*4],[a*(22+j*5),-761-j*4]],W,1.15);
 }
 c.shadowBlur=0;
 for(let j=0;j<22;j++){const y=-214-j*8;poly([[-27,y],[-9,y+4],[13,y+3],[28,y-2]],W,j%4===0?4:2)}
 poly([[-14,-427],[-15,-193]],W,2);poly([[10,-409],[9,-209]],W,2);c.restore()
 }c.restore()
}
if(t<3.45){
 if(t<2.23){
 const track='SHATEKI QUEST ',spacing=184;
 for(let i=-6;i<22;i++){let y=202+i*spacing-600*t,letter=track[(i+28)%14];
 if(y<-665||y>h+674)continue;
 if(letter===' '){for(let k=-1;k<=1;k++)poly([[263,y+k*38],[360,y+k*38-34],[457,y+k*38]],O,16)}
 else word(letter,360,y,letter==='I'?49:198,135,W,0,0,'SQIntroBody')}
 for(let j of [1,-1]){c.save();c.translate(360+j*277,h*.5);c.rotate(j*Math.PI/2);
 for(let i=-2;i<=2;i++){const x=i*933+j*(t*385%933);word('SHATEKI   QUEST',x,0,825,53,'#cbe6ff',1.8,0,'SQIntroBody');rect(x+438,-27,10,53,O)}
 c.restore()}
 }else{
 for(let j=0;j<3;j++){let tip=(t-2.23-j*.265)*4750-250;
 if(tip>-512&&tip<3300)dart(360,tip,1.33)}
 }
 return
}
function broadcast(){
 c.save();const pad=wide?61:39,y=wide?48:63;
 word('SHATEKI',pad+53,y,106,25,W,0,.16);word('QUEST',pad+157,y,82,25,O,0,.16);
 c.beginPath();c.arc(w-pad-72,y,6.8,0,7);c.fillStyle=O;c.fill();word('LIVE',w-pad-27,y,54,19,W,0,0,'SQIntroBody');c.restore()
}
function rail(y,txt,dir,alpha=1){
 c.save();c.globalAlpha*=alpha;const pitch=wide?570:470;
 for(let i=-2;i<5;i++){const xx=i*pitch+dir*(t*126%pitch);word(txt,xx,y,pitch*.81,44,'#d3e8ff',1.4,.14,'SQIntroBody');poly([[xx+.447*pitch,y+16],[xx+.464*pitch,y],[xx+.452*pitch,y-16]],O,6)}
 c.restore()
}

if(t<6.24){
 const count=players.length;
 const space=wide?[0,0,.367,.259,.195,.154][count]:[0,0,.294,.219,.183,.151][count];
 const gap=space*h;
 const bar=gap*(wide?.68:.69);
 const slope=wide?(count<4?-.062:-.032):-.085;
 const leave=s(5.79,.46)**3;
 const tags=['#ff641a','#63dfff','#ffcd49','#f178bc','#66e2b2'];
 c.save();c.translate(w/2,h/2);c.transform(1,slope,0,1,0,0);
 for(let i=0;i<count;i++){
   const sign=i%2===0?-1:1,txt=players[i],col=tags[i],init=3.45+i*(count===2?.21:.118);
   const offset=sign*1.26*w*((1-ease(init,.46))+leave);
   const y=(i-(count-1)*.5)*gap;
   c.save();c.translate(offset,y);
   rect(-w*.69,-bar*.5,w*1.38,bar,'rgba(2,7,20,.85)');
   rect(-w*.69,-bar*.5,w*1.38,2.5,col);
   rect(-w*.69,bar*.5-2.5,w*1.38,2.5,col);
   let height=bar*.69;
   c.font='800 200px SQIntroDisplay,sans-serif';
   const prop=c.measureText(txt).width/(c.measureText('H').actualBoundingBoxAscent||140);
   let maxWidth=w*(wide?.73:.824);
   let width=Math.min(maxWidth,prop*height*(wide?1.63:1.12));
   height=Math.min(height,width/prop*1.64);
   const drift=sign*(t-4.7)*.009*w;
   c.globalAlpha=.12;
   for(let j of [-1,1]){
     const echo=Math.min(.91*w,prop*bar*1.4);
     word(txt,j*(.55*width+.5*echo+.07*w)+drift*1.8,0,echo,bar*.83,col,1.6,.14);
   }
   c.globalAlpha=1;
   // Break long saved names into two lines rather than compressing every glyph.
   if(prop*bar*.69>maxWidth*1.62 && txt.includes(' ')){
    const words=txt.split(/\s+/);let lines,shortest=Infinity;
    for(let cut=1;cut<words.length;cut++){
      const pair=[words.slice(0,cut).join(' '),words.slice(cut).join(' ')];
      const max=Math.max(...pair.map(line=>c.measureText(line).width));
      if(max<shortest){shortest=max;lines=pair;}
    }
    lines.forEach((line,j)=>word(line,drift,(j-.5)*bar*.45,Math.min(maxWidth,c.measureText(line).width*bar*.35/140),bar*.34,W,0,.14));
   }else word(txt,drift,0,width,height,W,0,.14);
   c.restore();
 }
 for(let i=0;i<count-1;i++){
   const factor=ease(3.66+(i+1)*(count===2?.21:.118),.24)*(1-leave);
   if(factor<=0)continue;
   c.save();c.translate(0,(i+1-count*.5)*gap);
   const u=gap*.29*factor;c.scale(u,u);
   poly([[-1.04,.5],[-.76,-.5],[1.04,-.5],[.76,.5]],O);
   word('V',0,0,.68,.68,N,0,.13,'SQIntroBody');c.restore();
 }
 c.restore();
 if(!wide&&count<=3){rail(h*.132,'SHATEKI QUEST',1,.53);rail(h*.868,'SHATEKI QUEST',-1,.53)}
 broadcast()
}else{
 c.save();c.translate(w*.5,h*.5);c.transform(1,-.075,0,1,0,0);
 const rows=['LET’S','PLAY','DARTS!'];
 for(let i=0;i<3;i++){
 let a=[6.24,6.9,7.72][i],k=ease(a,.33);let sign=i===1?1:-1;
 let y=(i-1)*h*(wide?.236:.194);
 let width=(wide?[.481,.495,.652]:[.702,.704,.877])[i]*w;
 let x=sign*w*((1-k)+s(9.04+i*.043,.35)**3);
 if(t<a){c.globalAlpha=.22;word(rows[i],0,y,width,h*(wide?.208:.167),W,2.5,.13);c.globalAlpha=1;continue}
 let impact=Math.exp(-(t-a)*7);
 c.save();c.translate(x,y);c.scale(1+.18*impact,1+.18*impact);
 word(rows[i],0,0,width,h*(wide?.208:.167),i===2?O:W,0,.13);c.restore()
 }
 c.restore();
 if(!wide){rail(h*.127,'SHATEKI QUEST',1,.58);rail(h*.872,'SHATEKI QUEST',-1,.58)}
 broadcast()
 }
}
// The wipe is in screen space, independent of perspective. Its centre covers the entire frame.
function swipe(c,w,h,n) {
 if(n<=0||n>=36)return;
 const span=w*1.14+h*.26,z=(span+w+.25*h+300)*(n/36)-span-150;
 c.save();c.translate(z,0);c.transform(1,0,-.25,1,0,0);
 c.fillStyle='#fff';c.fillRect(-14,0,span+28,h);
 c.fillStyle='#06070a';c.fillRect(0,0,span,h);
 for(let j=0;j<4;j++){
   c.fillStyle=j%2?'#ffffff':'#08090c';
   c.fillRect(span+17+j*13,0,6,h);c.fillRect(-23-j*13,0,6,h)
 }
 c.font='800 200px SQIntroDisplay,sans-serif';c.textBaseline='alphabetic';c.textAlign='center';
 const txt='SHATEKI QUEST',sy=h/10/(c.measureText('H').actualBoundingBoxAscent||140);
 const sx=w*.91/c.measureText(txt).width;
 c.fillStyle='#fff';c.strokeStyle='#fff';
 for(let k=0;k<9;k++){
  c.save();c.translate(span*.5,(k+.5)*h/9+h*.05);c.scale(sx,sy);
  c.lineWidth=1.65/sy;
  if(k===4)c.fillText(txt,0,0);else c.strokeText(txt,0,0);
  c.restore();
 }c.restore()
}
export function createStage(canvas,electric=false) {
 const surface=document.createElement('canvas'),stage=createSurface(surface,electric);
 const ctx=canvas.getContext('2d',{alpha:true});
 return {dispose:stage.dispose,draw(frame,names,amber=true,scale=1){
  if(!Array.isArray(names)||names.length<2||names.length>5||names.some(n=>typeof n!=='string'||!n.trim()))throw Error('Supply two to five names in confirmed throw order.');
  const players=names.map(n=>n.trim().toUpperCase());
  const w=canvas.width,h=canvas.height;
  if(!electric||!stage.gpu)scale=1
  const sw=Math.round(w*scale),sh=Math.round(h*scale)
  if(surface.width!==sw||surface.height!==sh){surface.width=sw;surface.height=sh}
  ctx.clearRect(0,0,w,h);
  if(frame<0||frame>636)return;
  if(frame>=18&&frame<618){
   const t=frame<225?(frame-18)/60:frame<410?3.45+(frame-225)*2.79/185:6.24+(frame-410)/60;
   stage.draw(t,+amber,players,scale);
   ctx.drawImage(surface,0,0,w,h)
   if(electric&&t<3.45)discharge.runway(ctx,t,w,h)
   if(electric&&t>=3.45&&scale<1){
    // Keep bolts, names, and titles on the full-size canvas.
    discharge.titles(ctx,t,w,h,players.length)
    drawArt(ctx,t,w,h,players)
   }
  }
  swipe(ctx,w,h,frame);
  swipe(ctx,w,h,frame-392);
  swipe(ctx,w,h,frame-600);
 }}
}

export {fragment,drawArt}
