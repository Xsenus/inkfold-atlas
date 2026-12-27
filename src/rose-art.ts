import {rosettes} from './rosettes.js';

// All paths are original. The leadwork, fillets and jewels share the same polar
// geometry as hit testing. Each pane is reused within one window only.
const colours=[
  ['#ffb33c','#e76237','#fbde74','#9e303a','#267c9b','#5cbcb9'],
  ['#6bc98d','#189689','#ffce65','#3e7295','#f07e7b','#bf4165'],
  ['#2c70ba','#47c7d1','#ede598','#1c548b','#f69c47','#27978f'],
  ['#8754b9','#454e9d','#68c6d0','#d35f9b','#ffce72','#3281ad']
];
const centre=[
  '<circle r="17" fill="#ffb235"/><circle r="12" fill="#ffdf70" stroke="none"/><path d="M-9 0Q-8-8 0-9" stroke="#fff4bd" fill="none"/>',
  '<path d="M0 20Q-23 17-25-5Q-3-4 0 20Q23 17 25-5Q3-4 0 20Z" fill="#6adaaf"/><path d="M0 18Q-19 1 0-21Q19 1 0 18Z" fill="#ff9890"/><path d="M0 18V-7" fill="none"/>',
  '<path d="M-25 7Q0 8 4-21Q20-16 22 1Q6-7 3 11L-9 19Z" fill="#6edbe5"/><path d="M-23 10Q-14-3-1 7T23 8Q3 35-23 10Z" fill="#2a92d0"/><path d="M-15 9Q-9 5-2 11T16 13" stroke="#fffde1" fill="none"/>',
  '<path d="M12-19A22 22 0 1 0 19 13A19 19 0 0 1 12-19" fill="#ffca6b"/><path d="M9-14L12-5L21-2L12 1L9 10L6 1L-3-2L6-5Z" stroke="none" fill="#fff7ca"/>'
];
export const hub=49, rim=208;
const seam='#102638';
const round=(x:number)=>Math.round(x*100)/100;
const pt=(r:number,a:number)=>round(r*Math.sin(a))+' '+round(-r*Math.cos(a));
const rotate=(a:number)=>'rotate('+round(a)+')';
const circle=(r:number,fill:string,stroke:string,width:number)=>
  `<circle r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;

function pane(lo:number,hi:number,n:number,style:number){
  const a=Math.PI/n;
  const p=(t:number,f=0)=>pt(lo+(hi-lo)*t,f*a);
  const area=`M${p(0,-1)}A${lo} ${lo} 0 0 1 ${p(0,1)}L${p(1,1)}A${hi} ${hi} 0 0 0 ${p(1,-1)}Z`;
  const petal=[
    `M${p(0)}L${p(.64,-.78)}L${p(1)}L${p(.64,.78)}Z`,
    `M${p(0)}Q${p(.24,-1.3)} ${p(1)}Q${p(.24,1.3)} ${p(0)}Z`,
    `M${p(0)}C${p(.55,-.13)} ${p(.34,-.94)} ${p(.76,-.72)}Q${p(.98,-.45)} ${p(1)}Q${p(.98,.45)} ${p(.76,.72)}C${p(.34,.94)} ${p(.55,.13)} ${p(0)}Z`,
    `M${p(0,-.8)}L${p(.53,-.43)}L${p(1)}L${p(.53,.43)}L${p(0,.8)}L${p(.29)}Z`
  ][style];
  const facets=style%2?`M${p(.04,-.95)}Q${p(.94,-.73)} ${p(1)}Q${p(.94,.73)} ${p(.04,.95)}`:
    `M${p(1,-1)}L${p(.33)}L${p(1,1)}`;
  const r=round(Math.min(hi-lo,lo*a)*.113);
  return `<path d="${area}" fill="currentColor"/><path d="${area}" fill="url(#rose-tint)"/>
    <path d="${facets}" fill="#fff3b5" fill-opacity=".36"/>
    <path d="${petal}"/><path d="M${p(.1)}L${p(.9)}" stroke-width="1.6"/>
    <path d="M${p(.21)}Q${p(.51,-.72)} ${p(.9)}L${p(.58)}Z" fill="white" opacity=".28" stroke="none"/>
    <g transform="translate(${p(.55)})"><circle r="${r}" fill="#ffe8a0"/><circle r="${r*.4}" fill="white" stroke="none"/></g>`;
}

// The playable image is inline so a move only changes the transform of
// affected rings. Thumbnails are isolated SVG images with no interactive marks.
export function roseArt(id:number,mini=false){
  const l=rosettes[id], n=l.sectors, count=l.start.length;
  const chapter=Math.floor(id/6), palette=colours[chapter];
  const ink=(i:number)=>palette[(i+id%6)%6];
  const size=(rim-hub)/count;
  const repeat=(num:number,part:(i:number)=>string)=>Array.from({length:num},(_,i)=>part(i)).join('');
  let cuts='',glass='';
  for(let ring=0;ring<count;ring++){
    const lo=round(hub+size*ring),hi=round(hub+size*(ring+1));
    cuts+=`<g id="cut${ring}">${pane(lo,hi,n,(id+ring+chapter)%4)}</g>`;
    const slices=repeat(n,i=>{
      const tint=(ring*2+(i%2)*2+(id%2===0?i%3:0))%6;
      return `<use href="#cut${ring}" transform="${rotate(i*360/n)}" color="${ink(tint+1)}" fill="${ink(tint+4)}"/>`;
    });
    const band=`<g class="rose-band">${slices}${circle(hi,'none',seam,5)}${circle(hi,'none','#b89358',1.5)}</g>`;
    const scale=round(Math.min(1.55,size/40));
    const badge=mini?'':`<g class="rose-marker" transform="translate(0 -${round((lo+hi)/2)}) scale(${scale})">
      <path d="M-17 0L0-20L17 0L0 20Z" fill="#fff8dc" stroke-width="3"/>
      <circle r="12.5" fill="#fff8dc" stroke-width="1.5"/>
      <text fill="${seam}" stroke="none" text-anchor="middle" font-size="20" font-weight="800" font-family="system-ui,sans-serif" y="7">${ring+1}</text></g>`;
    glass+=`<g class="rose-track">${band}${badge}</g>`;
  }
  const teeth=repeat(n*3,i=>`<path transform="${rotate(i*120/n)}" d="M0-214V-${i%3===0?224:219}" stroke="#edce91" stroke-width="2"/>`);
  const rays=repeat(12,i=>`<path transform="${rotate(i*30)}" d="M0-25L-6-35L0-44L6-35Z" fill="${i%2?ink(1):'#ffd67a'}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-234 -234 468 468" aria-hidden="true" stroke="${seam}" stroke-width="2.5" stroke-linejoin="round">
   <defs>${cuts}
     <linearGradient id="rose-tint" x2=".7" y2="1"><stop stop-color="#ffffff" stop-opacity=".42"/><stop offset=".52" stop-color="#f9a862" stop-opacity="0"/><stop offset=".53" stop-color="#4a0a32" stop-opacity=".12"/><stop offset="1" stop-color="#1f113d" stop-opacity=".32"/></linearGradient>
     <radialGradient id="rose-light"><stop stop-color="#fffff5" stop-opacity=".23"/><stop offset=".6" stop-color="#fff9b5" stop-opacity=".1"/><stop offset="1" stop-color="#020b20" stop-opacity=".18"/></radialGradient>
     <linearGradient id="rose-brass" x2=".3" y2="1"><stop stop-color="#ffebaf"/><stop offset=".32" stop-color="#bd8648"/><stop offset=".74" stop-color="#f0d492"/><stop offset="1" stop-color="#ac7639"/></linearGradient>
   </defs>
   ${circle(227,seam,'url(#rose-brass)',4)}${teeth}
   ${glass}
   ${circle(hub,seam,'url(#rose-brass)',4)}${rays}${centre[chapter]}
   ${circle(rim,'url(#rose-light)','url(#rose-brass)',3)}
   ${mini?'':`<g class="rose-guide">${circle(hub,'none','#fff6c2',3)}${circle(round(hub+size),'none','#fff6c2',3)}</g>
     <path d="M-15-229H15L0-208Z" fill="#fff8d4" stroke-width="3"/>
     <circle class="rose-flash" r="209" opacity="0" stroke="none" fill="#fff5b1"/>`}
   </svg>`;
}
