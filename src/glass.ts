import {createGlassBook,GLASS_KEY} from './glass-book.js';
import {glassChapters,rosettes,type Spin} from './rosettes.js';
import {roseArt,hub,rim} from './rose-art.js';
import type {Store} from './puzzle-book.js';
import type {createWorkshopSound} from './sound.js';
import type {workshopMotion} from './print.js';

const pad=(num:number)=>String(num).padStart(2,'0');
const colours=['B','O','K'] as const;

export function mountGlass(storage:Store,tab:Store,sound:ReturnType<typeof createWorkshopSound>,
    motion:ReturnType<typeof workshopMotion>,portal:()=>void){
  const get=(id:string)=>document.getElementById('glass-'+id)!;
  const text=(id:string,t:string)=>{get(id).textContent=t};
  const btn=(id:string)=>get(id) as HTMLButtonElement;
  const dialog=document.getElementById('glass') as HTMLDialogElement;
  const rose=document.getElementById('rose')!;
  const list=get('list'),player=get('play'),choice=get('choice');
  const left=btn('left'),right=btn('right'),next=btn('next');
  const audio=btn('sound'),master=document.getElementById('sound')!;
  audio.append(master.querySelector('svg')!.cloneNode(true));
  const sync=()=>audio.setAttribute('aria-pressed',master.getAttribute('aria-pressed')!);
  audio.onclick=()=>{master.click();sync()};
  const key=GLASS_KEY+'open';
  let game:ReturnType<typeof createGlassBook>;
  let page=0,ring=0,warning='';
  let tracks:SVGElement[]=[];
  let drag:{id:number;angle:number;sweep:number;delta:number;cx:number;cy:number}|undefined;
  const playing=()=>dialog.open&&!player.hidden&&!game.solved;
  const canPlay=()=>playing()&&!dialog.inert&&!document.body.inert&&!document.hidden;
  function remember(value:string){
    try{tab.setItem(key,value)}catch{warning='Не удалось запомнить открытое окно.'}
  }
  function status(){
    text('notice',game.notice||warning);
    text('tally',game.count()+' / '+rosettes.length);
    portal();
  }
  function show(board:boolean){
    player.hidden=!board;
    list.hidden=board;
    btn('back').hidden=!board;
    dialog.scrollTop=0;
    remember(board?'play':'');
  }
  function gallery(chapter:number,focus=false){
    cancel();
    motion.cancel();
    page=chapter;
    show(false);
    text('chapter',pad(page+1)+' · '+glassChapters[page]);
    const focused=document.activeElement;
    const previous=btn('prev'),more=btn('more');
    previous.disabled=page===0;
    more.disabled=page===glassChapters.length-1;
    const cards=rosettes.slice(page*6,page*6+6).map((level,j)=>{
      const i=page*6+j,b=document.createElement('button'),picture=document.createElement('img');
      b.id='rose-'+(i+1);
      picture.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(roseArt(i,true));
      picture.alt='';
      const title=document.createElement('span'),note=document.createElement('small');
      const best=game.best(i);
      title.textContent=pad(i+1)+' · '+level.title;
      note.textContent=best!==null?((best===level.minimum?'★ ':'✓ ')+'Рекорд '+best):
        game.started(i)?'Продолжить':'Минимум '+level.minimum;
      b.classList.toggle('lit',best!==null);
      b.append(picture,title,note);
      b.onclick=()=>{open(i);void sound.play('unfold')};
      return b;
    });
    get('cards').replaceChildren(...cards);
    rose.replaceChildren();
    tracks=[];
    if(focus)cards[game.index%6].focus();
    else if(previous.disabled&&focused===previous)more.focus();
    else if(more.disabled&&focused===more)previous.focus();
    motion.unfold(cards);
    status();
  }
  const increment=()=>360/game.puzzle.sectors;
  function position(delta=0){
    game.board.forEach((value,i)=>{
      const turn=value*increment()+game.puzzle.links[ring][i]*delta;
      tracks[i].style.transform='rotate('+turn+'deg)';
      tracks[i].querySelector('text')!.style.transform='rotate('+(-turn)+'deg)';
    });
  }
  function cancel(){
    if(!drag)return;
    const id=drag.id;
    drag=undefined;
    if(rose.hasPointerCapture(id))rose.releasePointerCapture(id);
    position();
  }
  function select(n:number){
    ring=n;
    const links=game.puzzle.links[ring], size=(rim-hub)/links.length;
    for(const [i,circle] of Array.from(rose.querySelectorAll('.rose-guide circle')).entries())
      circle.setAttribute('r',String(hub+(ring+i)*size));
    const pieces=links.flatMap((k,i)=>i!==ring&&k?
      ['№'+(i+1)+(k===1?' вместе':' навстречу')]:[]);
    text('link',game.solved?'':'Кольцо '+(ring+1)+(pieces.length?' · '+pieces.join(', '):' · свободное'));
    for(let i=0;i<links.length;i++){
      choice.children[i].setAttribute('aria-pressed',String(ring===i));
      tracks[i].classList.toggle('chosen',ring===i);
    }
    left.classList.remove('guided');
    right.classList.remove('guided');
    if(!game.solved)text('result','');
  }
  function update(){
    const p=game.puzzle,done=game.solved;
    position();
    select(ring);
    const labels=game.board.map((x,i)=>{
      const step=x>p.sectors/2?p.sectors-x:x;
      const where=x===0?'наверху':step+' сект. '+(x>p.sectors/2?'слева':'справа');
      const label='Кольцо '+(i+1)+', '+where;
      const b=choice.children[i] as HTMLButtonElement;
      b.disabled=done;
      b.classList.toggle('aligned',x===0);
      b.textContent=(i+1)+(x===0?' ✓':'');
      b.setAttribute('aria-label',label);
      tracks[i].classList.toggle('aligned',x===0);
      return label;
    });
    rose.setAttribute('aria-label',labels.join('. '));
    rose.classList.toggle('lit',done);
    text('moves','Ходы '+game.moves+'  /  минимум '+p.minimum);
    left.disabled=right.disabled=btn('hint').disabled=done;
    btn('undo').disabled=!game.canUndo;
    btn('redo').disabled=!game.canRedo;
    btn('reset').disabled=!(game.canUndo||game.canRedo);
    next.hidden=!done;
    next.textContent=game.index===rosettes.length-1?'К витражам →':'Следующий витраж →';
    if(done)text('result',game.moves===p.minimum?'★ Витраж сияет! Минимум ходов.':'✓ Витраж собран! Рекорд '+game.best(game.index)+'.');
    status();
  }
  function open(i:number){
    cancel();
    if(!game.select(i))return;
    show(true);
    get('cards').replaceChildren();
    const p=game.puzzle;
    text('id','Витраж '+pad(i+1));
    text('name',p.title);
    text('brief',p.brief);
    // Only local numeric geometry and fixed, authored SVG paths enter the SVG.
    const doc=new DOMParser().parseFromString(roseArt(i),'image/svg+xml');
    rose.replaceChildren(document.importNode(doc.documentElement,true));
    tracks=Array.from(rose.querySelectorAll<SVGElement>('.rose-track'));
    choice.replaceChildren(...p.start.map((_,j)=>{
      const b=document.createElement('button');
      b.id='ring-'+(j+1);
      b.onclick=()=>{if(canPlay()){cancel();select(j);void sound.play('select',colours[j%3])}};
      return b;
    }));
    ring=Math.max(0,game.board.findIndex(x=>x!==0));
    update();
    motion.hang(rose);
    rose.focus({preventScroll:true});
  }
  function turn(move:Spin,mode:'play'|'undo'|'redo'='play',delta=0){
    if(!dialog.open||dialog.inert||player.hidden||document.hidden||document.body.inert)return;
    cancel();
    const before=game.board;
    if(!(mode==='play'?game.play(move):mode==='undo'?game.undo():game.redo()))return;
    ring=move.ring;
    motion.cancel();
    update();
    const after=game.board;
    const direction=mode==='undo'?-move.dir:move.dir;
    game.puzzle.links[ring].forEach((k,i)=>{
      if(!k)return;
      const end=after[i]*increment();
      const start=end+k*(delta-direction*increment());
      motion.spin(tracks[i],start,end);
      motion.spin(tracks[i].querySelector('text')!,-start,-end);
    });
    const aligned=after.some((v,i)=>!v&&before[i]);
    if(game.solved){
      motion.illuminate(rose);
      next.focus({preventScroll:true});
      next.scrollIntoView({block:'nearest'});
    }else if(document.activeElement===document.body||document.activeElement===dialog)
      rose.focus({preventScroll:true});
    void sound.play(game.solved?'illuminate':aligned?'align':'glass',colours[ring%3],direction===1?'right':'left');
  }
  left.onclick=()=>turn({ring,dir:-1});
  right.onclick=()=>turn({ring,dir:1});
  btn('undo').onclick=()=>{const m=game.last;if(m)turn(m,'undo')};
  btn('redo').onclick=()=>{const m=game.nextRedo;if(m)turn(m,'redo')};
  btn('hint').onclick=()=>{
    if(!canPlay())return;
    cancel();
    const m=game.hint();
    if(!m)return;
    select(m.ring);
    (m.dir===1?right:left).classList.add('guided');
    text('result','Кольцо '+(ring+1)+' · один шаг '+(m.dir===1?'по часовой стрелке':'против часовой стрелки'));
    void sound.play('hint');
  };
  btn('reset').onclick=()=>{
    cancel();
    game.reset();
    open(game.index);
    void sound.play('restore');
  };
  next.onclick=()=>{
    if(game.index+1===rosettes.length)gallery(glassChapters.length-1,true);
    else open(game.index+1);
    void sound.play('page');
  };
  btn('back').onclick=()=>{gallery(Math.floor(game.index/6),true);void sound.play('page')};
  btn('prev').onclick=()=>{gallery(page-1);void sound.play('page')};
  btn('more').onclick=()=>{gallery(page+1);void sound.play('page')};
  dialog.onkeydown=e=>{
    if(!canPlay()||e.altKey||e.metaKey||e.ctrlKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    if(e.repeat)return;
    cancel();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')turn({ring,dir:e.key==='ArrowLeft'?-1:1});
    else{
      const n=tracks.length;
      select((ring+(e.key==='ArrowUp'?-1:1)+n)%n);
      (choice.children[ring] as HTMLButtonElement).focus();
    }
  };
  rose.onpointerdown=e=>{
    if(!canPlay()||drag||e.button!==0||!e.isPrimary)return;
    const r=rose.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
    const dx=e.clientX-cx,dy=e.clientY-cy,radius=Math.hypot(dx,dy)*468/r.width;
    if(radius<hub||radius>=rim)return;
    motion.cancel();
    select(Math.floor((radius-hub)*tracks.length/(rim-hub)));
    rose.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,angle:Math.atan2(dy,dx),sweep:0,delta:0,cx,cy};
  };
  function trace(e:PointerEvent){
    if(!drag||drag.id!==e.pointerId)return;
    // Integrate the arc between consecutive samples. Clamp only the visible
    // rotation so reversing a long swipe retraces the entire gesture.
    const samples=e.getCoalescedEvents?.()??[];
    for(const point of samples.length?samples:[e]){
      const dx=point.clientX-drag.cx,dy=point.clientY-drag.cy;
      if(Math.hypot(dx,dy)<rose.clientWidth*.09){cancel();return}
      const angle=Math.atan2(dy,dx),change=angle-drag.angle;
      drag.sweep+=Math.atan2(Math.sin(change),Math.cos(change))*180/Math.PI;
      drag.angle=angle;
    }
    const step=increment();
    drag.delta=Math.max(-step,Math.min(step,drag.sweep));
    position(drag.delta);
  }
  rose.onpointermove=trace;
  rose.onpointerup=e=>{
    trace(e);
    if(!drag||drag.id!==e.pointerId)return;
    const delta=drag.delta;
    cancel();
    if(canPlay()&&Math.abs(delta)>=increment()*.28)
      turn({ring,dir:delta>0?1:-1},'play',delta);
  };
  rose.onpointercancel=rose.onlostpointercapture=e=>{if(e.pointerId===drag?.id)cancel()};
  window.addEventListener('xsen-channel-pause',cancel);
  window.addEventListener('pagehide',cancel);
  document.addEventListener('visibilitychange',cancel);
  function launch(resume=false){
    game??=createGlassBook(storage,tab);
    sync();
    dialog.showModal();
    if(resume)open(game.index);
    else{gallery(Math.floor(game.index/6));void sound.play('unfold')}
  }
  btn('open').onclick=()=>launch();
  btn('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if(dialog.open)return;
    cancel();
    motion.cancel();
    get('cards').replaceChildren();
    rose.replaceChildren();
    tracks=[];
    remember('');
    portal();
  };
  return {playing,cancel,resume(){
    if(dialog.open)return true;
    let saved;
    try{saved=tab.getItem(key)}catch{return false}
    if(saved!=='play')return false;
    launch(true);
    return true;
  }};
}
