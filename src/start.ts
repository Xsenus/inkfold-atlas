import './style.css';
import {installYandexPreview} from './yandex-preview.js';

declare const __INKFOLD_YANDEX__:boolean;
import {coverage,inks,replay,won,type Cell,type Ink,type Move,type Turn,type Level} from './core.js';
import type {Campaign,Order} from './campaign.js';
import {mountAlbum} from './album.js';
import {describePreview} from './preview.js';
import {loadSession,writeSession,type SaveOutcome} from './save.js';

export function startGame(catalog:Campaign){
  const levels=catalog.orders.map(o=>o.level);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  const safeStore={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v)};
  const state=loadSession(safeStore,levels), s=state.s;
  let writeStatus:SaveOutcome['primary']='confirmed';
  let selected:string|null=null, turn:Turn=0, message='',audio:AudioContext|null=null;
  let portal:ReturnType<typeof installYandexPreview>|undefined;
  const order=()=>catalog.get(s.levelId)!;
  const level=()=>order().level;
  const setText=(id:string,t:string)=>{el(id).textContent=t};
  function keep(){
    if(state.writable&&writeStatus!=='uncertain'&&writeStatus!=='conflict')writeStatus=writeSession(safeStore,levels,s).primary;
    showWarning();
  }
  function showWarning(){
    const storageWarning=writeStatus==='uncertain'
      ?'Не удалось проверить сохранение. До перезагрузки новые ходы не будут записаны.'
      :writeStatus==='conflict'
      ?'Сохранение изменилось в другой вкладке. Новые ходы здесь не записываются. Обновите страницу, чтобы открыть сохранённый лист.'
      :writeStatus==='unchanged'?'В этой вкладке игра продолжается, но ход не удалось сохранить.':'';
    setText('warning',[state.warning,storageWarning].filter(Boolean).join(' '));
  }
  function chooseFirst(){const p=level().plates.find(p=>!s.moves.some(m=>m.id===p.id));selected=p?.id??null;turn=p?.turns[0]??0;}
  function chime(success:boolean){
    if(s.muted||document.hidden||(__INKFOLD_YANDEX__&&portal?.isBlocked()))return;
    try{audio??=new AudioContext();const ac=audio; void ac.resume().then(()=>{if(s.muted||document.hidden||(__INKFOLD_YANDEX__&&(ac!==audio||portal?.isBlocked()))||ac.state!=='running')return;
      const t=ac.currentTime; const o=ac.createOscillator(),g=ac.createGain(); o.type=success?'sine':'triangle';
      o.frequency.setValueAtTime(success?370:170,t);o.frequency.exponentialRampToValueAtTime(success?555:65,t+.12);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.22);
      o.connect(g).connect(ac.destination);o.start();o.stop(t+.23);o.onended=()=>{o.disconnect();g.disconnect()};}).catch(()=>{});
    } catch{/* Sound is optional and never gates a move. */}
  }
  function grid(id:string,data:Cell[],n:number,over:number[]=[]){
    const box=el(id);box.replaceChildren();const g=document.createElement('div');g.className='grid';g.style.setProperty('--n',String(n));
    g.setAttribute('role','img');g.setAttribute('aria-label',(id==='target'?'Образец заказа. ':'Ваш оттиск. ')+Array.from({length:n},(_,i)=>'Строка '+(i+1)+': '+data.slice(i*n,(i+1)*n).map(c=>inks[c].label).join(', ')).join('. '));
    data.forEach((c,i)=>{const u=document.createElement('span');u.className='cell '+inks[c].cls+(over.includes(i)?' preview':'');u.textContent=inks[c].symbol;u.setAttribute('aria-hidden','true');g.append(u)});box.append(g);
  }
  function previewLabel(p:Level['plates'][number],t:Turn,indices:number[]){return 'Пластина «'+p.title+'», '+t*90+'°. Будущий отпечаток: '+describePreview(indices,p.mask.length)+'.';}
  function makeBtn(label:string,click:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=click;return b;}
  function render(){
    const focus=(document.activeElement as HTMLElement|null)?.id;const l=level(),n=l.target.length,i=order().index,on=won(l,s.moves);
    const p=l.plates.find(p=>p.id===selected&&!s.moves.some(m=>m.id===p.id));const cells=replay(l,s.moves);
    document.body.classList.toggle('soft-pattern',!s.patterns);document.title=l.title+' · Атлас оттисков';
    const chapterIndex=order().chapterIndex, chapter=catalog.chapters[chapterIndex].definition;
    setText('series','Серия '+String(chapterIndex+1).padStart(2,'0')+' · '+chapter.title);
    setText('series-footer','Серия «'+chapter.title+'»');
    setText('issue','Заказ '+String(i+1).padStart(2,'0')+' из '+levels.length);setText('title',l.title);setText('brief',l.brief);
    setText('counter','Слои: '+s.moves.length+' из '+l.plates.length);grid('target',l.target.join('').split('') as Cell[],n);
    const overlay=p&&!on?coverage(p.mask,turn):[];grid('sheet',cells,n,overlay);
    el('sheet').firstElementChild?.setAttribute('aria-describedby','inspect');
    setText('inspect',on?'✓ Лист принят в альбом.':p?'Пунктир. '+previewLabel(p,turn,overlay):'Сравните лист с образцом или отмените ход.');
    const plates=el('plates');plates.replaceChildren();
    l.plates.forEach((plate,index)=>{const used=s.moves.some(m=>m.id===plate.id);
      const b=makeBtn('',()=>{selected=plate.id;turn=plate.turns[0];message=previewLabel(plate,turn,coverage(plate.mask,turn));render()}); b.id='p-'+plate.id;b.disabled=used||on;b.className='plate';b.setAttribute('aria-pressed',String(p?.id===plate.id));
      const glyph=document.createElement('span');glyph.className='swatch '+inks[plate.ink].cls;glyph.textContent=inks[plate.ink].symbol; glyph.setAttribute('aria-hidden','true');
      const label=document.createElement('span');label.className='plate-name';label.textContent=plate.title;
      const fine=document.createElement('small');fine.textContent=(used?'Нанесена':'Пластина '+String(index+1).padStart(2,'0'))+' · '+inks[plate.ink].label;
      label.append(fine);b.append(glyph,label);plates.append(b);
    });
    btn('rotate').disabled=on||!p||p.turns.length<2;btn('press').disabled=on||!p;btn('undo').disabled=s.moves.length===0;
    btn('hint').disabled=on;btn('next').hidden=!on||i===levels.length-1;
    btn('sound').setAttribute('aria-pressed',String(!s.muted));btn('pattern').setAttribute('aria-pressed',String(s.patterns));
    if(el('live').textContent!==message)setText('live',message);showWarning();
    if(__INKFOLD_YANDEX__)portal?.update(!on);
    if(focus&&document.activeElement===document.body){const prev=document.getElementById(focus) as HTMLButtonElement|null;if(prev&&!prev.disabled&&!prev.hidden)prev.focus({preventScroll:true});}
  }
  function openLevel(entry:Order){if(s.levelId===entry.level.id)return;
    if(s.moves.length&&!won(level(),s.moves)&&!window.confirm('Перейти к другому заказу? Незаконченный отпечаток останется без сохранения.'))return;
    s.levelId=entry.level.id;album.select(entry);s.moves=[...(s.album[s.levelId]??[])];message='';chooseFirst();keep();render();el('title').tabIndex=-1;el('title').focus();}
  btn('press').onclick=e=>{
    if(e.detail>1||won(level(),s.moves))return;const p=level().plates.find(p=>p.id===selected);if(!p||s.moves.some(m=>m.id===p.id))return;
    const next:Move[]=[...s.moves,{id:p.id,turn}];replay(level(),next);s.moves=next;const ok=won(level(),next);
    const firstWin=ok&&!Object.hasOwn(s.album,s.levelId);
    if(firstWin)s.album[s.levelId]=next.map(m=>({...m}));
    // Commit the move and album synchronously; no animation callback owns game state.
    keep();if(firstWin)album.complete(order());selected=null;message=ok?'Заказ принят. '+level().note:'Напечатано: '+p.title+'.';
    chime(ok);render();const target=ok?(!btn('next').hidden?btn('next'):btn('undo')):(el('plates').querySelector('button:not(:disabled)') as HTMLButtonElement|null)??btn('undo');
    target.focus({preventScroll:true});
    if(ok&&target===btn('next')){
      const {top,bottom}=target.getBoundingClientRect(), viewport=window.visualViewport;
      const visibleTop=viewport?.offsetTop??0;
      const visibleBottom=visibleTop+(viewport?.height??document.documentElement.clientHeight);
      // A nearest reveal can skip a button that fits but has a clipped focus outline.
      const {outlineStyle,outlineOffset,outlineWidth}=getComputedStyle(target);
      const outline=outlineStyle==='none'?0:Math.max(0,parseFloat(outlineOffset)+parseFloat(outlineWidth));
      const inset=outline+10; // Keep at least 8px beyond the outline despite viewport rounding.
      const above=top-inset-visibleTop, below=bottom+inset-visibleBottom;
      if(above<0)window.scrollBy({top:Math.floor(above),behavior:'instant'});
      else if(below>0)window.scrollBy({top:Math.ceil(below),behavior:'instant'});
    }
    el('sheet').animate?.([{opacity:.55},{opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:160});
  };
  btn('rotate').onclick=()=>{const p=level().plates.find(p=>p.id===selected);if(!p)return;turn=p.turns[(p.turns.indexOf(turn)+1)%p.turns.length];message=previewLabel(p,turn,coverage(p.mask,turn));render()};
  btn('undo').onclick=()=>{const m=s.moves.at(-1);if(!m)return;s.moves=s.moves.slice(0,-1);selected=m.id;turn=m.turn;message='Последний слой снят.';keep();render();btn('press').focus({preventScroll:true})};
  btn('hint').onclick=()=>{const l=level();const mismatch=replay(l,s.moves).findIndex((c,i)=>c!==l.target.join('')[i]);if(mismatch<0)return;const n=l.target.length;message='Сравните строку '+(1+Math.floor(mismatch/n))+', столбец '+(1+mismatch%n)+'. В образце: '+inks[l.target.join('')[mismatch] as Ink|'.'].label+'. '+l.note;render()};
  btn('next').onclick=()=>{const next=catalog.orders[order().index+1];if(next)openLevel(next)};
  btn('sound').onclick=()=>{s.muted=!s.muted;keep();chime(false);render()};
  btn('pattern').onclick=()=>{s.patterns=!s.patterns;keep();render()};
  // Changes are committed where they happen; hiding a stale tab must not write a snapshot.
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void audio?.suspend().catch(()=>{})});
  const album=mountAlbum(el('album'),catalog,Object.keys(s.album),order(),openLevel);
  chooseFirst();render();
  if(__INKFOLD_YANDEX__)portal=installYandexPreview(!won(level(),s.moves),()=>{
    // Drop any suspended note; the next user action creates a fresh audio context.
    const old=audio;audio=null;
    if(old)void old.close().catch(()=>{});
    el('sheet').getAnimations?.().forEach(animation=>animation.cancel());
  });
}
