import {inks, replay, type Cell, type Level, type Move} from './core.js';
import {grid} from './print.js';

// A read-only view. Scrubbing through the stack cannot trigger a campaign
// commit, consume a plate or replace the selected pose on the press.
export function showProof(dialog:HTMLDialogElement,level:Level,moves:Move[],fixed:number,flip:(sheet:HTMLElement,back:boolean)=>void){
  const node=(id:string)=>document.getElementById(id)!;
  const target=level.target.join('').split('') as Cell[];
  const goal=grid('Образец заказа',target,level.target.length);
  const pair=node('enlarged'),zoom=node('zoom');
  zoom.setAttribute('aria-pressed','false');
  zoom.onclick=()=>zoom.setAttribute('aria-pressed',String(zoom.getAttribute('aria-pressed')!=='true'));
  const left=document.createElement('div'),right=document.createElement('div');
  left.append(goal,'Образец заказа');
  pair.replaceChildren(left,right);
  const layers=node('layers');
  node('sequence').hidden=moves.length===fixed;
  let current=moves.length;
  function show(step:number){
    const cells=replay(level,moves.slice(0,step));
    const proof=grid('Ваш оттиск',cells,level.target.length);
    let count=0;
    cells.forEach((c,i)=>{
      const different=c!==target[i];
      goal.children[i].classList.toggle('clue',different);
      proof.children[i].classList.toggle('clue',different);
      if(different)count++;
    });
    node('differences').textContent=count?'Рамкой отмечены различия. Клеток осталось: '+count+'.':'Все клетки совпадают с образцом.';
    right.replaceChildren(proof,step===moves.length?'Ваш оттиск':step===fixed?(fixed?'Основа':'Чистый лист'):'Слой '+(step-fixed));
    for(const [i,b] of Array.from(layers.children).entries())b.setAttribute('aria-pressed',String(i+fixed===step));
    const label=layers.children[step-fixed].getAttribute('aria-label');
    node('layer-description').textContent=label+' · Совпало '+(cells.length-count)+' из '+cells.length;
    if(current!==step)flip(proof,step<current);
    current=step;
  }
  layers.replaceChildren();
  for(let i=fixed;i<=moves.length;i++){
    const b=document.createElement('button');
    let label=fixed?'Основа':'Чистый лист';
    if(i>fixed){
      const move=moves[i-1];
      const plate=level.plates.find(p=>p.id===move.id)!;
      const ink=inks[plate.ink];
      label='Слой '+(i-fixed)+' · '+plate.title+' ('+move.turn*90+'°)';
      const swatch=document.createElement('span');
      swatch.className='swatch '+ink.cls;
      swatch.textContent=ink.symbol;
      b.append(String(i-fixed),swatch);
    }else b.textContent=label;
    b.setAttribute('aria-label',label);
    b.title=label;
    b.onclick=()=>show(i);
    layers.append(b);
  }
  show(moves.length);
  dialog.showModal();
  dialog.scrollTop=0;
}
