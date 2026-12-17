import './style.css';
import {coverage,inks,replay,won,type Cell,type Ink,type Move,type Turn,type Level} from './core.js';
import {chapterOf,chapters,levels} from './levels.js';
import {describePreview} from './preview.js';
import {loadSession,saveSession} from './save.js';

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
const btn=(id:string)=>el<HTMLButtonElement>(id);
const safeStore={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v)};
const state=loadSession(safeStore,levels), s=state.s;
let saveUnavailable=false;
let selected:string|null=null, turn:Turn=0, message='',audio:AudioContext|null=null;
const level=()=>levels.find(l=>l.id===s.levelId)!;
const setText=(id:string,t:string)=>{el(id).textContent=t};
function keep(){if(state.writable)saveUnavailable=!saveSession(safeStore,levels,s);showWarning();}
function showWarning(){setText('warning',[state.warning,saveUnavailable?'В этой вкладке игра продолжается, но ход не удалось сохранить.':''].filter(Boolean).join(' '));}
function chooseFirst(){const p=level().plates.find(p=>!s.moves.some(m=>m.id===p.id));selected=p?.id??null;turn=p?.turns[0]??0;}
function chime(success:boolean){
  if(s.muted||document.hidden)return;
  try{audio??=new AudioContext();const ac=audio; void ac.resume().then(()=>{if(s.muted||document.hidden||ac.state!=='running')return;
    const t=ac.currentTime; const o=ac.createOscillator(),g=ac.createGain(); o.type=success?'sine':'triangle';
    o.frequency.setValueAtTime(success?370:170,t);o.frequency.exponentialRampToValueAtTime(success?555:65,t+.12);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.22);
    o.connect(g).connect(ac.destination);o.start();o.stop(t+.23);o.onended=()=>{o.disconnect();g.disconnect()};}).catch(()=>{});
  } catch{/* Sound is optional and never gates a move. */}
}
function grid(id:string,data:Cell[],n:number,over:number[]=[]){
  const box=el(id);box.replaceChildren();const g=document.createElement('div');g.className='grid';g.style.setProperty('--n',String(n));
  g.setAttribute('role','img');g.setAttribute('aria-label',Array.from({length:n},(_,i)=>'Строка '+(i+1)+': '+data.slice(i*n,(i+1)*n).map(c=>inks[c].label).join(', ')).join('. '));
  data.forEach((c,i)=>{const u=document.createElement('span');u.className='cell '+inks[c].cls+(over.includes(i)?' preview':'');u.textContent=inks[c].symbol;u.setAttribute('aria-hidden','true');g.append(u)});box.append(g);
}
function previewLabel(p:Level['plates'][number],t:Turn,indices:number[]){return 'Пластина «'+p.title+'», '+t*90+'°. Будущий отпечаток: '+describePreview(indices,p.mask.length)+'.';}
function makeBtn(label:string,click:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=click;return b;}
function render(){
  const focus=(document.activeElement as HTMLElement|null)?.id;const l=level(),n=l.target.length,i=levels.indexOf(l),on=won(l,s.moves);
  const p=l.plates.find(p=>p.id===selected&&!s.moves.some(m=>m.id===p.id));const cells=replay(l,s.moves);
  document.body.classList.toggle('soft-pattern',!s.patterns);document.title=l.title+' · Атлас оттисков';
  const chapter=chapterOf(l);
  setText('series','МАСТЕРСКАЯ / СЕРИЯ '+String(chapters.indexOf(chapter)+1).padStart(2,'0'));
  setText('series-footer','Серия «'+chapter.title+'»');
  setText('issue','ЗАКАЗ '+String(i+1).padStart(2,'0')+' / '+String(levels.length).padStart(2,'0'));setText('title',l.title);setText('brief',l.brief);
  setText('counter',s.moves.length+' / '+l.plates.length+' сл.');grid('target',l.target.join('').split('') as Cell[],n);
  const overlay=p&&!on?coverage(p.mask,turn):[];grid('sheet',cells,n,overlay);
  el('sheet').firstElementChild?.setAttribute('aria-describedby','inspect');
  setText('inspect',on?'✓ Лист принят в альбом.':p?'Пунктир. '+previewLabel(p,turn,overlay):'Сравните лист с образцом или отмените ход.');
  const plates=el('plates');plates.replaceChildren();
  l.plates.forEach((plate,index)=>{const used=s.moves.some(m=>m.id===plate.id);
    const b=makeBtn('',()=>{selected=plate.id;turn=plate.turns[0];message=previewLabel(plate,turn,coverage(plate.mask,turn));render()}); b.id='p-'+plate.id;b.disabled=used||on;b.className='plate';b.setAttribute('aria-pressed',String(p?.id===plate.id));
    const glyph=document.createElement('span');glyph.className='swatch '+inks[plate.ink].cls;glyph.textContent=inks[plate.ink].symbol;
    const label=document.createElement('span');label.className='plate-name';label.textContent=plate.title;
    const fine=document.createElement('small');fine.textContent=used?'Нанесена':'Пластина '+String(index+1).padStart(2,'0');
    label.append(fine);b.append(glyph,label);plates.append(b);
  });
  btn('rotate').disabled=on||!p||p.turns.length<2;btn('press').disabled=on||!p;btn('undo').disabled=s.moves.length===0;
  btn('hint').disabled=on;btn('next').hidden=!on||i===levels.length-1;
  btn('sound').setAttribute('aria-pressed',String(!s.muted));btn('pattern').setAttribute('aria-pressed',String(s.patterns));
  if(el('live').textContent!==message)setText('live',message);showWarning();
  const album=el('album');album.replaceChildren();
  for(const series of chapters){
    const section=document.createElement('section'), heading=document.createElement('h3'), items=document.createElement('div');
    const orders=levels.filter(a=>chapterOf(a)===series);
    heading.id='series-'+series.id;heading.textContent=series.title+' · '+orders.filter(a=>Object.hasOwn(s.album,a.id)).length+'/'+orders.length;
    section.setAttribute('aria-labelledby',heading.id);items.className='chapter-orders';
    for(const a of orders){
      const j=levels.indexOf(a), complete=Object.hasOwn(s.album,a.id);
      const b=makeBtn((complete?'✓ ':'')+String(j+1).padStart(2,'0')+' · '+a.title,()=>openLevel(j));
      b.id='album-'+a.id;if(a.id===l.id)b.setAttribute('aria-current','page');items.append(b);
    }
    section.append(heading,items);album.append(section);
  }
  if(focus&&document.activeElement===document.body){const prev=document.getElementById(focus) as HTMLButtonElement|null;if(prev&&!prev.disabled&&!prev.hidden)prev.focus({preventScroll:true});}
}
function openLevel(i:number){if(level().id===levels[i].id)return;
  if(s.moves.length&&!won(level(),s.moves)&&!window.confirm('Перейти к другому заказу? Незаконченный отпечаток останется без сохранения.'))return;
  s.levelId=levels[i].id;s.moves=[...(s.album[s.levelId]??[])];message='';chooseFirst();keep();render();el('title').tabIndex=-1;el('title').focus();}
