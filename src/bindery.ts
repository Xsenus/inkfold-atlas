import {BINDING_KEY,bindingChapters,createBindingBook} from './binding.js';
import {bookplate} from './bookplates.js';
import type {Campaign} from './campaign.js';
import type {Store} from './puzzle-book.js';
import {coverage,inks,replay,type Cell} from './core.js';
import {grid,miniature,type workshopMotion} from './print.js';
import type {createWorkshopSound} from './sound.js';

const pad=(i:number)=>String(i+1).padStart(2,'0');

export function mountBinding(catalog:Campaign,storage:Store,tab:Store,
  sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>,portal:()=>void){
  const get=(id:string)=>document.getElementById('binding-'+id)!;
  const btn=(id:string)=>get(id) as HTMLButtonElement;
  const text=(id:string,t:string)=>{get(id).textContent=t};
  const dialog=document.getElementById('binding') as HTMLDialogElement;
  const stack=get('stack'),proof=get('proof'),goal=get('goal'),play=get('play'),next=btn('next');
  const audio=btn('sound'),master=document.getElementById('sound')!;
  audio.append(master.querySelector('svg')!.cloneNode(true));
  const sync=()=>audio.setAttribute('aria-pressed',master.getAttribute('aria-pressed')!);
  audio.onclick=()=>{master.click();sync()};
  const key=BINDING_KEY+'open';
  let game:ReturnType<typeof createBindingBook>;
  let chapter=0,selection=-1,warning='';
  let before:Cell[]=[];
  let slots:HTMLButtonElement[]=[],swaps:HTMLButtonElement[]=[];
  let drag:{id:number;slot:number;start:number;dy:number;step:number}|undefined;
  let ignoreClick=false;
  const playing=()=>dialog.open&&!play.hidden&&!game.solved;
  const allowed=()=>playing()&&!dialog.inert&&!document.hidden;
  function remember(value:string){
    try{tab.setItem(key,value)}catch{warning='Не удалось запомнить открытое окно.'}
  }
  function status(){
    text('tally',game.count()+' / '+game.puzzles.length);
    text('notice',game.notice||warning);
    portal();
  }
  function cancel(){
    if(!drag)return;
    const slot=slots[drag.slot],id=drag.id;
    drag=undefined;
    slot.style.removeProperty('transform');
    slot.classList.remove('lifted');
    stack.querySelector('.receiving')?.classList.remove('receiving');
    if(slot.hasPointerCapture(id))slot.releasePointerCapture(id);
    ignoreClick=true;
  }
  function show(board:boolean){
    cancel();
    motion.cancel();
    play.hidden=!board;
    get('list').hidden=board;
    btn('back').hidden=!board;
    remember(board?'play':'');
    dialog.scrollTop=0;
  }
  function gallery(page:number,focus=false){
    show(false);
    chapter=page;
    text('part','Глава '+(chapter+1)+' из '+bindingChapters.length);
    text('chapter',bindingChapters[chapter]);
    btn('prev').disabled=!chapter;
    btn('more').disabled=chapter===bindingChapters.length-1;
    const cards=game.puzzles.slice(page*6,page*6+6).map((p,k)=>{
      const i=page*6+k,record=game.best(i);
      const card=document.createElement('button');
      card.id=p.id;
      if(record!==null)card.dataset.seal=record===p.minimum?'★':'✓';
      const art=document.createElement('span'),name=document.createElement('strong'),info=document.createElement('span');
      art.className='bookplate';
      art.innerHTML=bookplate(catalog,p.level);
      name.textContent=pad(i)+' · '+p.title;
      info.textContent=record===null?(game.started(i)?'Продолжить':'Слоёв '+p.layers.length)+' · Мин. '+p.minimum:
        record===p.minimum?'★ Минимум · '+record:'✓ Рекорд '+record+' · Мин. '+p.minimum;
      card.append(art,name,info);
      card.onclick=()=>{open(i);void sound.play('binding')};
      return card;
    });
    get('cards').replaceChildren(...cards);
    status();
    if(focus)cards[game.index%6].focus();
    motion.unfold(cards);
  }
  function plate(position:number){
    const p=game.puzzle,m=p.layers[game.board[position]];
    return p.level.plates.find(layer=>layer.id===m.id)!;
  }
  function imprint(order:readonly number[]){
    const p=game.puzzle;
    return replay(p.level,order.map(i=>p.layers[i]));
  }
  function mark(cells:number[]){
    for(const view of [proof,goal])Array.from(view.firstElementChild!.children).forEach((el,i)=>{
      el.classList.toggle('clue',cells.includes(i));
    });
  }
  function clear(){
    if(selection>=0)slots[selection].setAttribute('aria-pressed','false');
    selection=-1;
    stack.querySelector('.guided')?.classList.remove('guided');
    mark([]);
  }
  function inspect(i:number,playSound:boolean){
    if(!allowed())return;
    cancel();
    if(Math.abs(selection-i)===1&&selection>=0){
      move(Math.min(i,selection),'play',selection);
      return;
    }
    const hide=selection===i;
    clear();
    if(hide){text('live','');return}
    selection=i;
    const p=plate(i),points=coverage(p.mask,game.puzzle.layers[game.board[i]].turn);
    slots[i].setAttribute('aria-pressed','true');
    mark(points);
    const n=game.puzzle.level.target.length;
    text('live','«'+p.title+'» · '+points.map(j=>Math.floor(j/n+1)+'×'+(j%n+1)).join(', ')+'. Выберите соседний слой.');
    if(playSound)void sound.play('leaf',p.ink);
  }
  function hint(){
    if(!allowed())return;
    cancel();
    const swap=game.hint();
    if(!swap)return;
    clear();
    const i=swap.at,order=[...game.board];
    [order[i],order[i+1]]=[order[i+1],order[i]];
    const changed=imprint(order).flatMap((c,j)=>c!==before[j]?[j]:[]);
    mark(changed);
    const button=swaps[i];
    button.classList.add('guided');
    text('live','Поднимите слой '+(i+1)+' на место '+(i+2)+'. '+
      (changed.length?'Смотрите клетки в рамках.':'Оттиск пока не изменится.'));
    button.focus();
    void sound.play('hint');
  }
  function populate(i:number){
    const slot=slots[i],p=plate(i),ink=inks[p.ink],n=game.puzzle.level.target.length;
    const indices=coverage(p.mask,game.puzzle.layers[game.board[i]].turn);
    const label=document.createElement('span'),rank=document.createElement('small'),mark=document.createElement('b');
    rank.textContent=String(i+1);
    label.textContent=p.title;
    mark.textContent=ink.symbol;
    mark.className='swatch '+ink.cls;
    const picture=miniature(n,Array.from({length:n*n},(_,j)=>indices.includes(j)?p.ink:'.'));
    const grip=document.createElement('span');
    grip.className='bind-grip';
    grip.append(rank,picture);
    label.className='bind-title';
    slot.replaceChildren(grip,label,mark);
    slot.setAttribute('aria-label','Слой '+(i+1)+', '+p.title+', '+ink.label);
    slot.setAttribute('aria-pressed','false');
  }
  function render(at?:number){
    const p=game.puzzle,done=game.solved,best=game.best(game.index);
    const result=imprint(game.board);
    const target=p.level.target.join('');
    const view=grid('Оттиск',result,p.level.target.length);
    const changed:Element[]=[];
    let matches=0;
    result.forEach((c,i)=>{
      if(c===target[i])matches++;
      else view.children[i].classList.add('different');
      if(c!==before[i])changed.push(view.children[i]);
    });
    before=result;
    proof.replaceChildren(view);
    slots.forEach((slot,i)=>{
      if(at===undefined||at===i||at+1===i)populate(i);
      slot.disabled=done;
    });
    swaps.forEach((b,i)=>{
      b.disabled=done;
      b.setAttribute('aria-label','Поменять местами «'+plate(i+1).title+'» и «'+plate(i).title+'»');
    });
    text('score','Совпало '+matches+'/'+result.length);
    text('steps','Ходы '+game.moves);
    text('min','Минимум '+p.minimum);
    text('best',best===null?'':(best===p.minimum?'★ ':'')+'Рекорд '+best);
    btn('undo').disabled=!game.canUndo;
    btn('redo').disabled=!game.canRedo;
    btn('reset').disabled=!game.canUndo&&!game.canRedo;
    btn('hint').hidden=done;
    next.hidden=!done;
    next.textContent=game.index===game.puzzles.length-1?'К главам':'Далее →';
    play.classList.toggle('complete',done);
    get('ribbon').hidden=!done;
    if(done)text('ribbon',game.moves===p.minimum?'★':'✓');
    text('live',done?(game.moves===p.minimum?'★ Идеальный переплёт!':'Рисунок восстановлен!'):
      at!==undefined&&!changed.length?'Порядок изменился. Оттиск пока тот же.':'');
    if(done||at===undefined)status();
    else{text('notice',game.notice||warning);portal()}
    return changed;
  }
  function move(at:number,action:'undo'|'redo'|'play',from=action==='undo'?at+1:at,dy=0){
    cancel();
    const up=from===at,to=up?at+1:at;
    const ink=plate(from).ink;
    if(!(action==='play'?allowed()&&game.play({at}):game[action]()))return;
    clear();
    const changed=render(at);
    const distance=slots[from].offsetTop-slots[to].offsetTop;
    motion.exchange(slots[to],slots[from],distance,changed,game.solved?get('live'):null,dy);
    void sound.play(game.solved?'bound':'swap',ink,up?'up':'down');
    if(game.solved)next.focus();
    else if(action==='play'&&slots.includes(document.activeElement as HTMLButtonElement))slots[to].focus();
    else if(action!=='play'&&btn(action).disabled)btn(action==='undo'?'redo':'undo').focus();
  }
  function track(e:PointerEvent){
    if(!drag||drag.id!==e.pointerId)return;
    const {slot,start,step}=drag;
    const delta=e.clientY-start;
    if(Math.abs(delta)>5)ignoreClick=true;
    drag.dy=Math.min(slot?step:0,Math.max(slot<slots.length-1?-step:0,delta));
    if(motion.enabled())slots[slot].style.transform='translateY('+drag.dy+'px)';
    const target=Math.abs(drag.dy)>=step*.42?slot-Math.sign(drag.dy):-1;
    slots.forEach((b,i)=>b.classList.toggle('receiving',i===target));
  }
  function layer(i:number){
    const slot=document.createElement('button');
    slot.className='leaf';
    let grabbed=false;
    slot.onclick=e=>{if(!e.detail||!ignoreClick)inspect(i,!e.detail||!grabbed)};
    slot.onkeydown=e=>{
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
      e.preventDefault();
      const j=i+(e.key==='ArrowUp'?1:-1);
      if(!e.repeat&&slots[j]&&allowed())move(Math.min(i,j),'play',i);
    };
    slot.onpointerdown=e=>{
      if(drag||!allowed()||e.button!==0||!e.isPrimary)return;
      ignoreClick=false;
      grabbed=false;
      // A touch on the label belongs to native scrolling. Its click, if the
      // browser recognises a tap instead, still inspects or selects a pair.
      if(e.pointerType==='touch'&&!(e.target instanceof Element&&e.target.closest('.bind-grip')))return;
      motion.cancel();
      try{slot.setPointerCapture(e.pointerId)}catch{return}
      grabbed=true;
      drag={id:e.pointerId,start:e.clientY,dy:0,slot:i,step:slots[0].offsetTop-slots[1].offsetTop};
      slot.classList.add('lifted');
      void sound.play('leaf',plate(i).ink);
    };
    slot.onpointermove=track;
    slot.onpointerup=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      track(e);
      const {dy,step}=drag,tap=!ignoreClick;
      cancel();
      ignoreClick=!tap;
      if(allowed()&&Math.abs(dy)>=step*.42)move(dy<0?i:i-1,'play',i,dy);
      else if(dy)motion.returnStrip([slot],'translateY('+dy+'px)');
    };
    slot.onpointercancel=slot.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel()};
    return slot;
  }
  function open(i:number){
    show(true);
    game.select(i);
    const p=game.puzzle,n=p.layers.length;
    selection=-1;
    text('number','Лист '+pad(i)+' · Заказ '+p.order);
    text('name',p.title);
    text('brief',p.brief);
    get('scene').innerHTML=bookplate(catalog,p.level);
    goal.replaceChildren(grid('Образец',[...p.level.target.join('')] as Cell[],p.level.target.length));
    slots=p.layers.map((_,i)=>layer(i));
    swaps=slots.slice(1).map((_,i)=>{
      const b=document.createElement('button');
      b.className='exchange';
      b.textContent='⇅';
      b.onclick=()=>move(i,'play');
      b.style.top=((n-i-1)*100/n)+'%';
      return b;
    });
    stack.replaceChildren(...slots.slice().reverse(),...swaps.slice().reverse());
    render();
    get('name').focus({preventScroll:true});
    motion.hang(play);
  }
  btn('undo').onclick=()=>{if(game.last)move(game.last.at,'undo')};
  btn('redo').onclick=()=>{if(game.nextRedo)move(game.nextRedo.at,'redo')};
  btn('reset').onclick=()=>{
    cancel();
    if(game.reset()){
      clear();
      render();
      motion.hang(play);
      void sound.play('page');
      slots.at(-1)!.focus();
    }
  };
  btn('hint').onclick=hint;
  next.onclick=()=>{
    if(game.index+1<game.puzzles.length)open(game.index+1);
    else gallery(Math.floor(game.index/6),true);
    void sound.play('page');
  };
  btn('back').onclick=()=>{gallery(Math.floor(game.index/6),true);void sound.play('page')};
  btn('prev').onclick=()=>{gallery(chapter-1);if(!chapter)btn('more').focus();void sound.play('page')};
  btn('more').onclick=()=>{gallery(chapter+1);if(btn('more').disabled)btn('prev').focus();void sound.play('page')};
  dialog.onkeydown=e=>{if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault()};
  document.addEventListener('visibilitychange',cancel);
  window.addEventListener('xsen-channel-pause',cancel);
  window.addEventListener('pagehide',cancel);
  window.addEventListener('blur',cancel);
  window.addEventListener('resize',cancel);
  dialog.addEventListener('scroll',cancel,{passive:true});
  function launch(resume=false){
    game??=createBindingBook(catalog,storage,tab);
    sync();
    dialog.showModal();
    if(resume)open(game.index);
    else{
      gallery(Math.floor(game.index/6));
      btn('sound').focus({preventScroll:true});
      void sound.play('binding');
    }
  }
  btn('open').onclick=()=>launch();
  btn('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if(dialog.open)return;
    cancel();
    motion.cancel();
    remember('');
    get('cards').replaceChildren();
    get('scene').replaceChildren();
    stack.replaceChildren();
    slots=[];
    swaps=[];
    portal();
  };
  return {playing,cancel,resume(){
    let saved;
    try{saved=tab.getItem(key)}catch{return false}
    if(saved!=='play')return false;
    launch(true);
    return true;
  }};
}
