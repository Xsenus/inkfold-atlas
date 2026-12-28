import type {createWorkshopSound} from './sound.js';
import type {workshopMotion} from './print.js';
import {createEngravings, engravings, ENGRAVING_KEY, type Shift} from './engravings.js';
import {stripGesture} from './strip.js';
import {livePrints} from './live-prints.js';
import {folioArt} from './folio-art.js';

type Store=Pick<Storage,'getItem'|'setItem'>;
const arrows={left:'←',right:'→',up:'↑',down:'↓'};
const words={left:'влево',right:'вправо',up:'вверх',down:'вниз'};
const direction=(m:Shift)=>m.axis==='row'?(m.dir===1?'right':'left'):(m.dir===1?'down':'up');
const describe=(m:Shift)=>(m.axis==='row'?'Строка ':'Столбец ')+(m.line+1)+' '+words[direction(m)];
const name=(m:Shift)=>'shift-'+direction(m)+'-'+m.line;
const onLine=(i:number,n:number,m:Shift)=>(m.axis==='row'?Math.floor(i/n):i%n)===m.line;

export function mountFolio(storage:Store,tab:Store,sound:ReturnType<typeof createWorkshopSound>,
    motion:ReturnType<typeof workshopMotion>,portal:()=>void){
  const el=(id:string)=>document.getElementById(id)!;
  const btn=(id:string)=>el(id) as HTMLButtonElement;
  const dialog=el('folio') as HTMLDialogElement;
  const collection=el('folio-collection'),player=el('folio-player'),title=el('folio-title');
  const board=el('artboard'),easel=el('easel'),note=el('folio-note');
  const openKey=ENGRAVING_KEY+'open',numberKey=ENGRAVING_KEY+'numbers';
  const next=btn('folio-next'),look=btn('folio-look');
  const mute=btn('folio-sound');
  mute.append(btn('sound').querySelector('svg')!.cloneNode(true));
  function syncSound(){mute.setAttribute('aria-pressed',btn('sound').getAttribute('aria-pressed')!)}
  mute.onclick=()=>{btn('sound').click();syncSound()};
  // Visiting the campaign alone never builds a picture, hint table or saved board.
  let game:ReturnType<typeof createEngravings>|undefined;
  const cache:string[]=[];
  const artwork=(i:number)=>cache[i]??='url("data:image/svg+xml;charset=utf-8,'+encodeURIComponent(folioArt(i))+'")';
  let numbers=false,peek=false,sessionNotice='';
  const live=livePrints(sound,motion);
  const ink=()=>(['B','O','K'] as const)[(game?.index??0)%3];
  const allowed=()=>dialog.open&&!dialog.inert&&!document.hidden&&!player.hidden;
  function remember(key:string,value:string){
    try{tab.setItem(key,value)}catch{sessionNotice='Браузер не запомнил вид гравюры.'}
  }
  function notice(){el('folio-notice').textContent=game?.notice||sessionNotice}
  function showPlayer(playing:boolean){
    peek=false;
    release();
    player.hidden=!playing;
    collection.hidden=playing;
    btn('folio-back').hidden=!playing;
    remember(openKey,playing?'board':'gallery');
    dialog.scrollTop=0;
    portal();
  }
  function gallery(focusCard=false){
    motion.cancel();
    game??=createEngravings(storage,tab);
    showPlayer(false);
    title.textContent='Гравюры';
    const completed=game.count();
    el('folio-total').textContent='Собрано '+completed+' из '+engravings.length;
    btn('live-gallery').hidden=!completed;
    const current=game.index;
    const cards=engravings.map((p,i)=>{
      const card=document.createElement('button'),picture=document.createElement('span');
      const best=game!.best(i);
      card.id=p.id;
      picture.className='folio-image';
      picture.dataset.issue=String(i+1).padStart(2,'0');
      picture.style.backgroundImage=artwork(i);
      const caption=document.createElement('b'),info=document.createElement('small');
      caption.textContent=p.title;
      info.textContent=p.size+' × '+p.size+'  ·  '+(best!==null?'Рекорд '+best:
        game!.started(i)?'Продолжить':'Минимум '+p.minimum);
      if(best!==null){
        const seal=document.createElement('span');
        seal.textContent=best===p.minimum?'★':'✓';
        seal.className='folio-seal';
        seal.setAttribute('aria-label',best===p.minimum?'Собрано за минимум':'Собрано');
        picture.append(seal);
      }
      card.append(picture,caption,info);
      if(current===i)card.setAttribute('aria-current','true');
      card.onclick=()=>{openPuzzle(i);void sound.play('page')};
      return card;
    });
    el('prints').replaceChildren(...cards);
    notice();
    if(focusCard)cards[current].focus();
    motion.unfold(cards);
  }
  function openPuzzle(index:number){
    if(!game?.select(index))return;
    motion.cancel();
    showPlayer(true);
    const p=game.puzzle,n=p.size;
    title.textContent=p.title;
    el('folio-index').textContent='Гравюра '+(index+1)+' из '+engravings.length+' · '+n+' × '+n;
    el('folio-goal').textContent='Минимум '+p.minimum;
    easel.style.setProperty('--size',String(n));
    const url=artwork(index);
    el('proof-print').style.backgroundImage=url;
    board.style.setProperty('--image',url);
    board.replaceChildren(...Array.from({length:n*n},()=>{
      const tile=document.createElement('span');
      tile.className='fragment';
      tile.setAttribute('aria-hidden','true');
      return tile;
    }));
    for(const side of ['up','left','right','down'] as const){
      el(side).replaceChildren(...Array.from({length:n},(_,line)=>{
        const move:Shift={line,axis:side==='left'||side==='right'?'row':'column',dir:side==='up'||side==='left'?-1:1};
        const b=document.createElement('button');
        b.id=name(move);
        b.textContent=arrows[side];
        b.setAttribute('aria-label',describe(move));
        b.title=describe(move);
        b.onclick=()=>play(move);
        return b;
      }));
    }
    draw();
    title.focus({preventScroll:true});
    dialog.scrollTop=0;
    motion.hang(board);
  }
  function draw(move?:Shift,progress=0){
    release();
    if(!game)return;
    const {puzzle:p,solved,index,moves,canUndo,canRedo}=game,n=p.size;
    const pieces=game.board;
    const best=game.best(index);
    const tiles=Array.from(board.children) as HTMLElement[];
    const moving:HTMLElement[]=[];
    const ids:string[]=[];
    board.classList.toggle('numbers',numbers&&!solved&&!peek);
    board.classList.toggle('complete',solved);
    board.classList.toggle('peek',peek);
    for(const [i,tile] of tiles.entries()){
      const piece=peek?i:pieces[i];
      tile.style.backgroundPosition=((piece%n)*100/(n-1))+'% '+(Math.floor(piece/n)*100/(n-1))+'%';
      tile.dataset.number=String(piece+1);
      tile.classList.remove('guided','wrap');
      if(i%n===0)ids.push('Ряд '+(1+Math.floor(i/n))+'.');
      ids.push(String(piece+1));
      if(move&&onLine(i,n,move)){
        const j=move.axis==='row'?i%n:Math.floor(i/n);
        if(j===(move.dir===1?0:n-1))tile.classList.add('wrap');
        moving.push(tile);
      }
    }
    board.setAttribute('aria-label',(peek?'Образец. ':'')+ids.join(' '));
    for(const b of easel.querySelectorAll('button')){
      b.disabled=solved||peek;
      b.classList.remove('guided');
    }
    el('folio-moves').textContent='Ходов '+moves;
    el('folio-best').textContent=best===null?'Рекорда пока нет':'Рекорд '+best;
    look.disabled=solved;
    look.hidden=solved;
    btn('live-open').hidden=!solved;
    look.setAttribute('aria-pressed',String(peek));
    el('look-label').textContent=peek?'Вернуться к игре':'Показать образец';
    btn('folio-undo').disabled=!canUndo||peek;
    btn('folio-redo').disabled=!canRedo||peek;
    btn('folio-hint').disabled=solved||peek;
    btn('folio-reset').disabled=(!canUndo&&!canRedo)||peek;
    btn('folio-numbers').disabled=solved||peek;
    btn('folio-numbers').setAttribute('aria-pressed',String(numbers));
    next.hidden=!solved;
    next.textContent=index===engravings.length-1?'К коллекции →':'Следующая гравюра →';
    note.textContent=solved?(moves===p.minimum?'★ Собрано за минимум!':'✓ Гравюра собрана!')+
      (game.count()===engravings.length?' Вся коллекция готова.':''):
      peek?'Образец. Вернитесь к игре, чтобы двигать фрагменты.':
      numbers?'Расставьте номера по порядку слева направо, начиная с верхнего ряда.':
      index===0?'Поменяйте местами верхние фрагменты. Нажмите стрелку или проведите пальцем.':
      'Сдвигайте ряды и столбцы. Крайний фрагмент возвращается с другой стороны.';
    note.classList.toggle('won',solved);
    notice();
    portal();
    if(move){
      const x=move.axis==='row'?move.dir:0,y=move.axis==='column'?move.dir:0;
      board.style.setProperty('--wrap',`translate(${n*x*100}%,${n*y*100}%)`);
      motion.slide(board,moving,x,y,solved,progress);
      void sound.play(solved?'frame':'slide',ink(),direction(move),n);
      if(solved)next.focus();
    }
  }
  // In a short viewport the controls may be below the board. Scroll the
  // dialog alone so a hint or comparison always brings the picture into view.
  function showBoard(){
    const r=easel.getBoundingClientRect(),box=dialog.getBoundingClientRect();
    if(r.top<box.top+4)dialog.scrollTop+=r.top-box.top-5;
  }
  function play(move:Shift,progress=0){
    if(allowed()&&!peek&&game?.play(move))draw(move,progress);
  }
  const release=stripGesture(board,motion,()=>allowed()&&!peek&&game&&!game.solved?game.puzzle.size:0,
    play,cue=>void sound.play(cue,ink()));
  let collectionView=false,at=0;
  let prints:{index:number;best:number}[]=[];
  function turn(delta:number){
    at=(at+delta+prints.length)%prints.length;
    const {index,best}=prints[at];
    el('live-name').textContent=engravings[index].title;
    el('live-count').textContent=(at+1)+' из '+prints.length;
    live.show(index,best);
    dialog.scrollTop=0;
  }
  function view(fromGallery:boolean){
    if(!game)return;
    prints=engravings.flatMap((_,index)=>{
      const best=game!.best(index);
      return best===null?[]:[{index,best}];
    });
    if(!prints.length)return;
    release();
    motion.cancel();
    at=Math.max(0,prints.findIndex(p=>p.index===game!.index));
    collectionView=fromGallery;
    title.textContent='Живые гравюры';
    btn('live-return').textContent=fromGallery?'К коллекции':'К задаче';
    btn('live-prev').disabled=btn('live-next').disabled=prints.length===1;
    btn('folio-back').hidden=player.hidden=collection.hidden=true;
    turn(0);
    title.focus({preventScroll:true});
    portal();
  }
  btn('live-open').onclick=()=>view(false);
  btn('live-gallery').onclick=()=>view(true);
  btn('live-next').onclick=()=>turn(1);
  btn('live-prev').onclick=()=>turn(-1);
  btn('live-return').onclick=()=>{
    live.close();
    showPlayer(!collectionView);
    title.textContent=collectionView?'Гравюры':game!.puzzle.title;
    btn(collectionView?'live-gallery':'live-open').focus();
  };
  dialog.addEventListener('keydown',e=>{
    if(!live.open||e.target===el('live-track')||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      btn(e.key==='ArrowLeft'?'live-prev':'live-next').click();
    }
  });
  btn('folio-hint').onclick=()=>{
    release();
    const move=game?.hint();
    if(!move||!game)return;
    const last=game.last;
    const back=last&&last.axis===move.axis&&last.line===move.line&&
      (game.puzzle.size===2||last.dir!==move.dir);
    note.textContent=describe(move)+(back?'. Нажмите «Отменить», чтобы сэкономить ход.':'. Нажмите выделенную стрелку.');
    const arrow=btn(name(move));
    arrow.classList.add('guided');
    Array.from(board.children).forEach((t,i)=>t.classList.toggle('guided',onLine(i,game!.puzzle.size,move)));
    arrow.focus({preventScroll:true});
    showBoard();
    void sound.play('hint');
  };
  btn('folio-undo').onclick=()=>{
    const move=game?.last;
    if(move&&game?.undo())draw({...move,dir:move.dir===1?-1:1});
  };
  btn('folio-redo').onclick=()=>{
    const move=game?.nextRedo;
    if(move&&game?.redo())draw(move);
  };
  btn('folio-reset').onclick=()=>{
    if(!game?.reset())return;
    draw();
    title.focus({preventScroll:true});
    motion.hang(board);
    showBoard();
    void sound.play('undo');
  };
  next.onclick=()=>{
    if(!game)return;
    if(game.index===engravings.length-1)gallery(true);
    else openPuzzle(game.index+1);
    void sound.play('page');
  };
  btn('folio-numbers').onclick=()=>{
    numbers=!numbers;
    remember(numberKey,numbers?'1':'0');
    draw();
    showBoard();
    void sound.play('toggle');
  };
  look.onclick=()=>{
    peek=!peek;
    draw();
    motion.hang(board);
    showBoard();
    void sound.play('inspect');
  };
  btn('folio-back').onclick=()=>{gallery(true);void sound.play('page')};
  function open(resume=false){
    game??=createEngravings(storage,tab);
    syncSound();
    dialog.showModal();
    if(resume)openPuzzle(game.index);
    else gallery();
    if(!resume)void sound.play('unfold');
  }
  btn('folio-open').onclick=()=>open();
  btn('folio-close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if(dialog.open)return;
    release();
    live.close();
    motion.cancel();
    remember(openKey,'');
    portal();
  };
  dialog.oncancel=e=>{
    if(live.open){e.preventDefault();btn('live-return').click()}
    else if(peek){e.preventDefault();look.click()}
  };
  const cancel=()=>{release();live.pause()};
  window.addEventListener('xsen-channel-pause',cancel);
  document.addEventListener('visibilitychange',cancel);
  return {
    playing:()=>dialog.open&&!player.hidden&&!peek&&!game?.solved,
    cancel,
    resume(){
      let saved:string|null=null;
      try{numbers=tab.getItem(numberKey)==='1';saved=tab.getItem(openKey)}catch{ /* private session */ }
      if(saved==='board')open(true);
    }
  };
}