btn('press').onclick=e=>{
  if(e.detail>1||won(level(),s.moves))return;const p=level().plates.find(p=>p.id===selected);if(!p||s.moves.some(m=>m.id===p.id))return;
  const next:Move[]=[...s.moves,{id:p.id,turn}];replay(level(),next);s.moves=next;const ok=won(level(),next);
  if(ok)s.album[s.levelId]??=next.map(m=>({...m}));
  // Commit the move and album synchronously; no animation callback owns game state.
  keep();selected=null;message=ok?'Заказ принят. '+level().note:'Напечатано: '+p.title+'.';
  chime(ok);render();const target=ok?(!btn('next').hidden?btn('next'):btn('undo')):(el('plates').querySelector('button:not(:disabled)') as HTMLButtonElement|null)??btn('undo');
  target.focus({preventScroll:true});el('sheet').animate?.([{opacity:.55},{opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:160});
};
btn('rotate').onclick=()=>{const p=level().plates.find(p=>p.id===selected);if(!p)return;turn=p.turns[(p.turns.indexOf(turn)+1)%p.turns.length];message=previewLabel(p,turn,coverage(p.mask,turn));render()};
btn('undo').onclick=()=>{const m=s.moves.at(-1);if(!m)return;s.moves=s.moves.slice(0,-1);selected=m.id;turn=m.turn;message='Последний слой снят.';keep();render();btn('press').focus({preventScroll:true})};
btn('hint').onclick=()=>{const l=level();const mismatch=replay(l,s.moves).findIndex((c,i)=>c!==l.target.join('')[i]);if(mismatch<0)return;const n=l.target.length;message='Сравните строку '+(1+Math.floor(mismatch/n))+', столбец '+(1+mismatch%n)+': нужна '+inks[l.target.join('')[mismatch] as Ink|'.'].label+'. '+l.note;render()};
btn('next').onclick=()=>{const i=levels.indexOf(level());if(i+1<levels.length)openLevel(i+1)};
btn('sound').onclick=()=>{s.muted=!s.muted;keep();chime(false);render()};
btn('pattern').onclick=()=>{s.patterns=!s.patterns;keep();render()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){void audio?.suspend().catch(()=>{});keep()}});
chooseFirst();render();
