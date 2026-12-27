import {inks, type Cell, type Level, type Move} from './core.js';
import {inspectSpot} from './lens.js';
import {miniature, type workshopMotion} from './print.js';
import type {createWorkshopSound} from './sound.js';

type Inspection = {
  level:Level;
  before:Cell[];
  stack:Move[];
  fixed:number;
  remaining:number;
  clue?:number;
};

const el=(id:string)=>document.getElementById(id)!;
const btn=(id:string)=>el(id) as HTMLButtonElement;
const position=(i:number,n:number)=>'Строка '+(1+Math.floor(i/n))+', столбец '+(1+i%n);

function sample(label:string,ink:Cell) {
  const row=document.createElement('div'),swatch=document.createElement('span');
  swatch.className='swatch '+inks[ink].cls;
  swatch.textContent=inks[ink].symbol;
  swatch.setAttribute('aria-hidden','true');
  row.append(swatch,label+' · '+inks[ink].label);
  return row;
}

export function mountLens(sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>,
    update:()=>void,read:()=>Inspection,choose:(move:Move)=>void) {
  const dialog=el('lens') as HTMLDialogElement,board=el('lens-grid');
  const opener=btn('lens-open'),next=btn('lens-next'),choices=el('lens-choices');
  btn('lens-close').onclick=()=>dialog.close();
  dialog.onclose=update;

  function open(at?:number) {
    if(dialog.open)return;
    const {level,before,stack,fixed,remaining,clue}=read();
    const n=level.target.length;
    const goal=level.target.join('').split('') as Cell[];
    const differences=goal.flatMap((ink,i)=>ink===before[i]?[]:[i]);
    let current=at??clue??differences[0]??0;
    board.style.setProperty('--n',String(n));
    const buttons=goal.map((ink,i)=>{
      const b=document.createElement('button');
      b.className='cell '+inks[ink].cls;
      b.textContent=inks[ink].symbol;
      b.setAttribute('aria-label',position(i,n)+'. Образец — '+inks[ink].label+
        (before[i]===ink?'. Совпадает':'. На листе — '+inks[before[i]].label));
      b.onclick=()=>select(i);
      return b;
    });
    board.replaceChildren(...buttons);
    board.onkeydown=e=>{
      if(e.altKey||e.metaKey||e.ctrlKey)return;
      let i=current;
      if(e.key==='ArrowLeft' && i%n>0)i--;
      if(e.key==='ArrowRight' && i%n<n-1)i++;
      if(e.key==='ArrowUp' && i>=n)i-=n;
      if(e.key==='ArrowDown' && i+n<goal.length)i+=n;
      if(!e.key.startsWith('Arrow'))return;
      e.preventDefault();
      if(i!==current)select(i);
    };
    next.onclick=()=>select(differences.find(i=>i>current)??differences[0]);

    function select(index:number,opening=false) {
      current=index;
      buttons.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(i===index));
        b.tabIndex=i===index?0:-1;
      });
      next.hidden=!differences.length || differences.length===1 && differences[0]===index;
      next.textContent=differences.length===1?'Найти отличие →':'Следующее отличие →';
      const {wanted,trail,candidates}=inspectSpot(level,stack,before,index,remaining);
      el('lens-position').textContent=position(index,n);
      el('lens-inks').replaceChildren(sample('Сейчас',before[index]),sample('Нужно',wanted));
      el('lens-trace').textContent=trail.length?'Снизу вверх · '+trail.map(({layer,plate,turn})=>
        (layer<fixed?'Основа':'Слой '+(layer+1-fixed))+' «'+plate.title+'» '+turn*90+'°').join(' → '):'';
      el('lens-action').textContent=wanted===before[index]?
        wanted==='.'?'Здесь нужна чистая бумага. Оставьте клетку открытой.':'Цвет уже совпадает с образцом.':
        wanted==='.'?'Здесь нужна чистая бумага. Отмените ходы до первого следа в этой клетке.':
        !remaining?'Запас слоёв исчерпан. Вернитесь к станку и отмените последний ход.':
        !candidates.length?'Оставшиеся пластины не дадут этот цвет без пятна на белой бумаге. Попробуйте отменить ход.':
        'Примерьте пластину с нужным цветом. Пресс останется поднят.';
      choices.replaceChildren(...candidates.map(({plate,turn,mask,matched,spoiled})=>{
        const b=document.createElement('button'),label=document.createElement('span'),meta=document.createElement('small');
        const name=plate.title+' · '+turn*90+'°';
        label.textContent=name;
        meta.textContent='Совпадёт '+matched+'/'+goal.length+(spoiled?' · Потери '+spoiled:'');
        label.append(meta);
        const icon=miniature(n,goal.map((_,i)=>mask.includes(i)?plate.ink:'.'));
        const arrow=document.createElement('span');
        arrow.setAttribute('aria-hidden','true');
        arrow.textContent='→';
        b.append(icon,label,arrow);
        b.onclick=()=>{
          dialog.close();
          choose({id:plate.id,turn});
        };
        return b;
      }));
      if(opening){
        dialog.showModal();
        dialog.scrollTop=0;
        update();
        motion.hang(board);
      }else motion.layer(buttons[current],false);
      buttons[current].focus({preventScroll:true});
      buttons[current].scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      void sound.play(opening?'inspect':'select',wanted==='.'?undefined:wanted);
    }
    select(current,true);
  }

  opener.onclick=()=>open();
  // On a small screen the caption is also a full-size gateway to enlarged
  // cells. The original grid retains its row-by-row accessible description.
  el('target').onclick=e=>{
    const tile=e.target instanceof Element?e.target.closest('.cell'):null;
    if(!tile)return;
    opener.focus({preventScroll:true});
    open(Array.from(tile.parentElement!.children).indexOf(tile));
  };
}
