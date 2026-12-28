import {inks, replay, type Cell, type Level, type Move} from './core.js';
import {grid} from './print.js';

// A read-only view. Scrubbing through the stack cannot trigger a campaign
// commit, consume a plate or replace the selected pose on the press.
export function showProof(dialog:HTMLDialogElement,level:Level,moves:Move[],fixed:number,flip:(sheet:HTMLElement,back:boolean)=>void,first?:readonly Move[]){
  const node=(id:string)=>document.getElementById(id)!;
  const target=level.target.join('').split('') as Cell[];
  const toggler=node('first-print') as HTMLButtonElement;
  const comparable=!!first?.length&&!fixed;
  toggler.hidden=!comparable;
  toggler.setAttribute('aria-pressed','false');
  let paired=false;
  // A layer index is shared by both sides. Keep the shorter print at its
  // final state while the longer one catches up.
  const end=()=>paired?Math.max(moves.length,first!.length):moves.length;
  const frames=(path:readonly Move[])=>Array.from({length:path.length+1},
    (_,i)=>replay(level,path.slice(0,i)));
  const currentFrames=frames(moves);
  let earlier:Cell[][]|undefined;
  const pair=node('enlarged'),zoom=node('zoom');
  zoom.setAttribute('aria-pressed','false');
  zoom.onclick=()=>zoom.setAttribute('aria-pressed',String(zoom.getAttribute('aria-pressed')!=='true'));
  const left=document.createElement('div'),right=document.createElement('div');
  pair.replaceChildren(left,right);
  const layers=node('layers'),play=node('play-layers') as HTMLButtonElement;
  let timer:number|undefined;
  function stop(){
    clearTimeout(timer);
    timer=undefined;
    play.setAttribute('aria-pressed','false');
    play.textContent='▷ По слоям';
  }
  stop();
  let current=moves.length;
  function show(step:number){
    const caption=(path:readonly Move[],i:number)=>{
      if(!i||!path.length)return 'чистый лист';
      const m=path[Math.min(i,path.length)-1];
      return Math.min(i,path.length)+'/'+path.length+' · '+level.plates.find(p=>p.id===m.id)!.title+' ('+m.turn*90+'°)';
    };
    const reference=paired?(earlier??=frames(first!))[Math.min(step,first!.length)]:target;
    const leftLabel=paired?'Первый оттиск · '+caption(first!,step):'Образец заказа';
    const goal=grid(leftLabel,reference,level.target.length);
    left.replaceChildren(goal,leftLabel);
    const cells=currentFrames[Math.min(step,moves.length)];
    const proof=grid('Ваш оттиск',cells,level.target.length);
    let count=0;
    cells.forEach((c,i)=>{
      const different=c!==reference[i];
      goal.children[i].classList.toggle('clue',different);
      proof.children[i].classList.toggle('clue',different);
      if(different)count++;
    });
    node('differences').textContent=paired?(count?'Различаются клетки — '+count+'. Они отмечены рамкой.':'На этом шаге оттиски совпадают.'):count?'Рамкой отмечены различия. Клеток осталось: '+count+'.':'Все клетки совпадают с образцом.';
    right.replaceChildren(proof,paired?'Сейчас · '+caption(moves,step):step===moves.length?'Ваш оттиск':step===fixed?(fixed?'Основа':'Чистый лист'):'Слой '+(step-fixed));
    for(const [i,b] of Array.from(layers.children).entries())b.setAttribute('aria-pressed',String(i+fixed===step));
    const label=layers.children[step-fixed].getAttribute('aria-label');
    node('layer-description').textContent=label+' · Совпало '+(cells.length-count)+' из '+cells.length;
    if(current!==step)flip(proof,step<current);
    current=step;
  }
  function controls(){
    node('sequence').hidden=end()===fixed;
    layers.replaceChildren();
    for(let i=fixed;i<=end();i++){
      const b=document.createElement('button');
      let label=fixed?'Основа':'Чистый лист';
      if(i>fixed){
        const move=moves[i-1]??first![i-1];
        const plate=level.plates.find(p=>p.id===move.id)!;
        const ink=inks[plate.ink];
        label=(i>moves.length?'Первый оттиск, слой ':'Слой ')+(i-fixed)+' · '+plate.title+' ('+move.turn*90+'°)';
        const swatch=document.createElement('span');
        swatch.className='swatch '+ink.cls;
        swatch.textContent=ink.symbol;
        b.append(String(i-fixed),swatch);
      }else b.textContent=label;
      b.setAttribute('aria-label',label);
      b.title=label;
      b.onclick=()=>{stop();show(i)};
      layers.append(b);
    }
  }
  controls();
  toggler.onclick=()=>{
    if(!comparable)return;
    stop();
    paired=!paired;
    toggler.setAttribute('aria-pressed',String(paired));
    controls();
    show(end());
  };
  // No automatic movement until the player requests a replay. One pending
  // frame at most. Closing, platform pause and a manual seek all stop it.
  function advance(){
    if(!dialog.open||dialog.inert||document.hidden||document.body.inert){stop();return}
    show(current+1);
    if(current===end())stop();
    else timer=window.setTimeout(advance,900);
  }
  play.onclick=()=>{
    if(timer!==undefined){stop();return}
    if(current===end())show(fixed);
    play.setAttribute('aria-pressed','true');
    play.textContent='Ⅱ Пауза';
    timer=window.setTimeout(advance,900);
  };
  show(moves.length);
  dialog.showModal();
  dialog.scrollTop=0;
  return stop;
}
