import type {Campaign} from './campaign.js';
import {coverage, type Cell, type Level, type Move} from './core.js';
import {grid,miniature, type workshopMotion} from './print.js';
import {posterArt,type PrintEntry} from './poster-art.js';
import {rubbing,tactic} from './rubbing.js';
import {restorationChapters} from './restoration.js';
import type {createStudio} from './studio.js';
import type {createWorkshopSound} from './sound.js';

type Sound=ReturnType<typeof createWorkshopSound>;
type Motion=ReturnType<typeof workshopMotion>;
const el=(id:string)=>document.getElementById(id)!;
const btn=(id:string)=>el(id) as HTMLButtonElement;
const text=(id:string,label:string)=>{el(id).textContent=label};

export function trialView(sound:Sound,motion:Motion,portal:()=>void){
  const dialog=el('trial') as HTMLDialogElement;
  const rotate=btn('trial-turn'),press=btn('trial-press');
  dialog.onclose=portal;
  btn('trial-close').onclick=()=>dialog.close();
  const add=btn('trial-add'),swap=btn('trial-swap'),spin=btn('trial-spin');
  const picker=el('trial-choice') as HTMLSelectElement;
  // Two independent trial poses over the same snapshot. The second layer can
  // only be previewed if the first one leaves the order playable.
  return (level:Level,before:Cell[],choice:Move,fixed:Move[],stack:readonly Move[],left:number,
      commit:(move:Move,prepare?:Move)=>void)=>{
    const available=level.plates.filter(p=>!stack.some(m=>m.id===p.id));
    const plate=(m:Move)=>available.find(p=>p.id===m.id)!;
    const name=(m:Move)=>plate(m).title+' · '+m.turn*90+'°';
    const firstPose=(id:string)=>({id,turn:available.find(p=>p.id===id)!.turns[0]});
    const n=level.target.length;
    let first=choice,second:Move|undefined,finished=false;
    const goal=level.target.join('').split('') as Cell[];
    el('trial-goal').replaceChildren(grid('Образец',goal,n));
    text('trial-tactic',tactic(level,fixed));
    el('trial-plan').hidden=left<2||available.length<2;
    function draw(turned=0){
      const lower=rubbing(level,before,first);
      finished=lower.matched===goal.length;
      const upper=finished?undefined:second;
      const {cells,changes,summary,matched}=upper?rubbing(level,lower.cells,upper):lower;
      add.textContent=second?'− Второй слой':'+ Второй слой';
      add.setAttribute('aria-expanded',String(!!second));
      add.disabled=finished&&!second;
      rotate.disabled=plate(first).turns.length===1;
      el('trial-upper').hidden=!second;
      if(second){
        picker.replaceChildren(...available.filter(p=>p.id!==first.id).map(p=>
          new Option(name(p.id===second!.id?second!:firstPose(p.id)),p.id)));
        picker.value=second.id;
        spin.disabled=plate(second).turns.length===1;
      }
      const from=upper?'После первого':'На станке',to=upper?'После второго':'После печати';
      text('trial-from',from);
      text('trial-to',to);
      el('trial-before').replaceChildren(grid(from,upper?lower.cells:before,n));
      const proof=grid(to,cells,n);
      changes.forEach((kind,i)=>{
        const tile=proof.children[i] as HTMLElement;
        tile.dataset.change=kind;
      });
      el('trial-after').replaceChildren(proof);
      const p=plate(first),affected=coverage(p.mask,first.turn);
      el('trial-mini').replaceChildren(miniature(n,before.map((_,i)=>affected.includes(i)?p.ink:'.')));
      text('trial-name',(second?'1. ':'')+name(first));
      text('trial-summary',upper?'Совпадения '+lower.previous+' → '+lower.matched+' → '+matched+'. '+summary:summary);
      text('trial-explain',upper?'Второй слой останется выбранным.':second?
        'Первый слой завершит работу. Второй не понадобится.':'Проба не расходует слой.');
      const places=(kind:'fixed'|'spoiled')=>changes.flatMap((v,i)=>v===kind?
        ['ряд '+(Math.floor(i/n)+1)+', столбец '+(i%n+1)]:[]);
      for(const kind of ['fixed','spoiled'] as const){
        const coords=places(kind);
        if(coords.length)proof.setAttribute('aria-label',proof.getAttribute('aria-label')+
          (kind==='fixed'?'. Исправится — ':'. Испортится — ')+coords.join('. '));
      }
      press.textContent=second?'Напечатать первый':'Напечатать';
      press.setAttribute('aria-label',press.textContent+' · '+name(first));
      if(turned)motion.pose(el('trial-mini'),turned);
      else motion.hang(proof);
      void sound.play('proof',plate(upper??first).ink);
    }
    function advance(m:Move){
      const {turns}=plate(m);
      return {id:m.id,turn:turns[(turns.indexOf(m.turn)+1)%turns.length]};
    }
    rotate.onclick=()=>{
      const previous=first;
      first=advance(first);
      draw(((first.turn-previous.turn+4)%4)*90);
    };
    add.onclick=()=>{
      second=second?undefined:firstPose(available.find(p=>p.id!==first.id)!.id);
      draw();
    };
    picker.onchange=()=>{second=firstPose(picker.value);draw()};
    spin.onclick=()=>{if(second){second=advance(second);draw()}};
    swap.onclick=()=>{if(second){[first,second]=[second,first];draw()}};
    press.onclick=()=>{
      if(!dialog.open)return;
      dialog.close();
      commit(first,finished?undefined:second);
    };
    dialog.showModal();
    draw(0);
    dialog.scrollTop=0;
    portal();
  };
}

