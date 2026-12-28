import type {Store} from './puzzle-book.js';
import type {createWorkshopSound} from './sound.js';
import type {workshopMotion} from './print.js';
import {SHADOW_KEY,acts,createTheatre,lessons,lights,minimum,techniques} from './shadow.js';

function screenMask(board:string,name:string){
  const box=document.createElement('div');
  box.className='shadow-mask';
  const rows=[];
  for(let row=0;row<5;row++){
    const strip=board.slice(5*row,5*row+5);
    rows.push('Ряд '+(row+1)+'. '+[...strip].map(c=>c==='1'?'тень':'свет').join(', '));
  }
  box.setAttribute('role','img');
  box.setAttribute('aria-label',name+'. '+rows.join('. '));
  for(const value of board){
    const dot=document.createElement('span');
    dot.className=value==='1'?'dark':'lit';
    dot.setAttribute('aria-hidden','true');
    box.append(dot);
  }
  return box;
}

export function mountShadow(storage:Store,tab:Store,sound:ReturnType<typeof createWorkshopSound>,
    motion:ReturnType<typeof workshopMotion>,portal:()=>void){
  const el=(id:string)=>document.getElementById('shadow-'+id)!;
  const btn=(id:string)=>el(id) as HTMLButtonElement;
  const text=(id:string,value:string)=>el(id).textContent=value;
  const room=el('room') as HTMLDialogElement;
  const list=el('list') as HTMLSelectElement;
  const master=document.getElementById('sound')!;
  const main=document.querySelector('main')!;
  const sync=()=>btn('sound').setAttribute('aria-pressed',master.getAttribute('aria-pressed')!);
  btn('sound').append(master.querySelector('svg')!.cloneNode(true));
  const key=SHADOW_KEY+'open';
  let show:ReturnType<typeof createTheatre>;
  let buttons:HTMLButtonElement[]=[];
  let warning='';
  const done=new Set<number>();
  const playing=()=>room.open&&!show.solved;
  const ready=()=>room.open&&!main.inert&&!room.inert&&!document.body.inert&&!document.hidden;
  function remember(value:string){
    try{
      tab.setItem(key,value);
      if(tab.getItem(key)===value)return;
    }catch{/* The current page remains playable. */}
    warning='При перезагрузке театр может закрыться.';
  }
  function label(i:number){
    const p=show.puzzles[i],record=show.best(i);
    if(record!==null)done.add(i);
    return (record===null?'':record===minimum(p)?'★ ':'✓ ')+(i+1)+' · '+p.title+' · '+techniques[p.pass];
  }
  function draw(lastLamp?:number){
    const p=show.puzzle,solved=show.solved;
    const actual=show.board.join(''),goal=lights(p.target);
    const board=screenMask(actual,'На сцене');
    let count=0;
    for(let i=0;i<actual.length;i++){
      if(actual[i]===goal[i])continue;
      board.children[i].classList.add('shadow-miss');
      count++;
    }
    el('sheet').replaceChildren(board);
    buttons.forEach(b=>{
      b.disabled=solved;
      b.classList.remove('shadow-tip');
    });
    if(lastLamp!==undefined)motion.project(board,p.masks[lastLamp],solved);
    if(lastLamp===undefined||solved){
      list.options[show.index].textContent=label(show.index);
      text('score','Сыграно '+done.size+' из '+show.puzzles.length);
    }
    const min=minimum(p);
    text('steps','Ходы '+show.moves);
    text('min','Минимум '+min);
    text('best','Рекорд '+(show.best(show.index)??'—'));
    text('line',solved?p.line:'Воспроизведите эскиз. Заслонка меняет свет и тень местами в отмеченных на ней клетках.');
    text('live',solved?(show.moves===min?'★ Точно в минимум!':'Сцена готова!'):
      'Не совпало клеток — '+count+'. Ищите уголки на сцене.');
    el('live').classList.toggle('shadow-won',solved);
    room.classList.toggle('shadow-finale',solved);
    btn('hint').hidden=solved;
    btn('next').hidden=!solved;
    btn('undo').disabled=!show.canUndo;
    btn('redo').disabled=!show.canRedo;
    btn('reset').disabled=!show.canUndo&&!show.canRedo;
    text('next',show.index+1===show.puzzles.length?'К началу':'Дальше →');
    if(solved&&lastLamp!==undefined)btn('next').focus();
    text('warning',show.notice||warning);
    portal();
  }
  function play(at:number){
    if(!ready()||!show.play({at}))return;
    draw(at);
    void sound.play(show.solved?'lantern':'shutter',at%3===0?'B':at%3===1?'O':'K');
  }
  function preview(mask:number){
    const grid=el('sheet').children[0];
    if(!grid)return;
    for(let j=0;j<25;j++)grid.children[j].classList.toggle('shadow-aim',!!(mask&(1<<j))&&!show.solved);
  }
  function select(i:number,keep=false){
    if(!room.open||!show.select(i))return;
    const p=show.puzzle;
    motion.cancel();
    list.value=String(i);
    text('chapter',techniques[p.pass]+' · Акт '+(p.act+1)+' · '+acts[p.act][0]);
    text('title',p.title);
    text('rule',lessons[p.pass]);
    el('goal').replaceChildren(screenMask(lights(p.target),'Эскиз'));
    btn('prev').disabled=!i;
    btn('forward').disabled=i+1===show.puzzles.length;
    buttons=p.masks.map((mask,j)=>{
      const b=document.createElement('button');
      const cut=lights(mask);
      const spots=[...cut].flatMap((v,k)=>v==='0'?[]:[(1+Math.floor(k/5))+'–'+(1+k%5)]);
      b.setAttribute('aria-label','Заслонка '+(j+1)+'. Ряд и столбец — '+spots.join(', '));
      const image=screenMask(cut,'Заслонка');
      image.setAttribute('aria-hidden','true');
      b.append(String(j+1),image);
      b.onclick=()=>play(j);
      b.onfocus=()=>preview(mask);
      b.onblur=()=>preview(0);
      b.onpointerenter=e=>{if(e.pointerType==='mouse')preview(mask)};
      b.onpointerleave=()=>preview(0);
      return b;
    });
    el('lamps').replaceChildren(...buttons);
    draw();
    motion.unfold(buttons);
    room.scrollTop=0;
    if(!keep)el('title').focus({preventScroll:true});
  }
  function navigate(i:number,keep=false){
    if(!ready())return;
    select(i,keep);
    void sound.play('page');
  }
  function seek(back:boolean){
    if(!ready())return;
    const move=back?show.last:show.nextRedo;
    if(!move||!(back?show.undo():show.redo()))return;
    draw(move.at);
    if(!show.solved&&btn(back?'undo':'redo').disabled)btn(back?'redo':'undo').focus();
    void sound.play(back?'undo':show.solved?'lantern':'shutter');
  }
  list.onchange=()=>navigate(Number(list.value),true);
  btn('prev').onclick=()=>navigate(show.index-1);
  btn('forward').onclick=()=>navigate(show.index+1);
  btn('next').onclick=()=>navigate((show.index+1)%show.puzzles.length);
  btn('undo').onclick=()=>seek(true);
  btn('redo').onclick=()=>seek(false);
  btn('hint').onclick=()=>{
    if(!ready())return;
    const hint=show.hint();
    if(!hint)return;
    const b=buttons[hint.at];
    b.classList.add('shadow-tip');
    b.focus();
    preview(show.puzzle.masks[hint.at]);
    text('live','Нажмите заслонку № '+(hint.at+1)+'. На сцене выделены клетки, которые изменятся.');
    void sound.play('hint');
  };
  btn('reset').onclick=()=>{
    if(!ready()||!show.reset())return;
    motion.cancel();
    draw();
    buttons[0].focus();
    void sound.play('undo');
  };
  function launch(resume=false){
    if(main.inert||document.body.inert||document.querySelector('dialog[open]'))return;
    show??=createTheatre(storage,tab);
    done.clear();
    list.replaceChildren(...show.puzzles.map((_,i)=>new Option(label(i),String(i))));
    sync();
    room.showModal();
    remember('play');
    select(show.index);
    if(!resume)void sound.play('unfold');
  }
  btn('open').onclick=()=>launch();
  btn('sound').onclick=()=>{if(ready()){master.click();sync()}};
  btn('close').onclick=()=>{if(ready())room.close()};
  room.onkeydown=e=>{if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault()};
  room.onclose=()=>{
    if(room.open)return;
    motion.cancel();
    remember('');
    if(document.activeElement===document.body||room.contains(document.activeElement))btn('open').focus();
    portal();
  };
  return {playing,resume(){
    try{if(tab.getItem(key)!=='play')return false}catch{return false}
    launch(true);
    return room.open;
  }};
}
