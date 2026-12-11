// 새벽 기차 여행 테마의 그림(SVG·HTML 문자열). 좌표는 720×360 도면이고 FocusTrain.jsx가 장면 높이에 맞춰 확대한다.
// 색 이름(var(--hill) 등)은 계절마다 바뀌는 trainScenery()의 값이다.

export const TRAIN_STOPS = [
  { name: '출발역', icon: '🚉', en: 'Start' },
  { name: '호수역', icon: '🦆', en: 'Lake' },
  { name: '단풍역', icon: '🍁', en: 'Maple' },
  { name: '바다역', icon: '⛵', en: 'Sea' },
  { name: '설산역', icon: '❄️', en: 'Snow' },
  { name: '꽃마을역', icon: '🌸', en: 'Blossom' },
];
const NAMES = TRAIN_STOPS.map((s) => s.name);
const ICONS = TRAIN_STOPS.map((s) => s.icon);
const EN = TRAIN_STOPS.map((s) => s.en);

// 그림 속 id가 다른 화면의 id와 겹치지 않게 앞에 fst-를 붙인다.
const scoped = (art) => art.replace(/id="(\w+)"/g, 'id="fst-$1"').replace(/url\(#(\w+)\)/g, 'url(#fst-$1)');

let rngS=11;const rnd=()=>(rngS=(rngS*16807)%2147483647)/2147483647;
const T={};
T.far='<svg viewBox="0 0 720 140"><defs><linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--far)"/><stop offset="1" style="stop-color:var(--far);stop-opacity:.5"/></linearGradient></defs><path d="M0 140V60L70 28 130 62 200 18 280 70 350 40 430 76 500 24 580 66 650 36 720 60V140Z" fill="url(#gf)" opacity=".6"/><path d="M0 140V84L60 56 140 90 230 46 320 92 410 58 490 96 570 52 650 90 720 84V140Z" style="fill:var(--far)" opacity=".92"/><path d="M0 84L60 56 140 90 230 46 320 92 410 58 490 96 570 52 650 90 720 84" fill="none" style="stroke:var(--hillhi)" stroke-opacity=".3" stroke-width="1.6"/></svg>';
T.hill='<svg viewBox="0 0 720 100"><path d="M0 100V56Q90 10 180 50T360 46T540 52T720 56V100Z" style="fill:var(--hill)"/><path d="M0 56Q90 10 180 50T360 46T540 52T720 56" fill="none" style="stroke:var(--hillhi)" stroke-width="3" opacity=".75"/><path d="M0 74Q180 60 360 72T720 74M0 88Q200 78 380 86T720 88" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="2"/></svg>';
T.cloud='<svg viewBox="0 0 720 80"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dfe7f5"/></linearGradient></defs><g fill="#b8c4dc" opacity=".55"><ellipse cx="92" cy="44" rx="50" ry="10"/><ellipse cx="382" cy="28" rx="56" ry="9"/><ellipse cx="602" cy="52" rx="46" ry="9"/></g><g fill="url(#cg)"><ellipse cx="90" cy="40" rx="48" ry="12" opacity=".92"/><ellipse cx="122" cy="30" rx="28" ry="13"/><ellipse cx="70" cy="33" rx="22" ry="10"/><ellipse cx="380" cy="24" rx="54" ry="10" opacity=".92"/><ellipse cx="412" cy="17" rx="26" ry="10"/><ellipse cx="600" cy="48" rx="44" ry="11" opacity=".92"/><ellipse cx="624" cy="40" rx="24" ry="10"/></g></svg>';
(()=>{let s='';
 for(let x=8;x<720;x+=30+rnd()*24){const h=34+rnd()*28,wd=h*.55,r=rnd()>.5;
  if(r){const cy=70-h*.5,R=wd*.62;
   s+=`<ellipse cx="${x}" cy="74" rx="${R*.9}" ry="3" fill="#000" opacity=".16"/><rect x="${x-2}" y="${cy+4}" width="4" height="${h*.5+2}" fill="#4a2f17"/><circle cx="${x}" cy="${cy}" r="${R}" style="fill:var(--tree)"/><path d="M${x-R} ${cy}a${R} ${R} 0 0 0 ${2*R} 0z" fill="#000" opacity=".14"/><circle cx="${x-wd*.18}" cy="${cy-wd*.16}" r="${wd*.42}" style="fill:var(--tree2)"/><circle cx="${x-wd*.28}" cy="${cy-wd*.28}" r="${wd*.16}" fill="#fff" opacity=".13"/>`}
  else{s+=`<ellipse cx="${x}" cy="74" rx="${wd*.5}" ry="3" fill="#000" opacity=".16"/><rect x="${x-2}" y="62" width="4" height="12" fill="#4a2f17"/>`;
   for(let k=0;k<3;k++){const yb=68-k*h*.27,yt=yb-h*.5,wk=wd*(1-k*.2);
    s+=`<path d="M${x-wk/2} ${yb}L${x} ${yt}L${x+wk/2} ${yb}Z" style="fill:var(--tree)"/><path d="M${x} ${yt}L${x+wk/2} ${yb}L${x} ${yb}Z" fill="#000" opacity=".13"/><path d="M${x-wk*.22} ${yt+(yb-yt)*.42}L${x} ${yt}L${x+wk*.22} ${yt+(yb-yt)*.42}Z" fill="#fff" style="opacity:var(--snowOp)"/>`}}}
 T.tree=`<svg viewBox="0 0 720 76">${s}</svg>`;
 let sl='';for(let x=0;x<720;x+=36)sl+=`<rect x="${x}" y="2" width="18" height="9" rx="1" fill="#6b3f17"/><rect x="${x}" y="2" width="18" height="2" fill="#8b5a2b"/>`;
 T.sleep=`<svg viewBox="0 0 720 14">${sl}</svg>`;
 let fg='';
 const blade=(x,h,dx,c)=>`<path d="M${x} 40Q${x+dx*.3} ${40-h*.6} ${x+dx} ${40-h}Q${x+dx*.3+4} ${40-h*.55} ${x+6} 40Z" style="fill:${c}"/>`;
 for(let x=2;x<720;x+=11){const h=6+rnd()*7;fg+=blade(x,h,(rnd()-.5)*7,'var(--fg1)')}
 for(let x=6;x<720;x+=15){const h=9+rnd()*9;fg+=blade(x,h,(rnd()-.4)*8,'var(--fg2)');fg+=blade(x+3,h*.75,(rnd()-.2)*7,'var(--fg2)')}
 for(let x=30;x<720;x+=96)fg+=`<ellipse cx="${x}" cy="38" rx="6" ry="3" fill="#8b8f99" opacity=".75"/><ellipse cx="${x-1.5}" cy="36.8" rx="3" ry="1.2" fill="#fff" opacity=".25"/>`;
 for(let x=60;x<720;x+=240)fg+=`<rect x="${x}" y="14" width="5" height="26" fill="#5b3a1e"/><rect x="${x-70}" y="20" width="150" height="3" fill="#6b4a2a"/>`;
 T.fg=`<svg viewBox="0 0 720 40">${fg}</svg>`;
 {let p='';const x1=70,x2=430;
  const span=(a,b)=>{for(const o of [-13,0,13]){const y=o===0?12:15;p+=`<path d="M${a+o} ${y}Q${(a+b)/2+o} ${y+30} ${b+o} ${y}" stroke="#141a28" stroke-width="1.1" fill="none" opacity=".8"/>`}};
  span(x1,x2);span(x2,x1+720);span(x2-720,x1);
  for(const x of [x1,x2])p+=`<rect x="${x-2.5}" y="8" width="5" height="182" fill="#4a3524"/><rect x="${x-2.5}" y="8" width="1.6" height="182" fill="#7a5a3c" opacity=".7"/><rect x="${x-19}" y="12" width="38" height="4" rx="1" fill="#3d2b1c"/><circle cx="${x-13}" cy="11" r="1.8" fill="#9fb4c8"/><circle cx="${x}" cy="8" r="1.8" fill="#9fb4c8"/><circle cx="${x+13}" cy="11" r="1.8" fill="#9fb4c8"/>`;
  T.pole=`<svg viewBox="0 0 720 190">${p}</svg>`}
})();
const F=[];
F[0]=(()=>{let s='<rect x="0" y="114" width="720" height="8" style="fill:var(--gnd2)" opacity=".6"/>';
 for(let x=10;x<720;x+=26)s+=`<rect x="${x}" y="102" width="3" height="18" fill="#8b6b4a"/>`;
 s+='<rect x="0" y="106" width="720" height="2" fill="#8b6b4a"/><rect x="0" y="113" width="720" height="2" fill="#8b6b4a"/>';
 for(const x of [190,560]){s+=`<g transform="translate(${x} 0)"><path d="M-10 118L-5 56H5L10 118Z" fill="#eadfc8"/><path d="M-3 56H3L5 118H0Z" fill="#c9bb9f" opacity=".5"/><g class="bl" style="transform-origin:0 52px">`;
  for(const r of [0,90,180,270])s+=`<rect x="-3.5" y="14" width="7" height="38" rx="2" fill="#fdf6e3" stroke="#c9bb9f" stroke-width=".8" transform="rotate(${r} 0 52)"/>`;
  s+='</g><circle cx="0" cy="52" r="5" fill="#8b5e3c"/></g>'}
 s+='<rect x="340" y="84" width="46" height="34" fill="#b91c1c"/><path d="M334 86L363 66 392 86Z" fill="#7f1d1d"/><rect x="354" y="98" width="18" height="20" fill="#fde68a"/>';
 for(const x of [90,440,640])s+=`<ellipse cx="${x}" cy="112" rx="16" ry="9" fill="#e6c35c"/><ellipse cx="${x}" cy="107" rx="12" ry="5" fill="#f1d77c"/>`;
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();
F[1]=(()=>{let s='<defs><linearGradient id="lk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ad7f2"/><stop offset="1" stop-color="#2f86b8"/></linearGradient></defs><rect x="0" y="76" width="720" height="48" fill="url(#lk)"/><path d="M0 76Q60 56 120 74T240 72T360 74T480 70T600 74T720 76V80H0Z" style="fill:var(--hill)"/>';
 for(let x=10;x<720;x+=52)s+=`<path d="M${x} ${86+(x*7%24)}h${14+(x%20)}" stroke="#fff" stroke-width="1.6" opacity=".5"/>`;
 for(const x of [30,210,390,590,690]){for(let i=0;i<6;i++)s+=`<path d="M${x+i*4} 122q2 -22 ${i%2?-3:4} -36" stroke="#6b8e3a" stroke-width="2" fill="none"/>`;s+=`<rect x="${x+8}" y="86" width="4" height="12" rx="2" fill="#7c4a1d"/>`}
 for(const x of [150,320,480]){s+=`<ellipse cx="${x}" cy="98" rx="9" ry="5" fill="#fff"/><circle cx="${x+8}" cy="92" r="4" fill="#2f7d4f"/><path d="M${x+11} 92l5 1.5-5 1.5Z" fill="#f59e0b"/><path d="M${x-14} 101h28" stroke="#fff" stroke-width="1" opacity=".5"/>`}
 s+='<rect x="548" y="104" width="62" height="5" fill="#8b6b4a"/><path d="M620 112q16 -4 32 0l-5 6h-22Z" fill="#b45309"/><path d="M552 109v12M578 109v12M604 109v12" stroke="#6b4a2a" stroke-width="3"/>';
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();
F[2]=(()=>{let s='';const C=['#d9480f','#f08c00','#c92a2a','#fab005','#e8590c'];let k=0;
 for(const x of [50,150,265,380,490,600,690]){const r=24+((x*7)%12),y0=116-r*1.7;
  s+=`<rect x="${x-3}" y="${y0+r*.5}" width="6" height="${116-y0-r*.5}" fill="#5a3418"/>`;
  [[0,0],[-.7,.35],[.7,.35],[-.3,-.45],[.35,-.4]].forEach(([dx,dy],i)=>{s+=`<circle cx="${x+dx*r}" cy="${y0+dy*r}" r="${r*.62}" fill="${C[(k+i)%5]}"/>`});k++;
  s+=`<ellipse cx="${x}" cy="118" rx="${r*.8}" ry="4" fill="#c2410c" opacity=".55"/>`}
 for(let x=20;x<720;x+=38)s+=`<ellipse cx="${x}" cy="119" rx="5" ry="2" fill="${C[(x/38|0)%5]}"/>`;
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();
F[3]=(()=>{let s='<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd3f7"/><stop offset="1" stop-color="#0e6ba6"/></linearGradient></defs><rect x="0" y="62" width="720" height="62" fill="url(#sea)"/><rect x="0" y="62" width="720" height="2" fill="#fff" opacity=".6"/>';
 for(const [y,o] of [[78,0],[92,45],[106,20]])for(let x=o-90;x<720;x+=90)s+=`<path d="M${x} ${y}q22 -8 45 0t45 0" stroke="#fff" stroke-width="1.8" fill="none" opacity=".6"/>`;
 for(const x of [130,350]){s+=`<path d="M${x-16} 96h32l-6 8h-20Z" fill="#7c4a1d"/><path d="M${x} 94V62" stroke="#5a3418" stroke-width="2"/><path d="M${x} 64L${x+18} 92H${x}Z" fill="#fff"/><path d="M${x-2} 70L${x-14} 92H${x-2}Z" fill="#fde9c9"/>`}
 s+='<path d="M520 124L536 98H590L606 124Z" fill="#6b7280"/><path d="M544 98L552 36H574L582 98Z" fill="#fff"/><path d="M548 74L550 62H576L578 74Z M545 94L547 84H579L581 94Z" fill="#dc2626"/><rect x="548" y="28" width="30" height="9" rx="2" fill="#374151"/><rect x="554" y="18" width="18" height="11" fill="#fde047"/><path d="M552 18L563 8L574 18Z" fill="#dc2626"/>';
 s+='<g style="opacity:var(--beamA,1)"><path d="M563 24L300 4V44Z" fill="#fde68a" opacity=".5" class="pulse"/></g>';
 s+='<path d="M60 124L74 112 96 124Z M640 124L656 108 690 124Z" fill="#7b8794"/>';
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();
F[4]=(()=>{let s='<defs><linearGradient id="pk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3d1e6"/><stop offset="1" stop-color="#7f93b0"/></linearGradient></defs>';
 for(const [x,h,wd] of [[100,112,100],[330,128,120],[570,100,94]]){s+=`<path d="M${x-wd} 122L${x} ${122-h}L${x+wd} 122Z" fill="url(#pk)"/><path d="M${x} ${122-h}L${x+wd*.28} ${122-h*.66}L${x+wd*.12} ${122-h*.7}L${x} ${122-h*.58}L${x-wd*.14} ${122-h*.7}L${x-wd*.3} ${122-h*.64}Z" fill="#fff"/><path d="M${x} ${122-h}L${x+wd} 122L${x+wd*.35} 122Z" fill="#7f93b0" opacity=".35"/>`}
 for(let x=8;x<720;x+=22){const h=26+((x*13)%22);s+=`<path d="M${x-9} 120L${x} ${120-h}L${x+9} 120Z" fill="#2d5b52"/><path d="M${x-5} ${120-h*.5}L${x} ${120-h}L${x+5} ${120-h*.5}Z" fill="#fff"/>`}
 s+='<rect x="404" y="96" width="44" height="26" fill="#7c4a1d"/><path d="M398 98L426 76 454 98Z" fill="#fff"/><rect x="438" y="72" width="7" height="12" fill="#6b7280"/><rect x="414" y="104" width="12" height="12" fill="#fde68a"/><rect x="414" y="104" width="12" height="12" fill="#fff" opacity=".0"/>';
 s+='<ellipse cx="360" cy="124" rx="200" ry="8" fill="#fff"/><ellipse cx="90" cy="124" rx="110" ry="7" fill="#fff"/><ellipse cx="620" cy="124" rx="130" ry="8" fill="#fff"/>';
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();
F[5]=(()=>{const FL=['#f472b6','#fde047','#fff','#c084fc','#fb7185'];
 let s='<rect x="0" y="104" width="720" height="20" style="fill:var(--gnd2)"/>';
 for(const [c,y] of [['#f472b6',107],['#fde047',112],['#c084fc',117],['#fb7185',122]])for(let x=3;x<720;x+=9)s+=`<rect x="${x-.6}" y="${y}" width="1.2" height="5" fill="#3f8f3a"/><circle cx="${x}" cy="${y}" r="3" fill="${c}"/>`;
 const CP=['#f9a8d4','#f472b6','#fbcfe8','#fda4cf'];
 for(const x of [28,210,418,520,672]){const r=24+(x%9);
  s+=`<rect x="${x-3.5}" y="${108-r*1.1}" width="7" height="${r*1.1+8}" fill="#6b4226"/>`;
  [[0,-1.3],[-.8,-.6],[.8,-.6],[-.45,-1.75],[.5,-1.7],[0,-.3]].forEach(([dx,dy],i)=>{s+=`<circle cx="${x+dx*r}" cy="${106+dy*r}" r="${r*.62}" fill="${CP[i%4]}"/>`});
  for(let k=0;k<6;k++)s+=`<circle cx="${x+(k*7%13-6)*r/10}" cy="${106-r*(1+k*.18)}" r="2" fill="#fff" opacity=".7"/>`;}
 for(const [x,wall,roof] of [[106,'#fff3d6','#fb7185'],[336,'#ffe6f1','#60a5fa'],[590,'#fff0b8','#fdba74']]){
  s+=`<rect x="${x-30}" y="72" width="60" height="42" rx="3" fill="${wall}"/><path d="M${x-38} 76Q${x} 40 ${x+38} 76Z" fill="${roof}"/><rect x="${x+14}" y="48" width="8" height="14" fill="#8b5e3c"/><rect x="${x-8}" y="90" width="16" height="24" rx="8" fill="#9d4a6b"/><circle cx="${x+4}" cy="104" r="1.4" fill="#fde047"/>`;
  for(const wx of [x-26,x+14]){s+=`<rect x="${wx}" y="82" width="12" height="12" rx="2" fill="#bfe3fa" stroke="#fff" stroke-width="2"/><rect x="${wx-2}" y="95" width="16" height="5" rx="1" fill="#7c4a1d"/>`;for(let k=0;k<4;k++)s+=`<circle cx="${wx+1+k*4.3}" cy="94" r="2.4" fill="${FL[(k+wx)%5<0?0:(k+Math.abs(wx))%5]}"/>`}
  for(let k=-34;k<=34;k+=9)s+=`<rect x="${x+k}" y="104" width="5" height="12" rx="1" fill="#fff"/>`}
 s+='<path d="M106 54Q220 86 336 54T590 54" stroke="#fff" stroke-width="1.4" fill="none"/>';
 ['#f472b6','#fde047','#60a5fa','#34d399','#fb923c','#c084fc'].forEach((c,i)=>{const x=126+i*50;s+=`<path d="M${x} ${64+Math.sin(i*1.3)*3}l9 0-4.5 11Z" fill="${c}"/>`});
 s+='<path d="M232 118V84a22 22 0 0 1 44 0V118" stroke="#fff" stroke-width="5" fill="none"/>';
 for(let k=0;k<9;k++)s+=`<circle cx="${234+k*4.8}" cy="${96-Math.sin(k/8*Math.PI)*28-0}" r="3.4" fill="${FL[k%5]}"/>`;
 for(let x=14;x<720;x+=64)s+=`<ellipse cx="${x}" cy="119" rx="9" ry="3" fill="#f9a8d4" opacity=".6"/>`;
 return `<svg viewBox="0 0 720 130">${s}</svg>`})();

T.balloon='<svg viewBox="0 0 720 100"><g class="bob"><ellipse cx="150" cy="38" rx="20" ry="24" fill="#f97316"/><path d="M150 14Q140 38 150 62Q160 38 150 14Z" fill="#fde047"/><path d="M133 30Q150 25 167 30M132 44Q150 39 168 44" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/><rect x="144" y="66" width="12" height="9" rx="2" fill="#7c4a1d"/><path d="M135 56L144 66M165 56L156 66" stroke="#7c4a1d"/></g><g class="bob" style="animation-delay:-2s"><ellipse cx="520" cy="28" rx="16" ry="19" fill="#ec4899"/><path d="M520 9Q511 28 520 47Q529 28 520 9Z" fill="#fbcfe8"/><path d="M506 22Q520 18 534 22M505 34Q520 30 535 34" stroke="#fff" stroke-width="1.6" fill="none" opacity=".7"/><rect x="515" y="50" width="10" height="8" rx="2" fill="#7c4a1d"/><path d="M508 44L515 50M532 44L525 50" stroke="#7c4a1d"/></g></svg>';
let fgf='';for(let x=6;x<720;x+=17){const h2=12+rnd()*14;fgf+=`<rect x="${x+2.4}" y="${40-h2}" width="1.4" height="${h2}" fill="#3f8f3a"/><circle cx="${x+3}" cy="${40-h2}" r="${2.4+rnd()*1.4}" fill="${['#f472b6','#fde047','#fff','#c084fc','#fb7185'][(x/17|0)%5]}"/>`}
T.fgf=`<svg viewBox="0 0 720 40">${fgf}</svg>`;

const SP=[
 {roof:'#475569',roof2:'#334155',wall:'#b3bfd1',wall2:'#8593a9',acc:'#fbbf24',deco:'🧳'},
 {roof:'#0f766e',roof2:'#115e59',wall:'#d6ece8',wall2:'#9cc7c0',acc:'#5eead4',deco:'🪷'},
 {roof:'#9a3412',roof2:'#7c2d12',wall:'#f5ddb8',wall2:'#d9b07a',acc:'#fb923c',deco:'🍂'},
 {roof:'#1d4ed8',roof2:'#1e3a8a',wall:'#f6f9fd',wall2:'#c3d0e4',acc:'#38bdf8',deco:'⚓'},
 {roof:'#b91c1c',roof2:'#7f1d1d',wall:'#ead7ba',wall2:'#bf9d70',acc:'#e0f2fe',deco:'⛄'}];
function stationHtml(kind,i){
  if(kind==='term')return terminalHtml(i);
  const p=SP[i]||SP[0],name=NAMES[i],start=kind==='start',FC=['#f472b6','#fde047','#fb7185','#fff','#c084fc'];
  const lamp=x=>`<div style="position:absolute;left:${x+2}px;top:140px;width:1.5px;height:8px;background:#64748b"></div><div style="position:absolute;left:${x-4}px;top:147px;width:10px;height:13px;border-radius:3px 3px 6px 6px;background:linear-gradient(#fff3b0,#fbbf24);border:1.5px solid #57534e"></div><span class="lampglow" style="position:absolute;left:${x+1}px;top:154px;width:44px;height:44px;margin:-22px 0 0 -22px;background:radial-gradient(circle,rgba(255,236,150,.95) 0 14%,rgba(253,224,71,.3) 30%,transparent 68%)"></span>`;
  let seam='';for(let x=0;x<1000;x+=34)seam+=`<path d="M${x} 0L${x-8} 19" stroke="#7e8aa0" stroke-opacity=".35"/>`;
  let h=`<div style="position:absolute;left:0;top:278px;width:1000px;height:26px;background:linear-gradient(#eef1f6,#aeb8c9 55%,#8591a6);border-top:3px solid #facc15"></div>`;
  h+=`<svg style="position:absolute;left:0;top:281px" width="1000" height="19" viewBox="0 0 1000 19">${seam}</svg>`;
  h+=`<div style="position:absolute;left:0;top:278px;width:1000px;height:3px;background:repeating-linear-gradient(90deg,#facc15 0 7px,#d9a900 7px 9px)"></div><div style="position:absolute;left:0;top:300px;width:1000px;height:4px;background:#4b5568"></div>`;
  for(const x of [70,330,590])h+=`<div style="position:absolute;left:${x}px;top:146px;width:9px;height:134px;background:linear-gradient(90deg,#94a3b8,#475569 60%,#334155)"></div><div style="position:absolute;left:${x-3}px;top:272px;width:15px;height:8px;border-radius:2px;background:#475569"></div>`;
  h+=`<div style="position:absolute;left:24px;top:138px;width:660px;height:12px;border-radius:4px;background:linear-gradient(#475569,#273244)"></div>`;
  h+=`<div style="position:absolute;left:14px;top:128px;width:680px;height:12px;border-radius:6px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.14) 0 2px,transparent 2px 16px),linear-gradient(${p.roof},${p.roof2});border-bottom:3px solid ${p.acc};box-shadow:0 3px 0 rgba(0,0,0,.25)"></div><div style="position:absolute;left:20px;top:129px;width:668px;height:2px;border-radius:1px;background:rgba(255,255,255,.4)"></div>`;
  if(i===4)h+=`<div style="position:absolute;left:12px;top:121px;width:684px;height:10px;border-radius:7px 7px 3px 3px;background:#fff"></div>`;
  h+=lamp(150)+lamp(450);
  h+=`<div class="fst-sign" style="position:absolute;left:262px;top:116px;width:4px;height:14px;background:#64748b"></div><div class="fst-sign" style="position:absolute;left:436px;top:116px;width:4px;height:14px;background:#64748b"></div>`;
  h+=`<div class="fst-sign" style="position:absolute;left:236px;top:76px;width:230px;height:44px;border-radius:8px;background:linear-gradient(#17223a,#0b1222);border:2px solid ${p.acc};text-align:center;box-shadow:0 4px 10px rgba(0,0,0,.35),inset 0 0 0 2px rgba(255,255,255,.08)"><b style="display:block;margin-top:3px;line-height:1.25;font-size:15px;color:#fde68a">${ICONS[i]} ${name}</b><small style="display:block;line-height:1.2;font-size:9px;color:#94a3b8;letter-spacing:2px">${start?'DEPARTURE':EN[i].toUpperCase()+' STATION'}</small></div>`;
  h+=`<div style="position:absolute;left:6px;top:250px;width:56px;height:4px;border-radius:2px;background:#7a4d22"></div><div style="position:absolute;left:6px;top:262px;width:56px;height:5px;border-radius:2px;background:linear-gradient(#a06a35,#7a4d22)"></div><div style="position:absolute;left:10px;top:267px;width:4px;height:11px;background:#475569"></div><div style="position:absolute;left:54px;top:267px;width:4px;height:11px;background:#475569"></div><div style="position:absolute;left:8px;top:254px;width:3px;height:9px;background:#7a4d22"></div><div style="position:absolute;left:53px;top:254px;width:3px;height:9px;background:#7a4d22"></div><span style="position:absolute;left:20px;top:234px;font-size:24px">${p.deco}</span>`;
  let b=`<defs><linearGradient id="bw${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.wall}"/><stop offset="1" stop-color="${p.wall2}"/></linearGradient><linearGradient id="br${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.roof}"/><stop offset="1" stop-color="${p.roof2}"/></linearGradient><linearGradient id="bg${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset="1" stop-color="#f5a524"/></linearGradient><radialGradient id="lg${i}"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/><stop offset=".3" stop-color="#fde68a" stop-opacity=".45"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient></defs>`;
  b+=`<rect x="694" y="174" width="108" height="106" fill="url(#bw${i})"/>`;
  for(let y=186;y<278;y+=9)b+=`<path d="M694 ${y}H802" stroke="#000" stroke-opacity=".06"/>`;
  b+=`<path d="M680 180L696 148H800L816 180Z" fill="url(#br${i})"/><path d="M696 148H800" stroke="#fff" stroke-opacity=".4" stroke-width="2"/>`;
  for(const y of [156,164,172])b+=`<path d="M${696-(y-148)/2} ${y}H${800+(y-148)/2}" stroke="#000" stroke-opacity=".13"/>`;
  b+=`<rect x="680" y="178" width="136" height="5" rx="2" fill="${p.roof2}"/><rect x="680" y="183" width="136" height="4" fill="#000" opacity=".15"/>`;
  if(i===4)b+=`<path d="M686 173L697 148H799L810 173Q780 162 748 168T686 173Z" fill="#fff"/>`;
  for(const wx of [702,772]){b+=`<rect x="${wx}" y="194" width="26" height="32" rx="3" fill="#fff"/><rect x="${wx+3}" y="197" width="20" height="26" rx="2" fill="#bfe3fa"/><rect x="${wx+3}" y="197" width="20" height="26" rx="2" fill="url(#bg${i})" class="lampglow"/><path d="M${wx+13} 197V223M${wx+3} 210H${wx+23}" stroke="#fff" stroke-width="1.6"/><rect x="${wx-2}" y="226" width="30" height="5" rx="1.5" fill="#7c4a1d"/>`;
    for(let k=0;k<5;k++)b+=`<circle cx="${wx+2+k*5.5}" cy="225" r="2.4" fill="${FC[(k+wx)%5]}"/>`}
  b+=`<path d="M735 280V240a15 15 0 0 1 30 0V280" stroke="#fff" stroke-width="3" fill="none"/><path d="M738 280V240a12 12 0 0 1 24 0V280Z" fill="#5b3a29"/><path d="M741 254V244a9 9 0 0 1 18 0V254Z" fill="#bfe3fa"/><path d="M741 254V244a9 9 0 0 1 18 0V254Z" fill="url(#bg${i})" class="lampglow"/><path d="M750 235V254" stroke="#fff" stroke-width="1.4"/><rect x="742" y="260" width="16" height="16" rx="2" fill="#000" opacity=".16"/><circle cx="756" cy="268" r="1.4" fill="#fde047"/>`;
  b+=`<circle cx="750" cy="209" r="10" fill="#fff" stroke="${p.roof2}" stroke-width="3"/>`;
  for(let k=0;k<12;k++){const a=k*Math.PI/6;b+=`<line x1="${750+7.2*Math.sin(a)}" y1="${209-7.2*Math.cos(a)}" x2="${750+8.4*Math.sin(a)}" y2="${209-8.4*Math.cos(a)}" stroke="#64748b" stroke-width=".8"/>`}
  b+=`<path d="M750 209L745 206M750 209V202" stroke="#334155" stroke-width="1.6" stroke-linecap="round"/>`;
  for(const x of [730,770])b+=`<circle class="lampglow" cx="${x}" cy="247" r="15" fill="url(#lg${i})"/><rect x="${x-2.5}" y="242" width="5" height="10" rx="2" fill="#fbbf24"/>`;
  h+=`<svg style="position:absolute;left:0;top:0" width="1000" height="360" viewBox="0 0 1000 360">${b}</svg>`;
  return h}

function terminalHtml(i){
  const pk='#f9a8c4',pk2='#f472b6',cream='#fff4e0',ivy='#4f9d4f',FC=['#f472b6','#fde047','#fb7185','#fff','#c084fc'],CP=['#f9a8d4','#f472b6','#fbcfe8','#fda4cf','#fff0f6'];
  let d='';
  // 벚나무 (왼쪽)
  d+=`<path d="M112 282L116 190Q118 176 112 162M122 282L120 196Q120 180 126 164" stroke="#6b4226" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M117 214l-26 -28M120 196l24 -24" stroke="#6b4226" stroke-width="6" stroke-linecap="round"/>`;
  [[118,108,40],[76,130,30],[160,130,30],[94,88,27],[142,90,27],[118,142,27],[66,106,22],[170,108,22],[118,76,22]].forEach(([x,y,r],k)=>{d+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${CP[k%5]}"/>`});
  for(let k=0;k<34;k++)d+=`<circle cx="${62+k*3.4+(k%3)*4}" cy="${70+((k*37)%88)}" r="${1.6+(k%3)*.9}" fill="${CP[(k+2)%5]}" opacity=".95"/>`;
  // 깃발 줄(벚나무 → 종탑)
  {let p='M150 58';for(let t=0;t<=1.001;t+=.05)p+=`L${(150+t*596).toFixed(1)} ${(58-18*t+14*Math.sin(Math.PI*t)).toFixed(1)}`;
   d+=`<path d="${p}" stroke="#fff" stroke-width="1.4" fill="none" opacity=".9"/>`;
   for(let t=.04,k=0;t<.98;t+=.04,k++){const x=150+t*596,y=58-18*t+14*Math.sin(Math.PI*t);d+=`<path d="M${(x-5).toFixed(1)} ${y.toFixed(1)}h10l-5 11z" fill="${FC[k%5]}"/>`}}
  // 플랫폼 돌바닥 + 꽃잎
  for(let x=0;x<1000;x+=26){d+=`<path d="M${x} 282V304" stroke="#c9b49c" stroke-width="1" opacity=".7"/>`}
  d+=`<path d="M0 293H1000" stroke="#c9b49c" stroke-width="1" opacity=".7"/>`;
  for(let x=14;x<1000;x+=38)d+=`<ellipse cx="${x}" cy="${279+(x*7%3)}" rx="3" ry="1.5" fill="${pk2}" opacity=".75"/>`;
  // 왼쪽 화단
  d+=`<rect x="84" y="266" width="126" height="14" rx="3" fill="#8b5a2b"/><rect x="84" y="266" width="126" height="4" rx="2" fill="#a06a35"/>`;
  for(let x=90,k=0;x<206;x+=9,k++)d+=`<path d="M${x} 266V254" stroke="#3f8f3a" stroke-width="1.6"/><ellipse cx="${x}" cy="251" rx="3.4" ry="4.4" fill="${FC[k%5]}"/>`;
  // 지붕 + 들보
  d+=`<rect x="24" y="142" width="660" height="9" rx="3" fill="${cream}"/><path d="M10 134V126Q10 118 20 118H688Q698 118 698 126V134Z" fill="${pk}"/><rect x="10" y="118" width="688" height="3" rx="1.5" fill="#fff" opacity=".6"/>`;
  for(let x=24;x<=694;x+=22)d+=`<circle cx="${x}" cy="134" r="10.5" fill="${pk}"/><circle cx="${x}" cy="134" r="6" fill="#fbcfe8"/>`;
  for(let x=35;x<=690;x+=22)d+=`<circle cx="${x}" cy="126" r="5.5" fill="#fbcfe8" opacity=".8"/>`;
  for(let x=34;x<=680;x+=44)d+=`<circle cx="${x}" cy="116" r="4" fill="${pk2}"/><circle cx="${x+9}" cy="117" r="3" fill="#fde047"/><path d="M${x-8} 118q4 -5 8 0z" fill="${ivy}"/>`;
  d+=`<circle cx="12" cy="116" r="5" fill="#fbbf24"/><circle cx="696" cy="116" r="5" fill="#fbbf24"/>`;
  // 기둥 + 담쟁이·꽃
  for(const x of [70,330,590]){d+=`<rect x="${x}" y="151" width="9" height="129" fill="${cream}"/><rect x="${x+6}" y="151" width="3" height="129" fill="#e8d3b4"/>`;
    for(let y=156,k=0;y<272;y+=10,k++){const ox=4.5+Math.sin(y/9)*6;d+=`<circle cx="${x+ox}" cy="${y}" r="4.6" fill="${ivy}"/>`;if(k%3===0)d+=`<circle cx="${x+ox+3}" cy="${y-2}" r="3.3" fill="${FC[k%5]}"/>`}}
  // 꽃 줄 · 걸이 화분 · 종이등
  for(let sg=0;sg<4;sg++){const x0=30+sg*166;let p='M'+x0+' 153';
    for(let t=0;t<=1.001;t+=.0625)p+=`L${(x0+t*166).toFixed(1)} ${(153+13*Math.sin(Math.PI*t)).toFixed(1)}`;
    d+=`<path d="${p}" stroke="${ivy}" stroke-width="2" fill="none"/>`;
    for(let t=.06,k=0;t<1;t+=.0625,k++)d+=`<circle cx="${(x0+t*166).toFixed(1)}" cy="${(153+13*Math.sin(Math.PI*t)).toFixed(1)}" r="3.6" fill="${FC[(k+sg)%5]}"/>`}
  for(const x of [150,300,450,600]){d+=`<path d="M${x-7} 153L${x} 167L${x+7} 153" stroke="#8b6b4a" fill="none"/><path d="M${x-10} 167h20l-3 10h-14z" fill="#9a6a3a"/>`;
    [-7,-2,4,9,0].forEach((dx,k)=>{d+=`<circle cx="${x+dx}" cy="${k===4?161:165}" r="4.2" fill="${FC[k%5]}"/>`})}
  for(const x of [110,230,380,520]){d+=`<circle class="lampglow" cx="${x}" cy="170" r="17" fill="#fda4af" opacity=".3"/><line x1="${x}" y1="151" x2="${x}" y2="161" stroke="#8b6b4a"/><ellipse cx="${x}" cy="170" rx="6" ry="8" fill="#fb7185"/><rect x="${x-3}" y="160" width="6" height="3" fill="#7c4a1d"/>`}
  // 종탑 (오른쪽)
  d+=`<rect x="706" y="130" width="80" height="150" fill="#fff1dc"/>`;
  for(let y=150;y<280;y+=18)d+=`<rect x="706" y="${y}" width="80" height="1.6" fill="#f0d6b8"/>`;
  d+=`<rect x="716" y="94" width="60" height="38" fill="#fff6e6"/><rect x="710" y="130" width="72" height="8" rx="2" fill="${pk}"/>`;
  for(const ax of [721,740,759])d+=`<path d="M${ax} 130v-16a6.5 6.5 0 0 1 13 0v16z" fill="#7c3a58"/>`;
  d+=`<path d="M706 98L746 36L786 98Z" fill="${pk}"/><path d="M746 36L786 98" stroke="#e879a8" stroke-width="2" fill="none"/><path d="M706 98L746 36" stroke="#fff" stroke-opacity=".6" stroke-width="2" fill="none"/>`;
  for(let x=712;x<=782;x+=11.6)d+=`<circle cx="${x}" cy="98" r="6" fill="${pk}"/>`;
  d+=`<circle cx="746" cy="35" r="4.5" fill="#fbbf24"/><line x1="746" y1="31" x2="746" y2="12" stroke="#cbd5e1" stroke-width="2"/><path d="M746 12l24 6-24 6z" fill="${pk2}"></path>`;
  d+=`<circle cx="746" cy="164" r="18" fill="#fff" stroke="#9d4a6b" stroke-width="3.5"/>`;
  for(let k=0;k<12;k++){const a=k*Math.PI/6;d+=`<line x1="${746+14*Math.sin(a)}" y1="${164-14*Math.cos(a)}" x2="${746+16*Math.sin(a)}" y2="${164-16*Math.cos(a)}" stroke="#9d4a6b" stroke-width="1.4"/>`}
  d+=`<path d="M746 164L738 158M746 164V152" stroke="#9d4a6b" stroke-width="2.2" stroke-linecap="round"/>`;
  d+=`<rect x="697" y="226" width="98" height="8" rx="2" fill="${pk}"/>`;
  for(let x=702;x<792;x+=11)d+=`<circle cx="${x}" cy="223" r="4.2" fill="${FC[(x/11|0)%5]}"/><path d="M${x} 227v5" stroke="${ivy}" stroke-width="1.6"/>`;
  for(const wx of [714,764]){d+=`<path d="M${wx} 222v-22a7.5 7.5 0 0 1 15 0v22z" fill="#bfe3fa" stroke="#fff" stroke-width="2"/><rect x="${wx-6}" y="190" width="5" height="32" fill="${pk2}" opacity=".85"/><rect x="${wx+16}" y="190" width="5" height="32" fill="${pk2}" opacity=".85"/>`}
  d+=`<path d="M729 280V252a17 17 0 0 1 34 0V280Z" fill="#9d4a6b"/><path d="M746 235V280" stroke="#7c3a58" stroke-width="1.5"/><circle cx="742" cy="262" r="1.6" fill="#fde047"/><circle cx="750" cy="262" r="1.6" fill="#fde047"/>`;
  {const pts=[];for(let y=280;y>=248;y-=8)pts.push([722,y]);for(let a=Math.PI;a>=0;a-=Math.PI/7)pts.push([746+24*Math.cos(a),248-24*Math.sin(a)]);for(let y=248;y<=280;y+=8)pts.push([770,y]);
   d+=`<path d="M722 280V248A24 24 0 0 1 770 248V280" stroke="${ivy}" stroke-width="7" fill="none"/>`;
   pts.forEach(([x,y],k)=>{d+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${['#fb7185','#f472b6','#fff','#fb7185'][k%4]}"/>`})}
  for(const x of [713,779]){d+=`<circle class="lampglow" cx="${x}" cy="258" r="13" fill="#fde68a" opacity=".5"/><rect x="${x-3}" y="252" width="6" height="12" rx="2" fill="#fbbf24"/>`}
  const sign=`<div class="fst-sign" style="position:absolute;left:238px;top:74px;width:248px;height:44px;border-radius:13px;background:linear-gradient(#fffaf0,#ffe9dc);border:3px solid #f472b6;box-shadow:0 4px 12px rgba(0,0,0,.3),inset 0 0 0 2px #fff;text-align:center"><b style="display:block;margin-top:2px;font-size:17px;line-height:1.25;color:#9d174d">🌸 종착 · ${NAMES[i]}</b><small style="display:block;font-size:9px;line-height:1.2;color:#be185d;letter-spacing:2.5px">FINAL STOP · BLOSSOM</small></div><span class="fst-sign" style="position:absolute;left:192px;top:64px;font-size:16px;animation:fst-bob 2s ease-in-out infinite">✨</span><span class="fst-sign" style="position:absolute;left:510px;top:78px;font-size:15px;animation:fst-bob 2.4s ease-in-out infinite">🌷</span>`;
  const ground=`<div style="position:absolute;left:0;top:278px;width:1000px;height:26px;background:linear-gradient(#f6ecdf,#d9c7b0);border-top:3px solid #fbcfe8"></div><div style="position:absolute;left:0;top:274px;width:1000px;height:6px;background:#f472b6"></div>`;
  return ground+`<svg style="position:absolute;left:0;top:0" width="1000" height="360" viewBox="0 0 1000 360">${d}</svg>`+sign}

const BIO=[
 {far:'#5a67b8',hill:'#4b8a3e',hillhi:'#6bb04f',tree:'#1f6b3a',tree2:'#2f8f4e',gnd:'#3a6b1f',gnd2:'#4f8a2c',sk1:'#070b1a',sk2:'#1b1f4d',sk3:'#3a3a8c',fg1:'#1f4d1c',fg2:'#2f7a2a'},
 {far:'#4f7fb5',hill:'#3c8f6e',hillhi:'#62b58f',tree:'#1a6b55',tree2:'#2c8a6e',gnd:'#2d6b4a',gnd2:'#3f8a5f',sk1:'#1a1c52',sk2:'#6b3a8f',sk3:'#e0679a',fg1:'#1d5a45',fg2:'#2f8a64'},
 {far:'#a35a3a',hill:'#b8651d',hillhi:'#dd8a2e',tree:'#c2410c',tree2:'#f59f00',gnd:'#7a4a17',gnd2:'#9a6a25',sk1:'#34408f',sk2:'#f0788a',sk3:'#ffc07a',fg1:'#8a4a12',fg2:'#c9731c'},
 {far:'#3a82a8',hill:'#3a9a8f',hillhi:'#5cc2b0',tree:'#1d7468',tree2:'#2c9a88',gnd:'#c9b27a',gnd2:'#e0cb92',sk1:'#4a86d8',sk2:'#8fc2ee',sk3:'#ffe3b0',fg1:'#7d8f3f',fg2:'#a9bd5a'},
 {far:'#8fa6c2',hill:'#dfe8f2',hillhi:'#ffffff',tree:'#2f5d57',tree2:'#4a8279',gnd:'#e8eef5',gnd2:'#ffffff',sk1:'#2f9bee',sk2:'#7ec8f8',sk3:'#dff3ff',fg1:'#aebfd4',fg2:'#eef4fb'},
 {far:'#b17fc4',hill:'#7fbf5a',hillhi:'#a4dc78',tree:'#2f8a4a',tree2:'#f06292',gnd:'#5f9a2f',gnd2:'#7fbf3f',sk1:'#4a90e0',sk2:'#f7b86a',sk3:'#ffe29a',fg1:'#3f7f26',fg2:'#5fae3a'}
];
const TOD={star:[1,.75,.25,0,0,0],sunY:[340,168,102,70,48,60],dim:[.5,.3,.1,.02,0,0],warm:[1,.95,.7,.3,.12,.25],cloud:[.12,.3,.5,.7,.8,.75],beam:[1,.85,.5,0,0,0],lamp:[1,.9,.6,.2,.05,.4],snow:[0,0,0,0,1,0]};

/** 계절(0~5)의 장면 색·밝기. 장면 요소의 CSS 변수로 넣는다. */
export function trainScenery(biome) {
  const vars = {};
  for (const [key, value] of Object.entries(BIO[biome])) vars[`--${key}`] = value;
  return {
    ...vars,
    '--starA': TOD.star[biome], '--sunY': `${TOD.sunY[biome]}px`, '--dimA': TOD.dim[biome], '--warm': TOD.warm[biome],
    '--cloudA': TOD.cloud[biome], '--beamA': TOD.beam[biome], '--lampA': TOD.lamp[biome], '--snowOp': TOD.snow[biome],
  };
}

// 두 번 이어 붙인 그림을 한 칸(period)씩 흘려보낸다.
const twice = (art) => ({ __html: scoped(art + art) });
export const TRAIN_TILES = Object.fromEntries(Object.entries(T).map(([key, art]) => [key, twice(art)]));
export const TRAIN_FEATURES = F.map(twice);

let stars = '';
for (let i = 0; i < 44; i += 1) stars += `<circle cx="${rnd() * 720 | 0}" cy="${rnd() * 190 | 0}" r="${(0.5 + rnd() * 1.2).toFixed(1)}" fill="#fff" opacity="${(0.35 + rnd() * 0.65).toFixed(2)}"/>`;
export const TRAIN_STARS = { __html: stars };

/** 역(0 = 출발역, 5 = 종착역) */
export const TRAIN_STATIONS = NAMES.map((_, i) => ({ __html: scoped(i === 5 ? terminalHtml(i) : stationHtml(i === 0 ? 'start' : 'stop', i)) }));

const TL = 1440;
let back = '';
let front = '';
{const slope=(m)=>`<g ${m?`transform="translate(${TL} 0) scale(-1 1)"`:''}><path d="M0 306C40 296 62 250 92 190C122 130 146 96 220 84V306Z" fill="var(--hill)"/><path d="M0 306C40 296 62 250 92 190C122 130 146 96 220 84V100C156 112 134 146 108 202C84 256 62 292 40 306Z" fill="var(--hillhi)" opacity=".55"/><path d="M96 200q16 -8 30 2M130 142q16 -10 34 -2M70 262q18 -6 32 4" stroke="var(--tree)" stroke-width="9" stroke-linecap="round" fill="none"/></g>`;
 let b=`<svg width="${TL}" height="360" viewBox="0 0 ${TL} 360"><defs>
  <linearGradient id="tw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07080f"/><stop offset=".45" stop-color="#1b1d2e"/><stop offset=".85" stop-color="#262538"/><stop offset="1" stop-color="#14131f"/></linearGradient>
  <radialGradient id="tl"><stop offset="0" stop-color="#ffd27a" stop-opacity=".75"/><stop offset=".35" stop-color="#f59e0b" stop-opacity=".25"/><stop offset="1" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
  <pattern id="br" width="56" height="28" patternUnits="userSpaceOnUse"><path d="M0 .5H56M0 14.5H56M14 0V14M42 14V28" stroke="#fff" stroke-opacity=".055" fill="none"/></pattern></defs>
  ${slope(0)}${slope(1)}
  <rect x="200" y="0" width="1040" height="360" fill="url(#tw)"/><rect x="200" y="0" width="1040" height="306" fill="url(#br)"/>
  <rect x="200" y="46" width="1040" height="7" fill="#000" opacity=".4"/><rect x="200" y="286" width="1040" height="20" fill="#0b0b14"/>`;
 for(let x=330;x<1160;x+=210)b+=`<circle cx="${x}" cy="118" r="74" fill="url(#tl)"/><rect x="${x-7}" y="108" width="14" height="20" rx="5" fill="#ffe2a0"/><rect x="${x-10}" y="103" width="20" height="6" rx="2" fill="#3a3340"/>`;
 back=b+'</svg>';
 const pillar=x=>{let p=`<g transform="translate(${x} 0)"><rect x="0" y="0" width="40" height="360" fill="#6d665c"/><rect x="0" y="0" width="5" height="360" fill="#fff" opacity=".18"/><rect x="33" y="0" width="7" height="360" fill="#000" opacity=".32"/>`;
   for(let y=0;y<360;y+=24)p+=`<path d="M0 ${y}H40M${(y/24)%2?14:26} ${y}V${y+24}" stroke="#2f2b26" stroke-opacity=".55" stroke-width="1.4" fill="none"/>`;
   return p+`<rect x="-5" y="58" width="50" height="16" rx="3" fill="#8a8176"/></g>`};
 front=`<svg width="${TL}" height="360" viewBox="0 0 ${TL} 360"><rect x="200" y="330" width="1040" height="30" fill="#0a0a12"/><rect x="200" y="330" width="1040" height="2" fill="#3b3850"/>${pillar(180)}${pillar(1220)}</svg>`}
export const TUNNEL_BACK = { __html: scoped(back) };
export const TUNNEL_FRONT = { __html: scoped(front) };

export const LOCOMOTIVE = { __html: scoped(`<svg class="fst-eng" viewBox="0 0 124 120">
      <defs>
        <linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4695f"/><stop offset=".2" stop-color="#dc3b3b"/><stop offset=".6" stop-color="#a62222"/><stop offset="1" stop-color="#620e0e"/></linearGradient>
        <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b52a2a"/><stop offset="1" stop-color="#5a0f0f"/></linearGradient>
        <linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset=".5" stop-color="#f6c453"/><stop offset="1" stop-color="#b8860b"/></linearGradient>
        <linearGradient id="gk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d3649"/><stop offset="1" stop-color="#0f1420"/></linearGradient>
        <linearGradient id="gw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset="1" stop-color="#f5a524"/></linearGradient>
      </defs>
      <rect x="0" y="98" width="124" height="8" fill="url(#gk)"/><rect x="0" y="98" width="124" height="1.8" fill="url(#gg)" opacity=".9"/>
      <path d="M98 104H124V108L117 120H100Z" fill="url(#gk)"/><path d="M106 106L105 119M112 106L112 119M118 107L116 118" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round"/>
      <rect x="0" y="12" width="50" height="88" rx="5" fill="url(#gc)"/><rect x="0" y="12" width="50" height="3" rx="1.5" fill="#fff" opacity=".18"/><rect x="44" y="14" width="6" height="84" fill="#000" opacity=".2"/>
      <rect x="-6" y="3" width="62" height="12" rx="5" fill="url(#gk)"/><rect x="-4" y="4" width="58" height="2.5" rx="1.2" fill="#fff" opacity=".2"/>
      <rect x="20" y="-5" width="14" height="9" rx="3" fill="url(#gg)"/><rect x="23" y="-2" width="8" height="4" rx="1.5" fill="#fff7c2" class="lampglow"/>
      <rect x="8" y="24" width="34" height="35" rx="7" fill="#1a0707"/><rect x="11" y="27" width="28" height="29" rx="5" fill="url(#gw)"/>
      <path d="M14 56Q15 47 25 47Q35 47 36 56Z" fill="#3a2418"/><circle cx="25" cy="42" r="5.4" fill="#3a2418"/><path d="M18 38.5Q25 30 32 38.5Z" fill="#1e293b"/><rect x="18" y="37.5" width="14" height="2.2" fill="#fbbf24"/>
      <path d="M13 28L25 28L16 55L13 55Z" fill="#fff" opacity=".3"/><rect x="8" y="57" width="34" height="3.4" rx="1.7" fill="url(#gg)"/>
      <rect x="10" y="66" width="30" height="14" rx="3" fill="url(#gg)" stroke="#7a5a08" stroke-width=".8"/><text x="25" y="76.5" font-size="9" font-weight="800" text-anchor="middle" fill="#3b2a0f">No.01</text>
      <circle cx="12.5" cy="68.5" r="1" fill="#7a5a08"/><circle cx="37.5" cy="68.5" r="1" fill="#7a5a08"/><circle cx="12.5" cy="77.5" r="1" fill="#7a5a08"/><circle cx="37.5" cy="77.5" r="1" fill="#7a5a08"/>
      <rect x="46" y="42" width="76" height="58" rx="13" fill="url(#gb)"/>
      <rect x="53" y="45.5" width="62" height="6" rx="3" fill="#fff" opacity=".32"/><rect x="53" y="54" width="62" height="2.4" rx="1.2" fill="#fff" opacity=".13"/>
      <path d="M46 86H122V87Q122 100 109 100H59Q46 100 46 87Z" fill="#000" opacity=".2"/>
      <rect x="66" y="42" width="6" height="58" fill="url(#gg)"/><rect x="68.4" y="42" width="1.2" height="58" fill="#fff" opacity=".4"/>
      <rect x="90" y="42" width="6" height="58" fill="url(#gg)"/><rect x="92.4" y="42" width="1.2" height="58" fill="#fff" opacity=".4"/>
      <rect x="46" y="83" width="76" height="5" fill="url(#gg)" opacity=".95"/>
      <g fill="#fff7c2" opacity=".85"><circle cx="69" cy="48" r=".9"/><circle cx="69" cy="58" r=".9"/><circle cx="69" cy="68" r=".9"/><circle cx="69" cy="78" r=".9"/><circle cx="69" cy="93" r=".9"/><circle cx="93" cy="48" r=".9"/><circle cx="93" cy="58" r=".9"/><circle cx="93" cy="68" r=".9"/><circle cx="93" cy="78" r=".9"/><circle cx="93" cy="93" r=".9"/></g>
      <rect x="96" y="88" width="24" height="14" rx="4" fill="url(#gk)"/><rect x="96" y="88" width="24" height="2.4" rx="1.2" fill="#fff" opacity=".2"/><rect x="104" y="88" width="3" height="14" fill="url(#gg)"/>
      <rect x="109" y="43" width="13" height="40" rx="6.5" fill="url(#gk)"/><rect x="109" y="43" width="13" height="2.5" rx="1.2" fill="#fff" opacity=".18"/>
      <path d="M85 14H109L104.5 24V44H89.5V24Z" fill="url(#gk)"/><path d="M91 26H93.6V44H91Z" fill="#fff" opacity=".13"/>
      <path d="M80 8H114Q114 15.5 108 15.5H86Q80 15.5 80 8Z" fill="url(#gg)"/><path d="M83 9.8H111" stroke="#fff" opacity=".55" stroke-width="1.2"/>
      <path d="M53 42Q53 27 66 27Q79 27 79 42Z" fill="url(#gg)"/><path d="M58 36Q61 31 66 30.5" stroke="#fff" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/><rect x="51" y="40" width="30" height="4" rx="2" fill="#b8860b"/>
      <rect x="56.5" y="14" width="5" height="14" rx="2" fill="url(#gg)"/><circle cx="59" cy="13" r="3" fill="#fde68a"/>
      <ellipse cx="83" cy="43" rx="5" ry="3.8" fill="#7a1414"/>
      <circle cx="116" cy="62" r="10.5" fill="url(#gg)"/><circle cx="116" cy="62" r="8" fill="#2a3040"/><circle cx="116" cy="62" r="6.4" fill="#fff7c2" class="lampglow"/><circle cx="114" cy="60" r="2" fill="#fff" opacity=".8"/>
    </svg>`) };
