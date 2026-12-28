import type {Campaign, Order} from './campaign.js';
import type {Cell, Level} from './core.js';
import {chapterScenes,restorationScenes,settings} from './scenery.js';
import {restorationChapters} from './restoration.js';
import type {createStudio} from './studio.js';
import type {createWorkshopSound} from './sound.js';
import {miniature,type workshopMotion} from './print.js';

type Stamp={level:Level;number:number;done:boolean;open:()=>void};
const sky=['#4a98a9','#ca6046','#8b80ad','#429c8e','#e68d55','#657aa0','#bd5d72','#5284aa'];
const printer=['#123949','#124038','#1c2241','#15354a','#142e4b','#2c303c'];

let lettering:CanvasRenderingContext2D|null;

// The two images and the exported file use the same plates. XMLSerializer
// escapes the titles. No external fonts, links or player data enter the SVG.
function impression(stamp:Stamp,scene:number,restored:boolean){
  const art=(document.getElementById('post-art') as HTMLTemplateElement).content;
  const [paper,seal,views]=art.querySelectorAll('svg');
  const base=paper.cloneNode(true) as SVGSVGElement;
  const mark=seal.cloneNode(true) as SVGSVGElement;
  const code=String(stamp.number).padStart(4,'0'),n=stamp.level.target.length;
  const slot=(stamp.number-1)%8;
  const plate=base.querySelector('[data-plate]')!;
  plate.setAttribute('color',printer[scene]);
  plate.setAttribute('fill',printer[scene]);
  base.querySelector('[data-sky]')!.setAttribute('stop-color',sky[slot]);
  base.querySelector('[data-orb]')!.setAttribute('transform','translate('+(-135*(slot%2)+13*(slot-3))+' '+(slot%4*11-20)+')');
  base.querySelector('[data-view]')!.append(views.children[scene].cloneNode(true));
  const title=base.querySelector('[data-title]')!;
  title.textContent=stamp.level.title;
  // Leave gutters around the divider even when a fallback font has wider glyphs.
  const metrics=lettering??=document.createElement('canvas').getContext('2d');
  if(metrics)metrics.font='bold 39px Georgia, serif';
  const width=metrics?.measureText(stamp.level.title).width||460;
  title.setAttribute('textLength',String(Math.min(width,460)));
  base.querySelector('[data-code]')!.textContent=(restored?'Р':'№')+code;
  // Use the accepted target even during a later replay of the same order.
  const square=base.querySelector('[data-mosaic]')!;
  const colour={'.':'#fff8e3',B:'#29598a',O:'#cc4724',K:'#202d39'};
  const size=100/n;
  for(const [i,cell] of Array.from(stamp.level.target.join('')).entries()){
    const tile=document.createElementNS(base.namespaceURI,'rect');
    tile.setAttribute('x',String(i%n*size+.55));
    tile.setAttribute('y',String(Math.floor(i/n)*size+.55));
    tile.setAttribute('width',String(size-1.1));
    tile.setAttribute('height',String(size-1.1));
    tile.setAttribute('fill',colour[cell as Cell]);
    square.append(tile);
  }
  mark.querySelector('[data-place]')!.textContent=settings[scene].toUpperCase();
  mark.querySelector('[data-id]')!.textContent=code;
  const svg=(plate:Element)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(plate));
  return {base:svg(base),seal:svg(mark),file:'atlas-'+(restored?'r':'')+code};
}

