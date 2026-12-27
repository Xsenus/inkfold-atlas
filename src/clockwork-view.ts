import type {Campaign,Order} from './campaign.js';
import type {Store} from './puzzle-book.js';
import type {createWorkshopSound} from './sound.js';
import {grid,miniature,type workshopMotion} from './print.js';
import {coverage,inks,type Cell} from './core.js';
import {CLOCK_KEY,createClockBook,impression,sections,wheels} from './clockwork.js';

export function mountClock(catalog:Campaign,storage:Store,tab:Store,
    sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>,
    portal:()=>void,visit:(o:Order,entered:()=>void)=>void){
  const el=(id:string)=>document.getElementById('clock-'+id)!;
  const btn=(id:string)=>el(id) as HTMLButtonElement;
  const text=(id:string,s:string)=>el(id).textContent=s;
  const dialog=el('room') as HTMLDialogElement;
  const list=el('list') as HTMLSelectElement;
  const master=document.getElementById('sound')!;
  const main=document.querySelector('main')!;
  const confirm=document.getElementById('switch-order') as HTMLDialogElement;
  const sync=()=>btn('sound').setAttribute('aria-pressed',master.getAttribute('aria-pressed')!);
  btn('sound').append(master.querySelector('svg')!.cloneNode(true));

  let game:ReturnType<typeof createClockBook>;
  let dials:HTMLButtonElement[]=[];
  let warning='';
  const playing=()=>dialog.open&&!confirm.open&&!game.solved;
  const ready=()=>dialog.open&&!main.inert&&!document.body.inert&&!dialog.inert&&!document.hidden&&!confirm.open;
  const key=CLOCK_KEY+'open';
  function remember(value:string){
    try{
      tab.setItem(key,value);
      if(tab.getItem(key)===value)return;
    }catch{/* Keep playing in memory. */}
    warning='Открытая задача может не восстановиться после перезагрузки.';
  }

  const completed=new Set<number>();
  function optionName(i:number){
    const p=game.puzzles[i],best=game.best(i);
    if(best!==null)completed.add(i);
    return (best===null?'':best===p.minimum?'★ ':'✓ ')+(i+1)+' · '+p.level.title;
  }
  function updateScore(){
    list.options[game.index].textContent=optionName(game.index);
    text('score','Собрано '+completed.size+' из '+game.puzzles.length);
  }
  function draw(previous?:readonly number[],back=false){
    const p=game.puzzle,board=game.board,n=p.level.target.length;
    const goal=p.level.target.join(''),cells=impression(p,board);
    const sheet=grid('Ваш оттиск',cells,n);
    let wrong=0;
    cells.forEach((ink,i)=>{
      if(ink===goal[i])return;
      wrong++;
      sheet.children[i].classList.add('clock-miss');
    });
    el('sheet').replaceChildren(sheet);
    if(previous)motion.layer(sheet,back);
    const whole=p.section?board[0]:0;
    const parts=wheels(p),solved=game.solved;
    parts.forEach((plate,i)=>{
      const dial=dials[i];
      dial.classList.remove('clock-tip');
      dial.disabled=solved;
      if(previous&&previous[i]===board[i])return;
      const turn=plate?plate.turns[board[i]]:whole;
      const label=plate?.title??'Весь лист';
      let icon:SVGSVGElement|HTMLSpanElement;
      if(plate){
        const pixels:Cell[]=Array(n*n).fill('.');
        for(const cell of coverage(plate.mask,plate.turns[board[i]]))pixels[cell]=plate.ink;
        icon=miniature(n,pixels);
      }else{
        icon=document.createElement('span');
        icon.className='clock-arrow';
        icon.textContent='↑';
        icon.style.transform='rotate('+turn*90+'deg)';
      }
      const ring=document.createElement('span');
      ring.className='clock-hub';
      ring.setAttribute('aria-hidden','true');
      ring.append(icon);
      const desc=document.createElement('span');
      desc.textContent=label;
      const info=document.createElement('small');
      const linked=p.section===2&&i+1<parts.length;
      info.textContent=turn*90+'°'+(linked?' · связь с № '+(i+2):'');
      desc.append(info);
      dial.replaceChildren(ring,desc);
      dial.setAttribute('aria-label','Колесо '+(i+1)+'. '+label+', '+turn*90+'°'+
        (plate?', '+inks[plate.ink].label:'')+(linked?'. Повернёт назад колесо '+(i+2):''));
      if(previous){
        const from=plate?plate.turns[previous[i]]:previous[i];
        const delta=(turn-from+4)%4;
        // Backward travel through a two-stop escapement is still half a turn.
        const driven=board.findIndex((x,j)=>x!==previous[j]);
        const forward=(driven===i)!==back;
        motion.spin(ring,-(forward?delta:delta-4)*90,0);
      }
    });
    const hand=el('hand'),angle=game.moves%12*30;
    hand.style.transform='rotate('+angle+'deg)';
    if(previous){
      const sign=back?-1:1;
      motion.spin(hand,angle-sign*30,angle);
      motion.spin(el('brass-left'),-sign*30,0);
      motion.spin(el('brass-right'),sign*30,0);
    }
    const best=game.best(game.index);
    text('steps','Ходы '+game.moves);
    text('min','Минимум '+p.minimum);
    text('best','Рекорд '+(best??'—'));
    text('live',solved?(game.moves===p.minimum?'★ Точно в минимум!':'Оттиск готов!'):
      'Не совпало клеток — '+wrong+'. Ищите уголки на оттиске.');
    btn('undo').disabled=!game.canUndo;
    btn('redo').disabled=!game.canRedo;
    btn('reset').disabled=!game.canUndo&&!game.canRedo;
    btn('hint').hidden=solved;
    btn('next').hidden=!solved;
    text('next',game.index===game.puzzles.length-1?'К началу':'Дальше →');
    dialog.classList.toggle('clock-done',solved);
    if(!previous||solved)updateScore();
    if(solved){
      if(previous){
        motion.illuminate(sheet);
        btn('next').focus();
      }
    }
    text('warning',game.notice||warning);
    portal();
  }
  function turn(i:number){
    if(!ready()||game.solved)return;
    const previous=game.board;
    if(!game.play({at:i}))return;
    draw(previous);
    const ink=wheels(game.puzzle)[i]?.ink??'B';
    void sound.play(game.solved?'win':'detent',ink);
  }
  function select(i:number,keepPicker=false){
    if(!dialog.open||!game.select(i))return;
    motion.cancel();
    const p=game.puzzle;
    list.value=String(i);
    text('act',(i+1)+' / '+game.puzzles.length+' · '+sections[p.section]);
    text('title',p.level.title);
    text('order','Открыть заказ № '+p.order+' →');
    text('rule',[
      'Нажимайте на колёса, чтобы повернуть пластины. Повторите образец.',
      'Первое колесо поворачивает весь лист. Остальные меняют угол одной пластины.',
      'Первое колесо вращает лист. Каждое колесо также сдвигает следующее на один шаг назад.'
    ][p.section]);
    btn('prev').disabled=!i;
    btn('forward').disabled=i===game.puzzles.length-1;
    el('goal').replaceChildren(grid('Образец',[...p.level.target.join('')] as Cell[],p.level.target.length));
    (el('stack') as HTMLDetailsElement).open=false;
    el('layers').replaceChildren(...p.layers.map(id=>{
      const plate=p.level.plates.find(q=>q.id===id)!;
      const line=document.createElement('li');
      line.textContent=plate.title+' · '+inks[plate.ink].label+' · '+plate.turns.map(t=>t*90+'°').join(' / ');
      return line;
    }));
    dials=wheels(p).map((_,j)=>{
      const b=document.createElement('button');
      b.onclick=()=>turn(j);
      return b;
    });
    el('wheels').replaceChildren(...dials);
    draw();
    motion.unfold(dials);
    dialog.scrollTop=0;
    // A closed native picker fires change on every arrow press.
    if(!keepPicker)el('title').focus({preventScroll:true});
  }
  function navigate(i:number,keepPicker=false){
    if(!ready())return;
    select(i,keepPicker);
    void sound.play('page');
  }
  function rewind(undo:boolean){
    if(!ready())return;
    const previous=game.board;
    if(!(undo?game.undo():game.redo()))return;
    draw(previous,undo);
    if(!game.solved&&btn(undo?'undo':'redo').disabled)btn(undo?'redo':'undo').focus();
    void sound.play(undo?'undo':game.solved?'win':'detent');
  }
  list.onchange=()=>navigate(Number(list.value),true);
  btn('forward').onclick=()=>navigate(game.index+1);
  btn('prev').onclick=()=>navigate(game.index-1);
  btn('next').onclick=()=>navigate((game.index+1)%game.puzzles.length);
  btn('undo').onclick=()=>rewind(true);
  btn('redo').onclick=()=>rewind(false);
  btn('reset').onclick=()=>{
    if(!ready()||!game.reset())return;
    motion.cancel();
    draw();
    dials[0].focus();
    void sound.play('undo');
  };
  btn('hint').onclick=()=>{
    if(!ready()||game.solved)return;
    const hint=game.hint();
    if(!hint)return;
    const b=dials[hint.at];
    b.classList.add('clock-tip');
    b.focus();
    text('live','Нажмите колесо № '+(hint.at+1)+' «'+(wheels(game.puzzle)[hint.at]?.title??'Весь лист')+'».');
    void sound.play('hint');
  };
  function launch(resume=false){
    if(dialog.open||main.inert||document.body.inert||document.querySelector('dialog[open]'))return;
    game??=createClockBook(catalog,storage,tab);
    completed.clear();
    list.replaceChildren(...game.puzzles.map((_,i)=>new Option(optionName(i),String(i))));
    sync();
    dialog.showModal();
    remember('play');
    select(game.index);
    if(!resume)void sound.play('binding');
  }
  btn('sound').onclick=()=>{if(ready()){master.click();sync()}};
  btn('open').onclick=()=>launch();
  btn('order').onclick=()=>{if(ready())visit(catalog.orders[game.puzzle.order-1],()=>dialog.close())};
  btn('close').onclick=()=>{if(ready()){motion.cancel();dialog.close()}};
  dialog.oncancel=()=>motion.cancel();
  dialog.onclose=()=>{
    if(dialog.open)return;
    remember('');
    if(document.activeElement===document.body||dialog.contains(document.activeElement))btn('open').focus();
    portal();
  };
  dialog.onkeydown=e=>{if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault()};
  return {playing,resume(){
    try{if(tab.getItem(key)!=='play')return false}catch{return false}
    launch(true);
    return dialog.open;
  }};
}