type Item={series:string, number:number, restored:boolean, level:Level};
export function exhibition(catalog:Campaign,studio:ReturnType<typeof createStudio>,complete:(l:Level)=>boolean,
    sound:Sound,motion:Motion,portal:()=>void,downloads:boolean){
  const dialog=el('exhibit') as HTMLDialogElement;
  const image=el('poster') as HTMLImageElement,save=el('save-print') as HTMLAnchorElement;
  const prev=btn('prev-print'),next=btn('next-print');
  const shelf=el('print-select') as HTMLSelectElement;
  let items:Item[]=[],at=0,sample=false;
  // Keep only the visible strip. No illustrations, recordings or thumbnail
  // data are written to storage, even for an album with every order solved.
  const visible=new Map<number,string>();
  function src(i:number){
    const item=items[i];
    if(!visible.has(i)){
      const p:PrintEntry={...item,title:item.level.title,target:item.level.target};
      visible.set(i,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(posterArt(p)));
    }
    return visible.get(i)!;
  }
  function show(i:number,opening=false){
    if(!items[i]||(!opening&&i===at))return;
    const back=i<at;
    at=i;
    const item=items[i],first=Math.max(0,Math.min(i-2,items.length-5));
    for(const key of visible.keys())if(key<first||key>=first+5)visible.delete(key);
    const label=(item.restored?'Реставрация ':'Заказ ')+item.number;
    image.src=src(at);
    image.alt=item.level.title+'. '+label+'. '+item.series;
    text('print-number',sample?'Образец':label);
    text('print-position',sample?'':(i+1)+' из '+items.length);
    text('print-title',item.level.title);
    text('print-series',item.series);
    text('exhibit-info',sample?'Завершите первый заказ или реставрацию, и здесь появится ваша коллекция.':
      'Квадратная марка внизу повторяет ваш оттиск.');
    save.hidden=sample||!downloads;
    if(!save.hidden){
      save.href=image.src;
      save.download=(item.restored?'restoration-':'inkfold-')+String(item.number).padStart(4,'0')+'.svg';
    }
    const focused=document.activeElement;
    prev.disabled=i===0;
    next.disabled=i===items.length-1;
    const strip=el('print-strip');
    strip.hidden=items.length<2;
    const refocus=strip.contains(document.activeElement);
    const thumbnails=items.length<2?[]:items.slice(first,first+5).map((entry,j)=>{
      const b=document.createElement('button'),thumb=document.createElement('img');
      b.id='print-thumb-'+(first+j);
      thumb.src=src(first+j);
      thumb.alt=entry.level.title;
      b.setAttribute('aria-pressed',String(i===first+j));
      b.onclick=()=>show(first+j);
      b.append(thumb);
      return b;
    });
    strip.replaceChildren(...thumbnails);
    if(refocus){
      if(window.matchMedia('(max-width:720px)').matches)btn('exhibit-close').focus({preventScroll:true});
      else thumbnails[i-first].focus({preventScroll:true});
    }
    if(focused===prev&&prev.disabled)next.focus({preventScroll:true});
    if(focused===next&&next.disabled)prev.focus({preventScroll:true});
    shelf.value=item.series;
    motion.poster(image,opening,back);
    void sound.play(opening?'poster':'collect');
    dialog.scrollTop=0;
    // On short screens the focused controls can be below the print.
    if(!opening&&document.activeElement instanceof HTMLElement&&dialog.contains(document.activeElement))
      document.activeElement.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function open(active:Level){
    items=[];
    visible.clear();
    const starts=new Map<string,number>();
    function add(series:string,number:number,restored:boolean,level:Level){
      if(!starts.has(series))starts.set(series,items.length);
      items.push({series,number,restored,level});
    }
    for(const o of catalog.orders)if(complete(o.level))
      add(catalog.chapters[o.chapterIndex].definition.title,o.index+1,false,o.level);
    studio.progress().forEach(({done},i)=>{
      if(done)add(restorationChapters[Math.floor(i/8)],i+1,true,studio.orders()[i].level);
    });
    sample=!items.length;
    if(sample)add(catalog.chapters[0].definition.title,1,false,catalog.orders[0].level);
    shelf.replaceChildren(...[...starts.keys()].map(name=>new Option(name,name)));
    el('shelf').hidden=starts.size<=1;
    shelf.onchange=()=>show(starts.get(shelf.value)!);
    dialog.showModal();
    const index=items.findIndex(x=>x.level===active);
    show(index<0?0:index,true);
    portal();
  }
  prev.onclick=()=>show(at-1);
  next.onclick=()=>show(at+1);
  dialog.onkeydown=e=>{
    if(e.target===shelf||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      show(at+(e.key==='ArrowLeft'?-1:1));
    }
  };
  btn('exhibit-close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if(dialog.open)return;
    items=[];
    visible.clear();
    image.removeAttribute('src');
    save.removeAttribute('href');
    el('print-strip').replaceChildren();
    shelf.onchange=null;
    shelf.replaceChildren();
    portal();
  };
  return open;
}
