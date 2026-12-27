const metals={Gold:['#ffb12e','#fff6ae','#a04b09'],Silver:['#91caff','#f9ffff','#345d9d'],Bronze:['#f19767','#ffe7b8','#843220'],Misfire:['#ff5666','#ffd9d8','#98122b'],Level:['#63e6ff','#e6ffff','#265ad0']}
const artPaths={
 cup:'<path d="M36 29H24Q24 49 41 49M64 29H76Q76 49 59 49M50 55V68M38 70H62" fill="none" stroke-width="5"/><path d="M33 25H67Q67 57 50 59Q33 57 33 25"/>',
 target:'<g fill="none" stroke-width="4"><circle cx="48" cy="52" r="21"/><circle cx="48" cy="52" r="12"/><path d="M48 52L70 30"/></g><path d="M60 39V30L70 20V30H80L70 40Z"/><circle cx="48" cy="52" r="4"/>',
 bolt:'<path d="M52 21L29 55H47L40 78L73 42H55L67 21Z"/>',
 house:'<path d="M22 48L50 23L78 48H69V69H55V52H45V69H31V48Z"/>',
 miss:'<path d="M32 32L68 68M68 32L32 68" stroke-width="10"/>',
 flag:'<path d="M30 72V26" stroke-width="4"/><path d="M32 26H42V36H32ZM52 26H62V36H52ZM42 36H52V46H42ZM62 36H72V46H62ZM32 46H42V56H32ZM52 46H62V56H52Z"/>'
}
let badgeId=0
export function medal(item){
 const [metal,light,dark]=metals[item.tier],id='m'+badgeId++,g='url(#'+id+')',f='url(#'+id+'f)'
 const art=artPaths[item.art]||'<text x="50" y="61" text-anchor="middle" style="font:800 32px SqWalkDisplay">'+item.art+'</text>'
 return `<svg class="medal" viewBox="0 0 100 106" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="${light}"/><stop offset=".2" stop-color="${metal}"/><stop offset=".4" stop-color="${light}"/><stop offset=".72" stop-color="${metal}"/><stop offset="1" stop-color="${dark}"/></linearGradient><radialGradient id="${id}f" cx=".45" cy=".25" r=".83"><stop stop-color="${dark}"/><stop offset=".72" stop-color="#121a36"/><stop offset="1" stop-color="#080f27"/></radialGradient></defs>
 <path fill="${dark}" stroke="${dark}" stroke-width="3" d="M50 7L92 27V71L50 102L8 71V27Z"/>
 <path fill="${g}" stroke="${light}" d="M50 2L94 23V67L50 99L6 67V23Z"/>
 <path fill="${f}" stroke="${dark}" stroke-width="2" d="M50 10L87 28V63L50 90L13 63V28Z"/>
 <circle cx="50" cy="49" r="32" fill="none" stroke="${metal}" stroke-dasharray="1 3" opacity=".8"/>
 <path d="M6 23L50 2L94 23L50 7Z" fill="white" opacity=".55"/>
 <g transform="translate(0 2)" fill="#060d20" stroke="#060d20">${art}</g><g fill="${g}" stroke="${light}" stroke-linejoin="round">${art}</g>
 <path fill="${g}" d="M18 65L41 78L50 75L59 78L82 65L50 93Z"/><path fill="${light}" d="M50 73L52 78L58 79L53 83L54 89L50 86L46 89L47 83L42 79L48 78Z"/></svg>`
}
export function burst(scene,selector,reduced){
 const target=scene.querySelector(selector)
 if(!target||reduced())return
 const layer=document.createElement('div');layer.className='spark';target.append(layer)
 for(let j=0;j<38;j++){
  const a=j*2.4,d=22+(j*17)%30
  const el=document.createElement('span');layer.append(el)
  el.style.cssText='--dx:'+Math.cos(a)*d+'cqw;--dy:'+Math.sin(a)*d+'cqw;--spin:'+(j*107)+'deg;--delay:'+(j%7)*19+'ms;background:'+['#ffb32e','#fef4a1','#6cdbff','#ffffff'][j%4]
 }
}