export function mountPostage(catalog:Campaign,studio:ReturnType<typeof createStudio>,done:(l:Level)=>boolean,
    sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>,
    order:()=>Order,visit:(entry:Order)=>void,restore:(index:number)=>void,portal:()=>void,downloads:boolean){
  const el=(key:string)=>document.getElementById('post-'+key)!;
  const button=(key:string)=>el(key) as HTMLButtonElement;
  const room=document.getElementById('post') as HTMLDialogElement;
  const select=el('series') as HTMLSelectElement,list=el('list');
  const plate=el('picture') as HTMLImageElement,ink=el('ink') as HTMLImageElement;
  const seal=button('seal'),save=button('save'),go=button('go');
  const pages=catalog.chapters.length;
  let stamps:Stamp[]=[],page=0,at=0,marked=true,file='';
  // A decode may finish after a quick page change. Always check both current
  // images again in the trusted click before reading any pixels.
  const ready=(image:HTMLImageElement)=>image.complete&&image.naturalWidth===1440;
  const usable=()=>ready(plate)&&(!marked||ready(ink));
  const check=()=>save.disabled=!usable();
  plate.onload=ink.onload=check;
  plate.onerror=ink.onerror=()=>{if(room.open&&!save.hidden)el('note').textContent='Не удалось загрузить рисунок.'};
  function show(i:number){
    at=i;
    const stamp=stamps[i],restored=page>=pages;
    const label=(restored?'Реставрация':'Заказ')+' № '+stamp.number;
    for(const [j,b] of Array.from(list.children).entries()){
      b.setAttribute('aria-pressed',String(i===j));
      (b as HTMLButtonElement).tabIndex=i===j?0:-1;
    }
    el('number').textContent=label;
    el('title').textContent=stamp.level.title;
    el('note').textContent=stamp.done?'В углу марки — ваш оттиск. Штемпель можно снять и поставить заново.':
      'Закончите печать на станке, чтобы получить эту марку.';
    go.textContent=stamp.done?'Вернуться к листу →':restored?'Начать реставрацию →':'Открыть заказ →';
    save.hidden=!stamp.done||!downloads;
    seal.hidden=plate.hidden=!stamp.done;
    ink.hidden=!stamp.done||!marked;
    el('empty').hidden=stamp.done;
    seal.setAttribute('aria-pressed',String(marked));
    if(stamp.done){
      const scene=restored?restorationScenes[page-pages]:chapterScenes.get(catalog.chapters[page].definition.id)!;
      const drawing=impression(stamp,scene,restored);
      file=drawing.file;
      plate.alt=label+'. '+stamp.level.title+' · '+settings[scene];
      plate.src=drawing.base;
      ink.src=drawing.seal;
      check();
    }else{
      el('empty').replaceChildren(miniature(stamp.level.target.length,stamp.level.target.join('').split('') as Cell[]));
    }
    motion.post(marked&&stamp.done?'strike':'page');
    void sound.play(marked&&stamp.done?'postmark':'leaf');
  }
  function turn(to:number,focus?:number){
    page=to;
    select.selectedIndex=to;
    const chapter=catalog.chapters[to];
    if(chapter){
      stamps=chapter.orders.map(o=>({level:o.level,number:o.index+1,done:done(o.level),open:()=>visit(o)}));
    }else{
      const offset=(page-pages)*8,progress=studio.progress();
      stamps=studio.orders().slice(offset,offset+8).map(({level},i)=>({
        level,number:offset+i+1,done:progress[offset+i].done,open:()=>restore(offset+i)
      }));
    }
    el('count').textContent='Собрано '+stamps.filter(s=>s.done).length+' из '+stamps.length;
    list.replaceChildren(...stamps.map(({level,done,number},i)=>{
      const b=document.createElement('button');
      b.classList.toggle('printed',done);
      b.setAttribute('aria-label','№ '+number+' · '+level.title+(done?' · Получена':' · Не получена'));
      b.append(miniature(level.target.length,level.target.join('').split('') as Cell[]),
        (done?'✓ ':'')+String(number).padStart(2,'0'));
      b.onclick=()=>{if(i!==at)show(i)};
      return b;
    }));
    show(focus??Math.max(0,stamps.findIndex(s=>s.done)));
  }
  list.onkeydown=e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    const step:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-4,ArrowDown:4,Home:-at,End:stamps.length-at-1};
    if(!Object.hasOwn(step,e.key))return;
    e.preventDefault();
    const next=(at+step[e.key]+stamps.length)%stamps.length;
    (list.children[next] as HTMLButtonElement).focus();
    if(next!==at)show(next);
  };
  select.onchange=()=>turn(select.selectedIndex);
  button('prev').onclick=()=>turn((page+select.length-1)%select.length);
  button('next').onclick=()=>turn((page+1)%select.length);
  button('win').onclick=button('open').onclick=()=>{
    if(!select.length){
      const titles=[...catalog.chapters.map(c=>c.definition.title),...restorationChapters.map(t=>'Реставрация · '+t)];
      select.replaceChildren(...titles.map((title,i)=>new Option((i+1)+' · '+title,String(i))));
    }
    const a=studio.active;
    marked=true;
    room.showModal();
    turn(a?pages+Math.floor(a.index/8):order().chapterIndex,a?a.index%8:order().indexInChapter);
    room.scrollTop=0;
    portal();
  };
  seal.onclick=()=>{
    marked=!marked;
    ink.hidden=!marked;
    seal.setAttribute('aria-pressed',String(marked));
    check();
    motion.post(marked?'seal':'lift');
    void sound.play(marked?'seal':'leaf');
  };
  save.onclick=()=>{
    if(!downloads||!room.open||!stamps[at]?.done||!usable())return;
    try{
      const canvas=document.createElement('canvas');
      canvas.width=1440;canvas.height=960;
      const ctx=canvas.getContext('2d')!;
      ctx.drawImage(plate,0,0);
      if(marked)ctx.drawImage(ink,0,0);
      const link=document.createElement('a');
      link.download=file+(marked?'-post':'')+'.png';
      link.href=canvas.toDataURL('image/png');
      link.click();
      motion.post('tear');
      void sound.play('perforate');
    }catch{
      el('note').textContent='Браузер не разрешил сохранить PNG.';
    }
  };
  go.onclick=()=>{
    const target=stamps[at];
    room.close();
    target.open();
  };
  button('close').onclick=()=>room.close();
  room.onclose=()=>{
    if(room.open)return;
    list.replaceChildren();
    plate.removeAttribute('src');
    ink.removeAttribute('src');
    stamps=[];
    portal();
  };
}
