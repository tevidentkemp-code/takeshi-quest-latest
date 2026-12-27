// Keep shadow styles with the component so even the first frame is styled.
export const presentation = String.raw`
*{box-sizing:border-box}
.shell{margin:0;background:linear-gradient(#030b1fd9,#010716ef),url(./assets/finish/arena.jpg) center/cover;color:#f6faff;font:700 14px SqWalkBody,sans-serif;display:grid;place-items:center;height:100dvh;overflow:hidden;--gold:#ffb647;--ice:#5ce6ff}
main{container-type:inline-size;width:min(100vw,510px,59dvh);min-width:min(100vw,320px);height:100dvh;max-height:1000px;display:flex;flex-direction:column;background:#050e22;box-shadow:0 0 75px #000b;overflow:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}

header,.line,.person,.row,nav,footer,.strip,.legend{display:flex;align-items:center;gap:2cqw}
header{height:clamp(44px,6.3dvh,62px);flex:none;padding:0 1cqw;background:linear-gradient(110deg,#050d20,#0a1d3c);border-bottom:1px solid #24456a}
i,h1,h2,b,button{font:800 5cqw/1 SqWalkDisplay,sans-serif;text-transform:uppercase}
i,h1,h2,.tilt{display:inline-block;transform:skew(-10deg);font-style:normal;margin:0}
em{color:#ff9c29;font-style:normal}
small,.tag,.cols,.strip,.legend{font:700 clamp(10px,2.8cqw,14px)/1.15 SqWalkBody,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#bed3ef}
header small{color:white;padding:4px 7px;border-radius:3px;background:#c21140;font-size:2.7cqw}
header button{background:none;border:none;font:22px sans-serif;min-width:44px}
header button:last-child{margin-left:auto;font-size:27px}
button{cursor:pointer;min-height:44px;color:inherit;border:1px solid #456a97;border-radius:8px;background:linear-gradient(#1a355c,#0a1831);touch-action:manipulation;letter-spacing:.025em}
button:active{filter:brightness(1.4);transform:translateY(1px)}
button:focus-visible{outline:3px solid white;outline-offset:-4px}
button:disabled{opacity:.45;cursor:default}
#scene{flex:1;min-height:0;display:flex;flex-direction:column}
.hero{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;height:clamp(82px,16dvh,46cqw);flex:none;background:radial-gradient(ellipse at 12% 80%,#48295055,transparent 55%),linear-gradient(115deg,#101c40,#0a3a81 54%,#08132b 55%)}
.hero:before{content:'';position:absolute;inset:0;background:radial-gradient(#88cfff36 .7px,transparent 1px) 0 0/4px 4px;z-index:-2}
.photo{position:absolute;right:-4%;width:57%;height:100%;top:0;clip-path:polygon(17% 0,100% 0,100% 100%,0 100%);background:url(./assets/walk-on/bull.webp) center/cover;z-index:-1}
.hero:after{position:absolute;content:'';left:51.6%;height:130%;width:2px;transform:skew(-15deg);background:#78eaff;box-shadow:-4px 0 0 #2474ce,0 0 12px #46daff}
.copy{padding-left:4cqw;display:grid;gap:1.1cqw;justify-items:start}
.copy small{font-size:3cqw;letter-spacing:.16em;color:white}
h1{font-size:min(12.4cqw,5.8dvh);text-shadow:0 4px 8px #010b28}
.tag{background:#06152dd9;border-left:3px solid var(--gold);padding:1.2cqw 2cqw;color:white;letter-spacing:.04em;transform:skew(-10deg)}
.winner{height:clamp(120px,23dvh,57cqw);background:linear-gradient(112deg,#091531,#163675 48%,#e4952f)}
.winner:after{background:#ffe193;box-shadow:-4px 0 #d08322,0 0 14px orange}
.winner .photo,.avatar{background-image:url(./assets/avatars/celebration-sprite.webp);background-size:600% 500%;background-position:var(--pos)}
.winner .photo{height:71.25cqw;top:50%;transform:translateY(-43%)}
.winner small,.gold{color:var(--gold)}
.winner h1{font-size:13cqw}
.winner .tag{font-size:3.2cqw}
.strip{flex:none;min-height:clamp(52px,8.2dvh,85px);background:linear-gradient(90deg,#0b1d48,#041432);border-block:1px solid #6cb9ff;border-bottom:2px solid #ff8c25;justify-content:space-between;text-align:center;gap:0}
.strip>div{flex:1;display:grid;gap:1cqw}
.strip b{font-size:7.5cqw;color:white}
.strip>div+div{border-left:1px solid #355179}
.strip .accent{color:var(--gold)}
.strip .target{flex:1.28;align-self:stretch;align-content:center;background:linear-gradient(145deg,#cd69ff,#40caff);color:#071333;clip-path:polygon(14% 0,100% 0,100% 100%,0 100%);padding-left:3cqw}
.target b{color:inherit}
.darts{display:flex;gap:1cqw;justify-content:center}
.darts span{border:1px solid #496893;border-radius:4px;width:11cqw;padding:1.4cqw 0;color:white;font-size:3.3cqw}
.darts span:last-child{border-color:#fff}
.strip .visit{flex:2}

.content{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding:2.8cqw;display:flex;flex-direction:column;gap:2.6cqw;background:linear-gradient(#001535d9,#050e22eb),url(./assets/finish/arena.jpg) center/cover}
.content>*{flex-shrink:0}
.panel{border:1px solid #31537b;border-radius:9px;overflow:hidden;background:#071832e8}
.cols,.row{display:grid;grid-template-columns:1fr repeat(4,10%) 17%;gap:0;text-align:center}
.cols{min-height:7.4cqw;font-size:2.6cqw;letter-spacing:.04em;background:#061431}
.cols span:first-child{text-align:left;padding-left:3cqw}
.row{background:linear-gradient(105deg,#102e59,#081938);border-top:1px solid #284572;min-height:clamp(44px,8dvh,20cqw);font:800 4.6cqw SqWalkDisplay}
.row.active{background:linear-gradient(95deg,#0f63d3,#103f8d);box-shadow:inset 4px 0 var(--ice)}
.person{padding-left:2.6cqw;text-align:left;gap:1.5cqw;text-transform:uppercase}
.avatar{display:block;width:9cqw;aspect-ratio:1;border-radius:50%;background-image:url(./assets/avatars/avatar-sprite.webp);box-shadow:0 0 0 1px #89b1db}
.total{align-self:stretch;display:grid;place-items:center;background:#132f54;font-size:6.2cqw}
.active .total{color:#00152c;background:#58ddff}
.line{justify-content:space-between}
.race{flex:1;display:flex;flex-direction:column;min-height:108px;padding:2.4cqw 3cqw;gap:1cqw}
.race svg{width:100%;height:100%;flex:1;min-height:45px;overflow:visible}
.race h2{font-size:4.3cqw}
.legend{font-size:2.6cqw;gap:1.5cqw;letter-spacing:0}
.legend span:before{content:'●';color:var(--c);margin-right:3px}
.hint{display:flex;justify-content:space-evenly;padding:2cqw 0;font-size:3.5cqw;color:#daf0ff;gap:1cqw}
.hint strong{color:var(--gold)}
footer{flex:none;padding:2.5cqw;border-top:1px solid #41628c;background:linear-gradient(#102749,#041128);box-shadow:0 -5px 15px #0005}
footer button{flex:1;min-height:clamp(49px,8dvh,81px);font-size:5.3cqw}
button small{display:block;margin-top:4px;color:inherit;letter-spacing:.05em}
.outer{background:linear-gradient(#069467,#034331);border-color:#4fd5ac}
.inner,.primary{background:linear-gradient(#ffd266,#ff9120);color:#081635;border-color:#ffebae;box-shadow:inset 0 -3px #d7690c}
.miss{background:linear-gradient(#80233a,#441023);border-color:#ff718c}
.pad button{font-size:7.4cqw}
.pad button small{font-size:3.2cqw}
.pad .miss{flex:.8}
.primary{flex:1.6}

.results{grid-template-columns:1fr 16% 23% 18%}
.first{box-shadow:inset 4px 0 var(--gold);background:linear-gradient(110deg,#614327,#191e35)}
.first .total{color:#241606;background:linear-gradient(125deg,#ffdf83,#ff9d2f)}
.results .person b{font-size:4.8cqw}
.results .person small,.results div small{display:block;font-size:2.5cqw}
.results .person small{color:var(--gold)}
.results.row{min-height:clamp(52px,9dvh,24cqw)}
.results .avatar{width:10cqw}
.tabs{display:flex;gap:1.5cqw}
.tabs button{flex:1;font-size:4.4cqw}
.chosen{background:linear-gradient(#1557ab,#093777);border-color:#68d9ff;box-shadow:inset 0 -3px #53deff}
table{border-collapse:collapse;width:100%;text-align:center;font:700 3.6cqw SqWalkBody}
th,td{height:9cqw;border-bottom:1px solid #2c4667}
th{color:#a7c5eb;text-transform:uppercase;font-size:3cqw;position:sticky;top:0;background:#091a39}
td:first-child{color:var(--ice)}
tr:nth-child(even){background:#10264a}
.banner{padding:3cqw;background:linear-gradient(115deg,#132f60,#0a1836);border-left:3px solid #5cdbff;font-size:3.6cqw}
.banner h2{margin-bottom:1.5cqw;color:var(--ice)}
.boardHit{animation:impact .6s ease-out both}
.boardHit:before{content:'';position:absolute;left:50%;top:50%;width:16%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;box-shadow:0 0 15px 5px #ffe269;background:#ffeb91a6}
.boardHit.outerHit:before{width:34%;border:4cqw solid #99ffc597;background:none;box-sizing:border-box}
.boardHit.zero:before{display:none}

@keyframes impact{40%{scale:1.16;filter:brightness(1.45)}
}
@keyframes slide{from{transform:translateX(27%);opacity:0}
}
@keyframes up{from{transform:translateY(16px);opacity:0}
}
@keyframes sweep{0%{left:-55%}
100%{left:120%}
}
.reveal .photo{animation:slide .42s cubic-bezier(.2,.8,.2,1) both}
.reveal .copy,.reveal .row{animation:up .34s both}
.reveal .row:nth-child(3){animation-delay:.11s}
.reveal .row:nth-child(4){animation-delay:.17s}
.reveal .hero:before{inset:0 auto 0 -55%;width:45%;z-index:1;background:linear-gradient(95deg,transparent,#fff7,transparent);transform:skew(-15deg);animation:sweep .65s ease-out;pointer-events:none}

.details{width:min(90%,395px);padding:20px;border-radius:12px;color:white;background:#0a1a37;border:1px solid #5483be}
dialog::backdrop{background:#000b}
.details button{width:100%;margin-top:10px;font-size:20px}
.details h2{font-size:26px}
#reader{position:fixed;clip-path:inset(100%)}
@media(max-height:720px){.content{gap:1.6cqw;padding:2cqw}
.race{min-height:82px}
.hint{padding:1cqw 0}
}

@media(prefers-reduced-motion:reduce){*{animation:none!important}
}
@media(min-width:660px){main{border-inline:1px solid #274068}
}

#scene{overflow:hidden}
.cols{align-items:center}
.hero:after{left:51.6%;transform:skew(-14deg)}
.photo{right:-3%}
.winner .photo{transform:translateY(-38%)}
.winner .photo[style*="60% 0%"]{transform:translateY(-34%)}
.winner .copy{gap:2.3cqw}
.hero:before{opacity:.6}
.result .content{gap:1.8cqw}
.result .race{min-height:75px}
.results.row{min-height:clamp(48px,8dvh,20cqw)}
.result .banner{padding:1.6cqw 3cqw}
.boardHit:before{width:7%}
.boardHit.outerHit:before{width:17%;border-width:1.7cqw}
.hero .photo{background-repeat:no-repeat}
.winner .photo{background-image:url(./assets/avatars/celebration-sprite.webp)}
.result .hero{background:radial-gradient(ellipse at 44% 85%,#90471c66,transparent 55%),linear-gradient(110deg,#071632,#163e79 54%,#ffb238)}
.result .hero:before{opacity:.35}
.result .strip{border-top-color:#ffb647}
.result .tag{border-left-color:#ffe68b}
.result .hero small:before{content:'★ ';color:#ffcd66}
.result .content:has(.banner) .race{min-height:68px}
.race svg{min-height:28px}

@media(max-height:740px){.result .hero{height:20dvh}
.result .strip{min-height:46px}
.results.row{min-height:7.8dvh}
.result .race{min-height:67px;padding:1.5cqw 3cqw}
.result .content{gap:1.2cqw}
.result .content:has(.banner) .race{display:none}
.result .content:has(.banner) .results.row{min-height:10dvh}
}

@media(max-height:630px){}
.reveal .hero{animation:openCamera .42s cubic-bezier(.18,.75,.3,1)}
@keyframes openCamera{from{height:clamp(82px,16dvh,46cqw)}
}
.reveal .strip b{animation:up .32s .12s backwards}
.reveal .race polyline{stroke-dasharray:550;animation:trace .64s .14s ease-out backwards}
@keyframes trace{from{stroke-dashoffset:550}
to{stroke-dashoffset:0}
}
.result .winner .photo{transform:translateY(-41%)}
.result .winner .photo[style*="60% 0%"]{transform:translateY(-32%)}

@media(max-height:740px){}


.banner.line span{font-size:clamp(11px,3.35cqw,16px)}
.banner.line b{color:var(--ice);font-size:4.3cqw}

.gameNav button{font-size:4.45cqw;white-space:nowrap;padding-inline:1cqw}
.gameNav .primary{flex:1.08}

.post{background:linear-gradient(#031431d4,#030b21ef),url(./assets/finish/arena.jpg) center/cover}

.postHead{display:flex;align-items:center;gap:3cqw;padding:1cqw 3cqw;min-height:clamp(50px,8dvh,84px);border-bottom:1px solid #244b83}

.postHead h1{font-size:7.7cqw;outline:none}
.steps{display:flex;gap:1cqw;transform:skew(-17deg);flex:1}
.steps span{flex:1;height:1.7cqw;background:#233658;max-width:6cqw}
.steps .lit{background:#ffae30;box-shadow:0 0 10px #ff8e2770}

.sound{font:700 2.9cqw SqWalkBody;color:#bcd6ff;background:none;border:none;padding:0 1cqw}

.choose{gap:1.4cqw;padding:2cqw 2.7cqw;background:#081632}
.choose button{flex:1;display:flex;gap:1.8cqw;align-items:center;text-align:left;font-size:4.6cqw;padding:1.7cqw 1.5cqw;color:#cddffa;min-height:clamp(48px,7dvh,68px)}

.choose .chosen{color:white;background:linear-gradient(110deg,#145aac,#113470)}
.choose small{font-size:2.65cqw;color:#7eedff;letter-spacing:.02em}
.choose .avatar{width:8.5cqw}

.postBody{display:flex;flex:1;flex-direction:column;min-height:0;overflow:auto;overflow-x:hidden;scrollbar-width:thin}

.xpHero{position:relative;display:flex;align-items:center;isolation:isolate;overflow:hidden;min-height:29cqw;flex:1;background:radial-gradient(ellipse at 32% 60%,#2055a6,transparent 58%),linear-gradient(115deg,#08142e,#062a65 55%,#ef952d 56%);border-block:1px solid #edaa49}

.xpFace{position:absolute;width:55%;right:-1%;height:69cqw;top:50%;translate:0 -40%;background:url(./assets/avatars/celebration-sprite.webp) var(--pos)/600% 500%;clip-path:polygon(27% 0,100% 0,100% 100%,0 100%)}

.xpFace[style*="60% 0%"]{translate:0 -32%}
.xpCopy{position:relative;z-index:1;padding-left:4cqw;display:grid;justify-items:start;gap:1.5cqw}
.xpCopy small,.podium small{font-size:3.4cqw;letter-spacing:.16em;color:#dbefff}
.xpCopy h1{font-size:13.6cqw;text-shadow:0 3px 0 #152450,0 0 21px #9bf0ff8c;font-variant-numeric:tabular-nums}
.xpCopy em{color:#ffca58;font-size:9cqw}

.levelFlag{padding:1.3cqw 3cqw;transform:skew(-12deg);background:linear-gradient(120deg,#ffdf79,#ff9626);color:#141836;box-shadow:0 0 14px #ff9d3360;font-size:4.4cqw}

.progress{padding:3.3cqw 4cqw;background:linear-gradient(120deg,#0c2751,#091630);border-bottom:1px solid #295587}
.progress b{font-size:5cqw;transform:skew(-8deg)}
.progress small{letter-spacing:.04em;font-size:2.9cqw}
.progress [data-total]{color:#63f4ff;font-size:3.5cqw}

.track{transform:skew(-14deg);border:1px solid #457eb0;box-shadow:inset 0 3px 7px #020615;background:#061026;margin:2cqw 0;height:3.8cqw;position:relative}
.track div{height:100%;background:linear-gradient(90deg,#078cff,#59ffff);box-shadow:0 0 12px #18cfffaa}
.track:after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(5% - 2px),#061632 0 5%)}

.ledger{padding:3cqw 4cqw;display:grid;gap:1cqw}
.post h2{font-size:5.2cqw}
.entry{height:clamp(32px,5.7dvh,13cqw);border-bottom:1px solid #254067;display:flex;align-items:center;justify-content:space-between;color:#d3e6ff;font-size:3.8cqw}
.entry b{font-size:5cqw;color:var(--ice)}
.entry .minus{color:#ff8099}

.cabinet{padding:2.8cqw;display:grid;gap:3cqw}
.cabinet section>.line{margin:0 1cqw 2cqw}
.cabinet p{margin:0;text-align:center;color:#aac6eb;font-size:3.3cqw}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:2cqw}

.Gold{--metal:#ffbe48;--shadow:#9e590e}
.Silver{--metal:#caedff;--shadow:#3a6bb2}
.Bronze{--metal:#ffc09c;--shadow:#984934}
.Misfire{--metal:#ff7986;--shadow:#ae1c48}

.tiles button{display:flex;align-items:center;gap:1.5cqw;text-align:left;font-size:4.3cqw;position:relative;overflow:hidden;background:radial-gradient(circle at 21% 60%,var(--shadow),transparent 45%),linear-gradient(120deg,#142544,#09162f);border:1px solid color-mix(in srgb,var(--metal) 60%,#082040);padding:2.4cqw 1.3cqw;min-height:18cqw}

.tiles button small{font-size:3.2cqw;color:var(--metal);letter-spacing:.025em}
.tiles .medal{width:13cqw;flex:none}
.tiles button:only-child{grid-column:1/-1;font-size:6cqw;padding:3cqw;gap:4cqw;min-height:28cqw;background:radial-gradient(ellipse at 20% 45%,var(--shadow),transparent 52%),linear-gradient(118deg,#0b1d46,#13254b)}
.tiles button:only-child .medal{width:21cqw}
.tiles button:only-child small{font-size:4cqw}

.medal{display:block;filter:drop-shadow(0 4px 4px #01051990)}
.detail{text-align:center}
.detail .medal{width:45%;margin:15px auto}
.detail b,.detail small{color:var(--metal)}
.detail b{font-size:26px}
.detail p{font-size:16px;line-height:1.4}
.detail h2{font-size:32px}
.details:has(.detail){background:radial-gradient(circle at 50% 30%,#25406e,transparent 55%),#091732}

.podium{position:relative;isolation:isolate;overflow:hidden;flex:1;min-height:53cqw;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6cqw;text-align:center;background:radial-gradient(ellipse at 50% 43%,#ce782966,transparent 50%),linear-gradient(#040d2580,#0513339e),url(./assets/finish/arena.jpg) center/cover;border-top:1px solid #4870a7}

.podium:before{content:'';position:absolute;z-index:-1;width:150%;aspect-ratio:1;background:repeating-conic-gradient(#ffce6d25 0deg,transparent 7deg 16deg);mask-image:radial-gradient(closest-side,black,transparent);top:45%;translate:0 -50%}

.prize{width:min(45cqw,23dvh);position:relative;filter:drop-shadow(0 0 22px #ffaf396b)}
.prize svg{width:100%}
.podium h1{font-size:min(11cqw,5dvh);color:#ffce62;text-shadow:0 3px 0 #83420d,0 0 30px #ffaf3755}
.podium b{font:700 3.7cqw SqWalkBody;text-transform:none;max-width:90%}
.wrapup{display:flex;align-items:center;padding:3cqw 0;text-align:center;background:#071833;border-block:1px solid #355887}
.wrapup>div{flex:1;display:grid;gap:1cqw}
.wrapup>div+div{border-left:1px solid #31517a}
.wrapup b{color:#fff;transform:skew(-9deg);font-size:6.5cqw}
.wrapup>div:first-child b{color:#64efff}

.spark{position:absolute;inset:50% 0 0 50%;pointer-events:none}
.spark span{position:absolute;width:1.2cqw;height:2.3cqw;animation:scatter .86s var(--delay) cubic-bezier(.15,.68,.3,1) both}

@keyframes scatter{from{transform:scale(.4);opacity:0}
15%{opacity:1}
to{transform:translate(var(--dx),var(--dy)) rotate(var(--spin));opacity:0}
}

@keyframes stamp{0%{transform:scale(.35) rotateY(-75deg);opacity:0}
65%{transform:scale(1.13) rotateY(12deg)}
100%{transform:scale(1)}
}

@keyframes shine{from{translate:-160% 0}
to{translate:230% 0}
}

@keyframes rays{to{rotate:42deg}
}

.fresh .entry,.fresh .tiles button{animation:up .28s calc(var(--j)*65ms) backwards}
.fresh .prize,.fresh .detail .medal,.fresh .levelFlag{animation:stamp .52s both}
.fresh .tiles button:after{content:'';position:absolute;inset:0 30% 0 0;background:linear-gradient(115deg,transparent,#fff4,transparent);pointer-events:none;animation:shine .68s calc(.12s + var(--j)*65ms) both}
.fresh .podium:before{animation:rays 5s ease-out forwards}
.fresh .podium h1{animation:up .34s .28s backwards}
.fresh .xpCopy{animation:up .24s both}

@media(max-height:740px){.ledger{padding:2.3cqw 4cqw;gap:0}
.progress{padding:2.4cqw 4cqw}
.entry{height:5.4dvh}
.choose{padding-block:1.2cqw}
.postHead{min-height:44px}
.podium{gap:1.1cqw}
.prize{width:21dvh}
.wrapup{padding:2.2cqw 0}
.tiles button{padding:1cqw;min-height:16cqw}
.tiles button:only-child{padding:1.5cqw;min-height:21cqw}
.tiles button:only-child .medal{width:17cqw}
}

.wrapup{overflow:hidden}
.wrapup b{justify-self:center}
.expanded .tiles{grid-template-columns:1fr}

.expanded .tiles button,.expanded .tiles button:only-child{min-height:calc(min(16dvh,36cqw));padding:2cqw;gap:3cqw;font-size:5.5cqw}

.expanded .tiles button .medal,.expanded .tiles button:only-child .medal{width:22cqw}
.caption{display:block;margin:1.3cqw 0;color:#deebff;font:700 3.5cqw/1.28 SqWalkBody;text-transform:none;letter-spacing:0}
.expanded .tiles small{font-size:3.6cqw}
.detail .medal{animation:stamp .33s both}

@media(max-height:740px){.cabinet{padding:1.7cqw 2.5cqw;gap:1cqw}
.cabinet section>.line{margin-bottom:1cqw}
.tiles{gap:1.3cqw}
.tiles button{min-height:44px;padding:1cqw}
.tiles .medal{width:11cqw}
.tiles button:only-child{min-height:18cqw;padding:1cqw}
.tiles button:only-child .medal{width:15cqw}
.cabinet p{font-size:3.15cqw}
.expanded .tiles button,.expanded .tiles button:only-child{min-height:24cqw;padding:1.3cqw 2cqw}
.expanded .tiles button .medal,.expanded .tiles button:only-child .medal{width:17cqw}
.expanded .caption{font-size:3.4cqw}
.expanded .tiles button span small{font-size:3.1cqw}
}

@media(prefers-reduced-motion:reduce){.detail .medal{animation:none}
}

.quiet{flex:1;display:grid;text-align:center;align-content:center;justify-items:center;gap:3cqw;padding:6cqw}
.quiet .avatar{width:27cqw;border:2px solid #83deff;box-shadow:0 0 30px #4db9fa66}
.quiet h2{font-size:8cqw}
.quiet h1{color:var(--ice)}
.quiet p{margin:0;max-width:65cqw;line-height:1.45;font-size:4cqw;color:#d2e8ff}

.theatre header{display:none}
.arena{position:relative;background:#030919;isolation:isolate}

.set{position:absolute;inset:0;overflow:hidden;container-type:size}

.venue,.set canvas,.finishCard:before{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.venue,.finishCard:before{background:url(./assets/finish/stage-clean.png) center/100% 100% no-repeat}

.topline{display:flex;align-items:center;justify-content:space-between;padding:0 4cqw;position:absolute;top:1%;width:100%;text-shadow:0 2px 6px #001437}

.topline button{background:none;font:700 3.2cqw SqWalkBody;border:none}

.champ{background-position:left center;background-size:200% 100%;aspect-ratio:3/4;position:absolute;pointer-events:none}

.champ.right{background-position:right center}

.set .champ{left:50%;translate:-50% 0;bottom:34%;height:min(43cqh,91cqw);mask-image:linear-gradient(black 90%,transparent 99%);filter:drop-shadow(0 0 12px #ffac3155)}

.crown{position:absolute;left:50%;transform:translateX(-50%) skew(-10deg);top:16.8%;white-space:nowrap;text-shadow:0 4px 2px #030b21,0 0 18px #3575f7;color:white;font:800 min(9.3cqw,5.1cqh)/1 SqWalkDisplay;text-transform:uppercase;letter-spacing:.035em}

.crown span{font-size:.57em;color:#ffd175;vertical-align:middle}

.ribbon{position:absolute;top:59%;width:100%;height:15%;display:flex;align-items:center;justify-content:center;flex-direction:column;isolation:isolate;filter:drop-shadow(0 6px 7px #000a)}

.trim,.trim:before,.trim:after{position:absolute;inset:0;clip-path:polygon(5% 0,100% 0,95% 100%,0 100%);background:linear-gradient(105deg,#7f480a,#ffd780 15%,#fff 40%,#ffa42e 75%,#feeeca);z-index:-1}

.trim:before,.trim:after{content:'';inset:2.5% 1%;background:linear-gradient(100deg,#b12779,#4b1158 12%,#23154c 33%,#080f2e 64%,#163778 91%,#15baf5)}

.trim:after{inset:6% 2%;opacity:.38;background:repeating-linear-gradient(106deg,#ffc85377 0 2px,transparent 2px 5px);mask-image:linear-gradient(90deg,#000,transparent 22% 78%,#000)}

.ribbon h1{outline:0;font:800 min(20cqw,10.1cqh)/.96 SqWalkDisplay;letter-spacing:.015em;background:linear-gradient(#fffced 10%,#ffe595 43%,#ffb52d 68%,#ffe298);background-clip:text;color:transparent;padding:0 3cqw;text-shadow:none;filter:drop-shadow(0 3px 0 #784215)}

.ribbonScore{margin-top:1cqh;font:700 min(3.2cqw,1.8cqh) SqWalkBody;text-transform:uppercase;letter-spacing:.14em}

.stageScores{position:absolute;inset:77% 6% auto;display:flex;background:#051229e8;border:1px solid #5276ac;border-radius:7px;padding:1.5cqh 0}

.stageScores>div{flex:1;display:flex;align-items:center;gap:2cqw;justify-content:center}
.stageScores>div+div{border-left:1px solid #43659a}
.stageScores small{color:#fff;font:800 4.6cqw SqWalkDisplay;letter-spacing:.04em}
.stageScores b{font-size:7cqw}
.stageScores>div:first-child *{color:#ffce5e}

.stageTools{position:absolute;bottom:1.6%;padding:0 2.5%;display:flex;gap:1.5cqw;width:100%;align-items:center}
.stageTools button{font-size:4.35cqw;padding:0;min-height:clamp(44px,7dvh,70px);flex:1}
.stageTools .primary{flex:1.5}
.skipShow{position:absolute;right:3%;bottom:2%;background:#051938e8;min-width:23cqw;font-size:4cqw}

.after{background:linear-gradient(#051736ba,#050c1edb),url(./assets/finish/arena.jpg) center/cover}
.matchHeading{position:relative;display:grid;gap:1cqw;padding:2.4cqw 4cqw 3cqw;background:linear-gradient(115deg,#082048cc,#071536a8);border-bottom:1px solid #39629b}
.matchHeading small{color:var(--ice)}
.matchHeading h1{font-size:8cqw;outline:0}
.matchBody{flex:1;display:flex;flex-direction:column;overflow:auto;padding:3cqw;gap:2.4cqw;scrollbar-width:thin}
.matchBody>*{flex-shrink:0}
.matchBody h2{font-size:5.3cqw}
.leadHero,.finishCard{overflow:hidden;position:relative;background:linear-gradient(90deg,#03112b 7%,#0b1f48ac 41%,transparent),url(./assets/finish/stage-clean.png) center 34%/cover;border:1px solid #d39944;border-radius:9px;display:flex;align-items:center;padding:3cqw 4cqw;min-height:28cqw;flex:1}
.leadHero .champ{width:43%;right:3%;top:3%}
.leadHero small,.yellow,.yellow small{color:#ffcb68}
.leadHero h2{display:block;font-size:10.5cqw;margin:1cqw 0}
.leadHero b{font-size:4.3cqw}
.rankPanel{border-radius:8px;overflow:hidden;border:1px solid #335b8c}
.matchGrid{grid-template-columns:1fr 21% 22% 15%}
.matchGrid.row{min-height:clamp(46px,6.55dvh,66px)}
.matchGrid b{font-size:4.85cqw}
.matchGrid .total{font-size:6.6cqw}

.sequence,.closing{display:flex;gap:1.4cqw}
.sequence button{flex:1;display:grid;justify-items:center;align-content:center;gap:1cqw;padding:1.7cqw 0;font-size:4cqw}
.sequence .avatar{width:8cqw}
.closing button{flex:1;font-size:4.6cqw;background:linear-gradient(#183965,#0a2852)}

.cbLine{padding:1.6cqw 1.8cqw;border-left:3px solid var(--ice);background:#133361;font-size:3.35cqw}

.histGrid{display:grid;grid-template-columns:17% repeat(3,1fr) 6%;align-items:center;text-align:center;gap:.5cqw;padding:0 1cqw}
.histGrid:not(button){color:#c3d9f6;text-transform:uppercase;font-size:3.2cqw;padding-top:2cqw}
.histGrid b{font-size:6cqw}
.histGrid span:first-child,.histGrid span:last-child{color:#70deff}
.history button.histGrid{flex:1;max-height:20cqw;min-height:13cqw}
.matchBody p{color:#c6d8ef;font-size:3.55cqw;margin:0;text-align:center}
.detail .matchHeading{text-align:left}
.previous{position:absolute;right:3%;top:50%;translate:0 -50%;width:44px}
.matchSummary{display:flex;align-items:center;gap:3cqw;background:#0c2955;padding:2cqw;text-align:left;border-left:3px solid #ffb638}
.matchSummary small,.matchSummary b{display:block}
.matchSummary small{margin-top:1cqw;letter-spacing:0}
.matchBody table{background:#061932f0}
.matchBody th,.matchBody td{height:clamp(26px,3.9dvh,38px)}
.matchBody th{position:static}
.matchBody td:first-child{text-transform:uppercase}
.matchBody .gold{color:#ffcf61}
.after.detail .matchBody b{font-size:4.8cqw}

.finishCard{flex-direction:column;justify-content:flex-end;isolation:isolate;padding-bottom:7cqw;gap:2cqw}
.finishCard:before{content:'';z-index:-2}
.finishCard .champ{height:64%;bottom:17%;mask-image:linear-gradient(black 72%,transparent 98%);z-index:-1}
.finishCard h2{font-size:12cqw;color:#ffcd67;text-shadow:0 3px 5px black}
.finishCard b{padding:2cqw;background:#061636}

@media(max-height:740px){.matchBody{padding:1.7cqw 2.7cqw;gap:1.7cqw}
.matchHeading{padding-block:1.8cqw}
.matchGrid.row{min-height:12.2cqw}
.sequence button{padding:1cqw 0}
.sequence .avatar{display:none}
.leadHero{min-height:23cqw;padding-block:1.5cqw}
.leadHero h2{font-size:8.8cqw}
.closing button{min-height:44px}
.xpHero{min-height:27cqw}
.xp .entry{height:4.65dvh}
}

@media(max-height:620px){.standings .leadHero{min-height:21cqw}
.standings .leadHero h2{font-size:7cqw}
.matchBody{gap:1.3cqw}
.matchGrid.row{min-height:11.6cqw}
}

.xp .entry{height:5.25dvh;max-height:12cqw}
.xp .ledger{gap:.8cqw}

@media(max-height:740px){.xp .entry{height:4.3dvh}
.xp .ledger{gap:0;padding:1.7cqw 4cqw}
.detail .matchBody td,.detail .matchBody th{height:3.72dvh}
.detail .matchBody{padding-block:1cqw}
.detail .matchSummary{padding:1.4cqw 2cqw}
.detail .matchHeading{padding-block:1.4cqw}
}

.detail .matchBody table{border:0}
.detail footer button{padding:0 1cqw;font-size:4.45cqw;flex:1}
.detail footer .primary{flex:1.1}

.histGrid b{position:relative}
.histGrid b small{position:absolute;bottom:108%;left:0;width:100%;margin:0;font-size:2.45cqw}
.histGrid b.yellow{transform:translateY(1cqw)}

.set .champ{bottom:32%;height:min(45cqh,92cqw)}

.set .crown{filter:drop-shadow(0 2px 5px #031027)}
.stageTools button{min-width:0}

.xp .postBody{overflow-anchor:none}
.xp .ledger{padding-block:2.4cqw}
.fresh .entry{animation-name:ledgerIn}
@keyframes ledgerIn{from{opacity:0;transform:translateX(-8px)}
}
@media(max-height:740px){.xp .ledger{padding-block:1cqw}
.xp .entry{height:4.2dvh}
}

.runway{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none;background:#03162d}

.topline{z-index:2}

.ribbon{top:57.8%;height:16.4%;justify-content:flex-start;padding-top:.55cqh}

.ribbon h1{font-size:min(18cqw,9.5cqh)}

.stageScores{inset:68% 9% auto;padding:.32cqh 0;border-radius:0;background:none;border:0;border-top:1px solid #7994c280}

.stageScores b{font:800 min(6.5cqw,3.95cqh)/1 SqWalkDisplay}

.stageScores small{font-size:min(4.6cqw,2.65cqh)}
.shell{position:fixed;inset:0;width:100vw;max-width:none;max-height:none;border:0;padding:0;z-index:199999}
.shell:not([open]),[hidden]{display:none!important}
.shell::backdrop{background:#020a16bb}
main{min-height:0}
header{padding:0 3cqw}
header small{margin-left:auto;background:#12624b}
main:has(.arena) header{display:none}
.shell.mini,.mini main{background:none;box-shadow:none;border:0}
.shell.mini::backdrop{background:#00071969}
.mini main{pointer-events:none}
.mini #scene{justify-content:center;overflow:visible}
#sqMiniWin{pointer-events:auto;display:block;position:relative;width:100%;padding:0;border:0;background:transparent;isolation:isolate;box-shadow:0 16px 22px #0008}
#sqMiniWin{font:800 5cqw/1 SqWalkDisplay,sans-serif;text-transform:uppercase;letter-spacing:.025em;outline:none}
.miniNav{gap:1.5cqw;padding:2cqw;background:linear-gradient(#0e2447,#03102a);border:1px solid #284264;border-top:0;box-shadow:none}
.miniNav button{font-size:4.1cqw;min-height:clamp(48px,7.6dvh,72px);padding:0 .6cqw;white-space:nowrap}
.miniNav button:nth-child(2){flex:1.2}
.miniNav .primary{flex:1.38}
.miniScreen.held,.miniScreen.held .miniHeading *,.miniScreen.held .miniPlate{animation:none}
.miniScreen.held{background:#061533 url(./assets/finish/hold.jpg) center/cover}
.miniScreen.impact .miniPlate{opacity:1}
.miniScreen.impact:after{background-size:200% 100%;animation:glide 4.2s ease-in-out infinite alternate}
@keyframes glide{to{background-position:100% 0}}
#sqConfirm{width:min(90vw,360px);background:#081834;border:1px solid #365781;border-radius:12px;color:#fff;overflow:hidden;box-shadow:0 15px 60px #000b;padding:0;text-align:center}
#sqConfirm::backdrop{background:#010712bb}
#sqConfirm h2{padding:22px 8px 4px;font-size:30px;transform:skew(-9deg)}
#sqConfirm p{font:700 16px/1.4 SqWalkBody,sans-serif;color:#dbeaff;margin:9px 8px 22px}
#sqConfirm footer{gap:10px;padding:12px}
#sqConfirm button{flex:1;font-size:22px;min-height:50px}
#sqConfirm:before{content:'';display:block;height:3px;background:linear-gradient(90deg,#ff9421,#ffdf8b,#ff9421)}
@media(max-height:375px){.mini #scene{overflow-y:auto;justify-content:safe center}.miniScreen{max-width:calc((100dvh - 76px)*1.5)}}

.miniScreen{width:min(100%,117dvh);margin:auto;container-type:inline-size;display:block;position:relative;aspect-ratio:3/2;overflow:hidden;background:linear-gradient(125deg,#141331,#041538 78%);animation:openBand .23s cubic-bezier(.1,.78,.3,1) both}
.miniScreen video,.miniFlash{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.miniScreen:before,.miniScreen:after{content:'';position:absolute;inset:0 0 auto;height:3px;z-index:2;background:linear-gradient(90deg,#f07c48,#fff2b9 18%,#ffb741 33%,#fff 68%,#4ad5ff 94%);box-shadow:0 0 12px #ffab50}
.miniScreen:after{inset:auto 0 0}
.noFilm video{display:none}
.noFilm{background:radial-gradient(ellipse at center,#14336a,#031025 72%)}
.noFilm .miniFlash{background:linear-gradient(102deg,transparent 40%,#52dbff,white 50%,#ff9b24 54%,transparent 64%);animation:fly .45s both}
.miniFlash{pointer-events:none;opacity:0}
.miniHeading,.miniPlate{position:absolute;opacity:0}
.miniHeading{inset:8% 0 auto;text-align:center;transform:rotate(-3deg) skew(-11deg);filter:drop-shadow(1px 4px 0 #02081a) drop-shadow(0 3px 8px #000b)}
.miniHeading span,.miniHeading b{display:block;font:800 18cqw/.95 SqWalkDisplay,sans-serif;letter-spacing:.02em;background:linear-gradient(#fff 35%,#97caff 79%,#fff 98%);color:transparent;background-clip:text}
.miniHeading span{font-size:11cqw;letter-spacing:.11em;padding-left:1cqw}
.miniHeading b{background-image:linear-gradient(#fffddf 12%,#ffdb7e 43%,#ff9e11 77%,#ffe196 96%);filter:drop-shadow(0 2px 0 #a64d0c)}
.miniPlate{display:flex;align-items:center;gap:3cqw;inset:auto 6% 10%;height:31%;text-align:left;padding:0 6cqw 0 2.1cqw;overflow:hidden;clip-path:polygon(5% 0,100% 0,95% 100%,0 100%);isolation:isolate;background:linear-gradient(105deg,#ffad31,#fff3b0 24%,#ff981c 74%,#ffe1a1)}
.miniPlate:before{content:'';position:absolute;inset:2px 3px;clip-path:inherit;z-index:-1;background:linear-gradient(110deg,#163e72,#0a2042 46%,#040e22 72%,#123568)}
.miniPlate:after{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 33%,#fff6,transparent 63%);transform:translateX(-110%)}
.miniPortrait>span{display:block;width:100%;aspect-ratio:4/5;transform:translateY(-10%)}
.miniPortrait{height:calc(100% - 4px);aspect-ratio:1.18;clip-path:polygon(11% 0,100% 0,82% 100%,0 100%);flex:none}
.miniCopy{flex:1;min-width:0;display:grid;gap:1.1cqw;transform:skew(-8deg);margin-left:-2cqw}
.miniCopy small,.miniTotal small{color:#ffdf98;letter-spacing:.075em;font-size:2.65cqw;white-space:nowrap}
.miniCopy strong{font:800 9.6cqw/.98 SqWalkDisplay;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.miniCopy strong.longName{font-size:5.15cqw;line-height:1.08}
.miniTotal{display:grid;justify-items:center;color:#ffd376;font-size:10.4cqw;transform:skew(-8deg)}
.impact .miniHeading{opacity:1}
.impact .miniHeading span{animation:gameIn .3s cubic-bezier(.2,.87,.32,1.18) both}
.impact .miniHeading b{animation:winIn .32s .06s cubic-bezier(.15,.8,.34,1.15) both}
.impact .miniPlate{animation:scoreIn .32s .18s cubic-bezier(.16,.83,.26,1.06) both}
.impact .miniPlate:after{animation:glint 5.8s .5s both infinite}
@keyframes glint{0%{transform:translateX(-110%);opacity:0}6%{opacity:.85}15%,100%{transform:translateX(110%);opacity:0}}
@keyframes openBand{from{clip-path:polygon(0 55%,100% 45%,100% 45%,0 55%)}to{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}}
@keyframes gameIn{from{opacity:0;transform:translateX(-65%)}to{opacity:1;transform:none}}
@keyframes winIn{from{opacity:0;transform:translateX(60%) scale(1.45)}to{opacity:1;transform:none}}
@keyframes scoreIn{from{opacity:0;transform:translateY(80%) scale(.82)}to{opacity:1;transform:none}}
@keyframes fly{0%{transform:translateX(-110%);opacity:0}40%{opacity:1}100%{transform:translateX(110%);opacity:0}}
.copy{width:51%;padding-right:2cqw}
.copy h1,.copy>small,.person b,.leadHero h2,.legend span,.sequence button span,.histGrid span,.stageScores small,.choose button span,.xpCopy small,.tag,.podium h1,.postHead h1{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.copy h1{font-size:clamp(18px,var(--winner-size,11cqw),12cqw);padding-right:2px}
.copy h1.longName,.leadHero h2.longName{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;font-size:5.6cqw;line-height:1.03;overflow-wrap:anywhere}
.copy h1,.miniCopy strong,.leadHero h2,.matchSummary b{overflow-wrap:anywhere}
.person{min-width:0}
.person .avatar,.choose .avatar{flex:none}
.person b{font-size:4.3cqw;line-height:1.13}
.person b small{font-size:clamp(9px,2.6cqw,15px)}
.person [data-record]{color:#fcd578}
.row,.cols{grid-template-columns:minmax(0,1fr) 16% 20% 18%}
.matchGrid{grid-template-columns:minmax(0,1fr) 18% 21% 14%}
.matchGrid b{min-width:0}
.legend{display:flex;flex-wrap:wrap;max-width:62%;justify-content:end}
.legend span{max-width:28cqw}
.content .panel,.content .race{flex-shrink:0}
.gameNav button,.after footer button{font-size:4.2cqw;white-space:normal;padding-inline:.75cqw}
.choose{flex:none;overflow-x:auto}
.choose button{min-width:27cqw}
.choose button>span:last-child{flex:1}
.xpCopy{max-width:59%}
.postBody>*{flex-shrink:0}
.postBody p{font-size:3.35cqw}
.postBody .entry{min-height:7cqw}
.podium b,.quiet p,.caption,.detail p{overflow-wrap:anywhere}
.histGrid{grid-template-columns:15% repeat(var(--players),minmax(0,1fr)) 5%}
.histGrid b{font-size:min(5.8cqw,calc(23cqw / var(--players)))}
.histGrid b small{font-size:.56em}
.histGrid:not(button){font-size:clamp(10px,3.25cqw,15px)}
.sequence{display:grid;grid-template-columns:repeat(auto-fit,minmax(15.4cqw,1fr))}
.sequence button{min-width:44px;min-height:54px}
.sequence button span{max-width:15cqw}
.leadHero>div:last-child{min-width:0;width:60%}
.leadHero .champ{top:0}
.champ.cup{background-image:url(./assets/finish/trophy.png)}
.champ.framed{aspect-ratio:4/5;border-radius:48% 48% 0 0;outline:2px solid #ffcf65;box-shadow:0 0 18px #ffb64d85}
.set .champ.framed{height:min(39cqh,80cqw);bottom:35%}
.set .champ.cup{height:min(45cqh,91cqw)}
.set .ribbon h1{line-height:9.25cqh;white-space:nowrap;width:max-content;max-width:none}
.stageScores{inset-inline:6%}
.stageScores>div{min-width:0;gap:1.1cqw;padding:0 .7cqw}
.stageScores b{flex:none}
.stageScores small{font-size:min(4.5cqw,calc(15.2cqw / var(--count)))}
.stageTools .primary{flex:1.5}
.matchBody table,.content table{table-layout:fixed;width:100%}
td,th{overflow-wrap:anywhere}
th:first-child,td:first-child{width:22%}
.matchHeading h1,.copy h1{outline:0}
.closing button{font-size:4.2cqw}
#scene .quiet{padding:4cqw;text-align:center}
#scene .quiet h1{font-size:10cqw}
/* Carry the intro lighting behind the subject, never colour the faces or type. */
.venue:after{content:'';position:absolute;inset:0;mix-blend-mode:screen;background:radial-gradient(ellipse 67% 67% at 2% 26%,#ee00779e,transparent 80%),radial-gradient(ellipse 74% 61% at 39% 20%,#7221c778,transparent 76%),radial-gradient(ellipse 62% 68% at 98% 35%,#007cc489,transparent 77%)}
/* Restrict the colour wash to the outside of the scoring surface. */
.shell:not(.mini){background:radial-gradient(ellipse at 0 20%,#ab125829,transparent 39%),radial-gradient(ellipse at 100% 75%,#008cd62e,transparent 38%),linear-gradient(#030b1fe8,#010716f5),url(./assets/finish/arena.jpg) center/cover}
.postHead,.matchHeading{background:#091933}
.result .hero,.xpHero{background:linear-gradient(112deg,#07152c,#102f59 54%,#091b36)}
.podium{background:radial-gradient(ellipse at 50% 41%,#1e3a60,#091c39 68%,#051228)}
.podium:before{opacity:.53}
.result .content,.post,.after{background:#051229}
.postHead,.matchHeading{border-bottom:1px solid #254268}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

`
