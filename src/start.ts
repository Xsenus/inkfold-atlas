import './style.css';
import {chapterScenes,restorationScenes,settings} from './scenery.js';
import './atlas.css';
import './folio.css';
import './glass.css';
import {mountGlass} from './glass.js';
import './exhibit.css';
import './lens.css';
import './bindery.css';
import './clockwork.css';
import './shadow.css';
import './album-search.css';
import {mountShadow} from './shadow-view.js';
import {mountClock} from './clockwork-view.js';
import './hand-roll.css';
import './light-table.css';
import './trace.css';
import './carry.css';
import './postage.css';
import './phone.css';
import {mountPostage} from './postage.js';
import {rotationArc,stencil} from './plate.js';
import {angleRack,carryPlates} from './carry.js';
import {practiceDesk} from './practice.js';
import {prepareTrace} from './trace-view.js';
import {liftLayers} from './ink-trail.js';
import {lightTable} from './light-table.js';
import {mountBinding} from './bindery.js';
import {mountRoller} from './hand-roll.js';
import {mountLens} from './lens-view.js';
import {rubbing} from './rubbing.js';
import {trialView,exhibition} from './exhibit.js';
import {mountFolio} from './folio.js';
import {installYandexPreview} from './yandex-preview.js';

declare const __INKFOLD_YANDEX__:boolean;
import {createWorkshopSound} from './sound.js';
import {guide,minimumLayers,workshopBrief,type Guidance} from './guidance.js';
import {showProof} from './proof.js';
import {restorationChapters,restorationHint} from './restoration.js';
import {createMastery,MASTERY_KEY} from './mastery.js';
import {createJourney} from './journey.js';
import {mountMap} from './map.js';
import {preferences} from './preferences.js';
import {createStudio} from './studio.js';
import {mountPicker} from './studio-picker.js';
import {grid,miniature,workshopMotion} from './print.js';
import {coverage,inks,replay,won,type Cell,type Move,type Turn,type Level} from './core.js';
import type {Campaign,Order} from './campaign.js';
import {mountAlbum} from './album.js';
import {describePreview} from './preview.js';
import {archiveDraft,loadSession,writeSession,type SaveOutcome,confirmHeldDraft,makeDraftOffer,openHeldDrafts,SLOTS} from './save.js';

export function startGame(catalog:Campaign){
  const levels=catalog.orders.map(o=>o.level);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  const safeStore={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v)};
  const state=loadSession(safeStore,levels), s=state.s;
  const tab={getItem:(k:string)=>sessionStorage.getItem(k),setItem:(k:string,v:string)=>sessionStorage.setItem(k,v)};
  const studio=createStudio(catalog,safeStore,tab);
  const mastery=createMastery(catalog,s,safeStore);
  const journey=createJourney(catalog,s,mastery.has,tab);
  const ambienceKey=SLOTS[0]+'.ambience.v1';
  let ambience=false;
  try {ambience=safeStore.getItem(ambienceKey)==='1'} catch { /* session only */ }
  const redos:Move[]=[];
  let writeStatus:SaveOutcome['primary']='confirmed';
  const writesBlocked=()=>writeStatus==='uncertain'||writeStatus==='conflict';
  const draftDialog=el<HTMLDialogElement>('draft-dialog'),draftSelect=el<HTMLSelectElement>('draft-select');
  let draftView:Extract<ReturnType<typeof openHeldDrafts>,{status:'ready'}>|null=null,draftPage=0;
  let lastDraftArchive:typeof s.held|undefined,hasBackup=false;
  let draftOffer:ReturnType<typeof makeDraftOffer>=()=>false;
  function probeBackup(){try{hasBackup=safeStore.getItem(SLOTS[1])!==null;}catch{hasBackup=false;}}
  probeBackup();
  let selected:string|null=null, turn:Turn=0, message='',hint:Guidance|null=null;
  const compare=el<HTMLDialogElement>('proof'),switchOrder=el<HTMLDialogElement>('switch-order');
  const motion=workshopMotion(el('sheet'));
  const sound=createWorkshopSound(()=>s.muted||(__INKFOLD_YANDEX__&&!!portal?.isBlocked()));
  let portal:ReturnType<typeof installYandexPreview>|undefined;
  const order=()=>catalog.get(s.levelId)!;
  const level=()=>studio.active?.order.level??order().level;
  const moves=()=>studio.active?.moves??s.moves;
  const fixed=()=>studio.active?.order.fixed.length??0;
  const chapter=()=>studio.active?Math.floor(studio.active.index/8):order().chapterIndex;
  function record(next:Move[]){
    if(studio.active)studio.record(next);
    else {s.moves=next;keep()}
  }
  const setText=(id:string,t:string)=>{const node=el(id);if(node.textContent!==t)node.textContent=t};
  function keep(){
    if(state.writable&&!writesBlocked()){
      writeStatus=writeSession(safeStore,levels,s).primary;
      if(!hasBackup&&writeStatus==='confirmed')probeBackup();
    }
    showWarning();
  }
  function showWarning(){
    const storageWarning=writeStatus==='uncertain'
      ?'Не удалось проверить сохранение. До перезагрузки новые ходы не будут записаны.'
      :writeStatus==='conflict'
      ?'Сохранение изменилось в другой вкладке. Новые ходы здесь не записываются. Обновите страницу, чтобы открыть сохранённый лист.'
      :writeStatus==='unchanged'?'В этой вкладке игра продолжается, но ход не удалось сохранить.':'';
    setText('warning',[state.warning,storageWarning,studio.notice,mastery.notice].filter(Boolean).join(' '));
  }
  function chooseFirst(){const p=level().plates.find(p=>!moves().some(m=>m.id===p.id));selected=p?.id??null;turn=p?.turns[0]??0;}
  function previewLabel(p:Level['plates'][number],t:Turn,indices:number[]){return 'Пластина «'+p.title+'», '+t*90+'°. Будущий отпечаток: '+describePreview(indices,p.mask.length)+'.';}
  function makeBtn(label:string,click:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=click;return b;}
  const draftPageSize=8;
  function offerDrafts(){
    if(lastDraftArchive!==s.held){lastDraftArchive=s.held;draftOffer=makeDraftOffer(levels,s);}
    el('draft-offers').hidden=!!studio.active;
    const disabled=!state.writable||writeStatus!=='confirmed';
    const offer=btn('draft-open');offer.hidden=!draftOffer(s);offer.disabled=disabled;
    const historic=btn('draft-backup-open');historic.hidden=!hasBackup;historic.disabled=disabled;
  }
  function draftDetails(){
    const entry=draftView?.choices.find(c=>String(c.index)===draftSelect.value);
    const l=entry?catalog.get(entry.id)?.level:undefined;
    btn('draft-apply').disabled=!entry||!l;
    setText('draft-detail',entry&&l?entry.moves.map(m=>{
      const label=l.plates.find(p=>p.id===m.id)!.title;
      return label+' ('+m.turn*90+'°)';
    }).join(' → '):'Сначала выберите черновик из списка.');
  }
  function draftList(){
    if(!draftView)return;
    const choices=draftView.choices,pageCount=Math.ceil(choices.length/draftPageSize);
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Выберите черновик';
    const start=draftPage*draftPageSize;
    draftSelect.replaceChildren(placeholder,...choices.slice(start,start+draftPageSize).map((c,i)=>{
      const option=document.createElement('option');
      option.value=String(c.index);
      option.textContent=(start+i+1)+'. '+c.id+' · '+catalog.get(c.id)!.level.title+' · '+c.moves.length+' сл.';
      return option;
    }));
    draftSelect.value='';
    btn('draft-prev').disabled=draftPage===0;
    btn('draft-next').disabled=draftPage+1>=pageCount;
    setText('draft-page','Страница '+(draftPage+1)+' из '+pageCount);
    draftDetails();
  }
  const draftMessage=(status:string)=>status==='stale'?'Данные изменились в другой вкладке. Обновите страницу.':
    status==='unknown'?'Не удалось подтвердить запись. Обновите страницу и проверьте рабочий лист перед повтором.':
    status==='too-large'?'В архиве не хватает места. Рабочий лист и прежние черновики не изменились.':
    status==='not-written'?'Записать черновик не удалось. Рабочий лист и архив не изменились.':
    'Этот черновик сейчас нельзя открыть. Данные не перезаписаны.';
  let mounted:Level|undefined,scene=0;
  let cells:Cell[]=[];
  let printedMoves:Move[]|undefined;
  let target:Cell[]=[];
  const plates=el('plates'),sheet=el('sheet');
  const table=lightTable();
  const displayAngles=angleRack(setAngle);
  const cancelCarry=carryPlates(plates,sheet,motion,sound,id=>{
    const l=level();
    const plate=l.plates.find(p=>p.id===id);
    if(!plate||moves().some(m=>m.id===id))return;
    return {plate,level:l,before:cells,turn:selected===id?turn:plate.turns[0]};
  },move=>printMove(move,false));
  btn('light-switch').onclick=()=>{
    const lit=table.toggle();
    render();
    motion.light(lit);
    void sound.play(lit?'inspect':'leaf');
  };
  const poseMap=new Map<string, Turn>();
  function mountOrder(l:Level){
    mounted=l;
    const n=l.target.length, idx=chapter(), a=studio.active;
    const series=a?restorationChapters[idx]:catalog.chapters[idx].definition.title;
    document.title=l.title+' · Атлас оттисков';
    scene=(a?restorationScenes[idx]:chapterScenes.get(catalog.chapters[idx].definition.id))??0;
    document.body.dataset.edition=String(scene);
    const stage=a?a.index%8:order().indexInChapter;
    document.body.dataset.light=String(Math.floor(stage/2));
    document.body.style.setProperty('--sun-shift',String((stage-3)*8)+'px');
    document.body.classList.toggle('restoring',!!a);
    setText('series',(a?'Глава ':'Серия ')+String(idx+1).padStart(2,'0')+' · '+series);
    setText('series-footer', (a?'Реставрация':'Серия')+' «'+series+'»');
    setText('issue',a?'Реставрация '+(a.index+1)+' из '+studio.orders().length:'Заказ '+String(order().index+1).padStart(2,'0')+' из '+levels.length);
    setText('title',l.title);
    setText('brief',a?a.order.brief:workshopBrief(l));
    btn('post-win').hidden=true;
    setText('stamp',a?'Восстановлено':'Принято');
    btn('back-to-order').hidden=!a;
    setText('to-studio',a?'Все реставрации':'Реставрация');
    el('archive').hidden=el('to-album').hidden=!!a;
    el<HTMLAnchorElement>('album-shortcut').href=a?'#to-studio':'#album-title';
    setText('album-shortcut',a?'К списку реставраций':'К альбому заказов');
    redos.length=0;
    target=l.target.join('').split('') as Cell[];
    el('target').replaceChildren(grid('Образец заказа',target,n));
    cells=[];
    printedMoves=undefined;
    poseMap.clear();
    plates.replaceChildren(...l.plates.map(plate=>{
      const b=makeBtn('',()=>{
        selectPose({id:plate.id,turn:selected===plate.id?turn:plate.turns[0]});
      });
      b.id='p-'+plate.id;
      b.className='plate';
      b.setAttribute('aria-describedby','carry-help');
      const label=document.createElement('span');
      label.className='plate-name';
      label.textContent=plate.title;
      label.append(document.createElement('small'));
      const glyph=document.createElement('span');
      glyph.className='swatch '+inks[plate.ink].cls;
      glyph.textContent=inks[plate.ink].symbol;
      glyph.setAttribute('aria-hidden','true');
      b.append(label,glyph);
      return b;
    }));
  }

  function awards(){
    setText('master-total','★ Знаки мастера · '+mastery.count());
    album.awards();
    practice.score();
  }
  let currentSection='';
  function renderTrip(on:boolean){
    const a=studio.active,trip=a?undefined:journey.current();
    el('trip').hidden=el('trip-tip').hidden=!trip;
    const section=a?'studio-open':trip?'routes-open':'orders-open';
    if(section!==currentSection){
      if(currentSection)btn(currentSection).removeAttribute('aria-current');
      btn(section).setAttribute('aria-current','page');
      currentSection=section;
    }
    el('brief').hidden=!!trip;
    if(trip){
      setText('trip-map',trip.route.title);
      setText('trip-status','Остановка '+trip.number+' из '+trip.route.stops.length);
      setText('trip-tip',(trip.stop.master?(trip.met?'★ Знак получен. ':'★ Нужен минимум. '):'')+trip.stop.tip);
    }
    const next=btn('next');
    next.hidden=!on||!!(a?a.index===studio.orders().length-1:!trip&&order().index===levels.length-1);
    const label=a?'Следующий лист ':!trip?'Следующий заказ ':!trip.met?'Попробовать за минимум ':
      trip.next?'Следующая остановка ':'К карте маршрутов ';
    if(next.firstChild!.textContent!==label)next.firstChild!.textContent=label;
    if(!trip||!on)return '';
    if(!trip.met)return 'Рисунок принят. Для этой остановки нужен знак мастера. ';
    return trip.done?'Маршрут пройден! ':'Остановка пройдена. ';
  }
  function render(){
    cancelCarry();
    const l=level(),n=l.target.length;
    if(mounted!==l)mountOrder(l);
    const a=studio.active,stack=moves(),base=fixed();
    const left=a?a.order.budget-(stack.length-base):l.plates.length-stack.length;
    // Move arrays are replaced on commit. Selecting, turning or opening a hint
    // does not change the ink already on the sheet.
    const printed=printedMoves===stack?cells:replay(l,stack);
    printedMoves=stack;
    if(printed.some((c,i)=>cells[i]!==c)){
      cells=printed;
      const g=grid('Ваш оттиск',cells,n);
      g.setAttribute('aria-describedby','inspect');
      const roller=document.createElement('div');
      roller.className='brayer';
      roller.setAttribute('aria-hidden','true');
      sheet.replaceChildren(g,roller);
    }
    const matches=cells.reduce((sum,c,i)=>sum+Number(c===target[i]),0);
    const on=matches===target.length;
    const statusMark=el('accuracy'),ratio='Совпало '+matches+'/'+target.length;
    if(statusMark.textContent!==ratio){
      statusMark.textContent=ratio;
      statusMark.style.setProperty('--fill',String(matches/target.length));
      statusMark.title='Совпадает клеток — '+matches+' из '+target.length;
      statusMark.setAttribute('aria-label',statusMark.title);
    }
    const p=on||!left?undefined:l.plates.find(p=>p.id===selected&&!stack.some(m=>m.id===p.id));
    document.body.classList.toggle('soft-pattern',!s.patterns);
    document.body.classList.toggle('accepted',on);
    setText('counter',a?'Запас: '+left+' из '+a.order.budget:'Слои: '+stack.length+' из '+l.plates.length);
    const overlay=p?coverage(p.mask,turn):[];
    for(const [i,cell] of Array.from(sheet.firstElementChild!.children).entries()){
      cell.classList.toggle('preview',overlay.includes(i));
      cell.classList.toggle('clue',hint?.cell===i);
      el('target').firstElementChild!.children[i].classList.toggle('clue',hint?.cell===i);
    }
    sheet.dataset.ink=p?.ink??'';
    const min=a?null:minimumLayers(l);
    const challenge=min!==null&&min<l.plates.length;
    table.show(l,stack,p,turn,overlay,cells,matches,min,stack.length+left,on);
    setText('pose',a?'Основу снять нельзя':challenge?'Цель мастера · '+min+' '+(min===1?'слой':min<5?'слоя':'слоёв'):n+' × '+n);
    if(p){
      const name='Пунктир · «'+p.title+'», '+turn*90+'°';
      const details='. Будущий отпечаток: '+describePreview(overlay,n)+'.';
      if(el('inspect').textContent!==name+details){
        const coords=document.createElement('span');
        coords.textContent=details;
        el('inspect').replaceChildren(name,coords);
      }
    }else{
      setText('inspect',on?(a?'✓ Рисунок восстановлен.':challenge&&stack.length===min?'✓ Цель мастера выполнена. Минимум слоёв!':'✓ Лист принят в альбом.'):
        a&&!left?'Запас исчерпан. Снимите слой или откройте подсказку.':!left?'Листы различаются. Отмените ход или откройте подсказку.':'Выберите пластину для следующего слоя.');
    }
    l.plates.forEach(plate=>{
      const b=btn('p-'+plate.id);
      const used=stack.find(m=>m.id===plate.id);
      const angle=used?.turn??(p===plate?turn:plate.turns[0]);
      const label=b.querySelector('small')!;
      const locked=!!a?.order.fixed.some(m=>m.id===plate.id);
      const caption=(locked?'Основа':used?'Нанесена':inks[plate.ink].label)+' · '+angle*90+'°';
      b.dataset.pose=(locked?'◆':used?'✓':inks[plate.ink].symbol)+' · '+angle*90+'°';
      if(label.textContent!==caption){
        label.textContent=caption;
        // Mobile also shows a compact pose via CSS. Announce the angle once.
        b.setAttribute('aria-label',plate.title+', '+caption);
      }
      b.disabled=!!used||on||!left;
      b.classList.toggle('locked',locked);
      b.setAttribute('aria-pressed',String(p===plate));
      b.classList.toggle('suggested',hint?.move?.id===plate.id);
      if(poseMap.get(plate.id)!==angle){
        const shape=miniature(n,stencil(plate,angle));
        b.querySelector('.miniature')?.remove();
        b.prepend(shape);
        poseMap.set(plate.id,angle);
      }
    });
    displayAngles(p,turn);
    el('carry-help').hidden=on||left===0;
    btn('rotate').disabled=!p||p.turns.length<2;
    btn('press').disabled=!p;
    btn('try-print').hidden=!p;
    if(on&&btn('post-win').hidden)el('post-proof').replaceChildren(miniature(n,target));
    btn('post-win').hidden=btn('poster-win').hidden=!on;
    btn('undo').disabled=stack.length===base;
    btn('redo').hidden=!redos.length||on;
    btn('undo').classList.toggle('suggested',!!hint?.undo);
    btn('hint').disabled=on;
    setText('hint-label',hint&&!hint.undo&&!hint.move?'Показать ход':'Подсказка');
    const tripLabel=renderTrip(on);
    practice.show(order(),!!a,!!journey.current());
    el('medal').hidden=!(on&&challenge&&stack.length===min);
    btn('restart').hidden=!on;
    el('stamp').hidden=!on;
    sound.setAmbience(ambience,scene);
    btn('ambience').disabled=s.muted;
    btn('ambience').setAttribute('aria-pressed',String(ambience&&!s.muted));
    btn('ambience').title=s.muted?'Сначала включите звук':'Звуки окружения · '+settings[scene];
    btn('sound').setAttribute('aria-pressed',String(!s.muted));
    btn('pattern').setAttribute('aria-pressed',String(s.patterns));
    const status=on?(a?'Реставрация завершена. ':tripLabel?tripLabel:Object.keys(s.album).length===levels.length?'Все заказы приняты! ':'Заказ принят. ')+l.note:message;
    el('live').classList.toggle('album-sr',!!p&&message.startsWith('Пластина «'));
    setText('live',status);
    showWarning();
    offerDrafts();
    roller.cancel();
    updatePortal();
  }

  const folio=mountFolio(safeStore,tab,sound,motion,updatePortal);
  const glass=mountGlass(safeStore,tab,sound,motion,updatePortal);
  const clock=mountClock(catalog,safeStore,tab,sound,motion,updatePortal,
    (entry,entered)=>openLevel(entry,undefined,entered));
  const theatre=mountShadow(safeStore,tab,sound,motion,updatePortal);
  const binding=mountBinding(catalog,safeStore,tab,sound,motion,updatePortal);
  const roller=mountRoller(sheet,sound,motion,()=>{
    if(!selected||btn('press').disabled)return null;
    return {level:level(),before:cells,move:{id:selected,turn}};
  },move=>printMove(move,false,undefined,true));
  function resumePuzzle(){
    if(!theatre.resume()&&!clock.resume()&&!binding.resume()&&!glass.resume())folio.resume();
  }
  function playing(){return theatre.playing()||clock.playing()||binding.playing()||glass.playing()||folio.playing()||(!won(level(),moves())&&!document.querySelector('dialog[open]'))}
  function updatePortal(){
    if(__INKFOLD_YANDEX__)portal?.update(playing());
  }

  // On a short screen, jump between the order and both sets of controls
  // without taking over full screen, locking scroll or replacing the sheet.
  const jump=btn('desk-jump'),brief=document.querySelector('.order')!;
  const desk=el('workspace');
  const orderAnchor=()=>el('trip').hidden?brief:el('trip');
  function jumpDirection(){
    // A restoration hides the album. Scrolling may end while the brief
    // is still partly visible, or before either destination can move.
    const root=document.documentElement;
    const remaining=root.scrollHeight-root.clientHeight-window.scrollY;
    if(remaining<=orderAnchor().getBoundingClientRect().top+1)return 'none';
    return remaining<=1||brief.getBoundingClientRect().bottom<=6?'up':'down';
  }
  let shown:ReturnType<typeof jumpDirection>|undefined;
  function trackDesk(){
    if(!jump.offsetWidth)return;
    const direction=jumpDirection();
    if(shown===direction)return;
    shown=direction;
    // Keep the caption geometry stable even when there is nowhere to jump.
    jump.style.visibility=direction==='none'?'hidden':'';
    jump.classList.toggle('up',direction==='up');
    jump.querySelector('span')!.textContent=direction==='up'?'К заказу':'К игре';
  }
  window.addEventListener('scroll',trackDesk,{passive:true});
  window.addEventListener('resize',trackDesk);
  new ResizeObserver(trackDesk).observe(document.body);
  jump.onclick=()=>{
    const direction=jumpDirection();
    if(direction==='up')focusOrder();
    if(direction==='down')desk.scrollIntoView({block:'start',behavior:'instant'});
    trackDesk();
  };
  function focusOrder(){
    el('title').tabIndex=-1;
    el('title').focus({preventScroll:true});
    orderAnchor().scrollIntoView({block:'start',behavior:'instant'});
  }

  let pending:{entry:Order,route?:number,entered?:()=>void}|undefined;
  function openLevel(entry:Order,route?:number,entered?:()=>void){
    if(s.levelId===entry.level.id){
      entered?.();
      if(studio.active)switchMode();
      if(hint){hint=null;message=''}
      journey.select(route);
      render();
      focusOrder();
      return;
    }
    if(s.moves.length&&!won(order().level,s.moves)){
      pending={entry,route,entered};
      setText('switch-title','Перейти от заказа № '+(order().index+1)+' к № '+(entry.index+1)+'?');
      setText('switch-info',state.writable&&!writesBlocked()
        ?'Незаконченный лист можно будет открыть через «Восстановить черновик».'
        :'Сейчас запись недоступна. При переходе незаконченный лист будет потерян.');
      switchOrder.showModal();
      updatePortal();
      return;
    }
    changeOrder(entry,route,entered);
  }
  function changeOrder(entry:Order,route?:number,entered?:()=>void){
    const previous={levelId:s.levelId,moves:s.moves,held:s.held};
    const archive=s.moves.length&&!won(order().level,s.moves)&&state.writable&&!writesBlocked();
    if(archive&&!archiveDraft(levels,s,entry.level.id)){
      setText('switch-info','Не удалось добавить лист в архив. Освободите место или закончите печать.');
      return;
    }
    s.levelId=entry.level.id;
    s.moves=[...(s.album[s.levelId]??[])];
    keep();
    if(archive&&writeStatus!=='confirmed'){
      Object.assign(s,previous);
      setText('switch-info',el('warning').textContent+' Рабочий лист оставлен открытым.');
      btn('leave').disabled=true;
      offerDrafts();
      return;
    }
    // Keep the restoration visible until the campaign draft is safe.
    if(studio.active){
      parkSheet();
      studio.select(undefined);
      parked.delete(catalog.get(previous.levelId)!.level);
    }
    if(switchOrder.open)switchOrder.close();
    // Keep the clock and its focus intact if the player stays or archival fails.
    entered?.();
    setText('draft-status','');
    journey.select(route);
    album.select(entry);
    message='';
    hint=null;
    chooseFirst();
    render();
    focusOrder();
    motion.page();
    void sound.play(archive?'shelve':'page');
  }
  btn('stay').onclick=()=>switchOrder.close();
  btn('leave').onclick=()=>{if(pending)changeOrder(pending.entry,pending.route,pending.entered)};
  switchOrder.onclose=()=>{
    if(switchOrder.open)return;
    pending=undefined;
    btn('leave').disabled=false;
    updatePortal();
  };
  // Leaving the press to try a restoration must preserve the unprinted pose
  // and undo history, including a partially rotated plate in the campaign.
  const parked=new Map<Level,{selected:string|null,turn:Turn,redos:Move[],message:string,hint:Guidance|null,path:string}>();
  function parkSheet(){
    parked.set(level(),{selected,turn,redos:[...redos],message,hint,path:JSON.stringify(moves())});
  }
  function switchMode(index?:number){
    if(studio.active?.index===index){focusOrder();return}
    parkSheet();
    studio.select(index);
    const previous=parked.get(level());
    parked.delete(level());
    const restore=previous?.path===JSON.stringify(moves())?previous:undefined;
    message=restore?.message??'';
    hint=restore?.hint??null;
    if(restore)({selected,turn}=restore);
    else chooseFirst();
    // Mounting a different board normally clears the redo stack.
    mountOrder(level());
    if(restore)redos.push(...restore.redos);
    render();
    focusOrder();
    motion.page();
    void sound.play(index===undefined?'page':'restore');
  }
  const picker=mountPicker(studio,switchMode,updatePortal,()=>void sound.play('page'));
  btn('studio-open').onclick=btn('to-studio').onclick=picker;
  btn('back-to-order').onclick=()=>switchMode();
  const map=mountMap(catalog,journey,openLevel,updatePortal,(opening)=>{
    motion.map(opening);
    void sound.play(opening?'map':'page');
  });
  btn('trip-map').onclick=map.open;
  btn('trip-exit').onclick=()=>{
    journey.select();
    if(hint){hint=null;message=''}
    render();
    focusOrder();
    void sound.play('page');
  };
  btn('orders-open').onclick=()=>{
    if(studio.active)switchMode();
    el('album-title').focus();
    el('archive').scrollIntoView({block:'start',behavior:'instant'});
  };
  btn('master-find').onclick=()=>{
    for(let i=1;i<=levels.length;i++){
      const entry=catalog.orders[(order().index+i)%levels.length],l=entry.level;
      if(!mastery.has(l)&&(minimumLayers(l)??l.plates.length)<l.plates.length){
        openLevel(entry);
        return;
      }
    }
    setText('master-total','★ Собраны все знаки мастера!');
  };
  function selectPose(move:Move){
    const plate=level().plates.find(p=>p.id===move.id)!;
    selected=plate.id;
    turn=move.turn;
    hint=null;
    message=previewLabel(plate,turn,coverage(plate.mask,turn));
    render();
    motion.pose(btn('p-'+plate.id),0);
    void sound.play('select',plate.ink);
  }
  mountLens(sound,motion,updatePortal,()=>({
    level:level(),before:cells,stack:moves(),fixed:fixed(),clue:hint?.cell,
    remaining:(studio.active?.order.budget??level().plates.length)+fixed()-moves().length,
  }),move=>{
    selectPose(move);
    focusTool(btn('press'));
  });
  const trial=trialView(sound,motion,updatePortal);
  btn('try-print').onclick=()=>{
    if(!selected||btn('press').disabled)return;
    const stack=moves(),base=studio.active?.order.fixed??[];
    const left=(studio.active?.order.budget??level().plates.length)+base.length-stack.length;
    trial(level(),cells,{id:selected,turn},base,stack,left,(move,prepare)=>{
      if(stack===moves())printMove(move,false,prepare);
    });
  };
  const downloads=!__INKFOLD_YANDEX__&&!document.documentElement.hasAttribute('data-channel');
  const accepted=(l:Level)=>Object.hasOwn(s.album,l.id);
  // Returning to the sheet already on the press must preserve its route,
  // hint and undo stack. Only a different campaign order replaces the stop.
  function visitStamp(entry:Order){
    if(entry!==order())openLevel(entry);
    else if(studio.active)switchMode();
    else focusOrder();
  }
  mountPostage(catalog,studio,accepted,sound,motion,order,visitStamp,switchMode,updatePortal,downloads);
  const posters=exhibition(catalog,studio,accepted,sound,motion,updatePortal,downloads);
  btn('poster-win').onclick=btn('poster-open').onclick=()=>posters(level());
  preferences(sound,motion,safeStore,updatePortal);
  btn('press').onclick=e=>{
    if(e.detail<=1&&selected)printMove({id:selected,turn},false);
  };
  btn('redo').onclick=()=>{
    const move=redos.at(-1);
    if(move)printMove(move,true);
  };
  function printMove(move:Move,redo:boolean,prepare?:Move,manual=false){
    const stack=moves(),a=studio.active;
    if(won(level(),stack)||a&&stack.length>=fixed()+a.order.budget)return;
    const p=level().plates.find(p=>p.id===move.id);
    if(!p||stack.some(m=>m.id===p.id)||!p.turns.includes(move.turn))return;
    const next=[...stack,move];
    const ok=won(level(),next);
    if(redo)redos.pop();
    else redos.length=0;
    const wasDone=!a&&ok&&journey.current()?.done;
    const hadMedal=!a&&ok&&mastery.has(level());
    const firstWin=!a&&ok&&!Object.hasOwn(s.album,s.levelId);
    if(firstWin)s.album[s.levelId]=next.map(m=>({...m}));
    // Commit the move and album synchronously; no animation callback owns game state.
    record(next);
    if(firstWin){album.complete(order());practice.score()}
    if(!a&&ok)mastery.earn(level(),next);
    const medal=!a&&ok&&!hadMedal&&mastery.has(level());
    if(medal)awards();
    const finished=!a&&ok&&!wasDone&&journey.current()?.done;
    // Applying a plan spends exactly one turn. Prepare the second plate like
    // a normal selection without firing a second sound or cancelling the press.
    const ready=prepare&&!ok&&(!a||next.length<fixed()+a.order.budget)&&
      !next.some(m=>m.id===prepare.id)&&level().plates.find(q=>q.id===prepare.id&&q.turns.includes(prepare.turn));
    selected=ready?ready.id:null;
    if(ready)turn=prepare!.turn;
    hint=null;
    const previous=cells;
    message='Напечатано: '+p.title+'.'+(ready?' Выбрана «'+ready.title+'» · '+turn*90+'°.':'');
    render();
    const marks=coverage(p.mask,move.turn);
    let overprint=0;
    for(const i of marks)if(previous[i]!=='.'&&previous[i]!==p.ink)overprint++;
    motion.print(marks,ok,previous,manual);
    void sound.print(finished?'journey':medal?'master':ok?'win':'press',p.ink,marks.length,overprint);
    const target=ready?btn('press'):ok?completionTarget():
      (plates.querySelector('button:not(:disabled)') as HTMLButtonElement|null)??btn('undo');
    focusTool(target);
  };
  // Holding Enter must not activate the new focus, including a dialog's close button.
  document.querySelector('main')!.addEventListener('keydown',e=>{
    if(e.repeat&&e.key==='Enter'&&e.target instanceof HTMLButtonElement)e.preventDefault();
  });
  function completionTarget(){
    if(!el('practice-now').hidden){
      if(!btn('practice-next').hidden)return btn('practice-next');
      return btn(practice.passed()?'practice-return':'restart');
    }
    return btn(btn('next').hidden?'undo':'next');
  }
  function focusTool(target:HTMLButtonElement){
    target.focus({preventScroll:true});
    const {top,bottom}=target.getBoundingClientRect(), viewport=window.visualViewport;
    const visibleTop=viewport?.offsetTop??0;
    const visibleBottom=visibleTop+(viewport?.height??document.documentElement.clientHeight);
    // A nearest reveal can skip a button that fits but has a clipped focus outline.
    const {outlineStyle,outlineOffset,outlineWidth}=getComputedStyle(target);
    const outline=outlineStyle==='none'?0:Math.max(0,parseFloat(outlineOffset)+parseFloat(outlineWidth));
    const inset=outline+10; // Keep at least 8px beyond the outline despite viewport rounding.
    const above=top-inset-visibleTop, below=bottom+inset-visibleBottom;
    // Keep a newly printed area visible alongside the next available plate
    // whenever both fit. The button's focus outline always takes priority.
    if(target.classList.contains('plate')){
      const sheetTop=sheet.getBoundingClientRect().top-inset-visibleTop;
      if(sheetTop<0&&below<=sheetTop){
        window.scrollBy({top:Math.floor(sheetTop),behavior:'instant'});
        return;
      }
    }
    if(above<0)window.scrollBy({top:Math.floor(above),behavior:'instant'});
    else if(below>0)window.scrollBy({top:Math.ceil(below),behavior:'instant'});
  }
  function setAngle(angle:Turn){
    const p=level().plates.find(p=>p.id===selected);
    if(!p||angle===turn||btn('rotate').disabled||!p.turns.includes(angle))return;
    const old=turn;
    turn=angle;
    hint=null;
    message=previewLabel(p,turn,coverage(p.mask,turn));
    render();
    motion.pose(btn('p-'+p.id),rotationArc(old,turn));
    void sound.play('rotate',p.ink);
  }
  btn('rotate').onclick=()=>{
    const p=level().plates.find(p=>p.id===selected);
    if(p)setAngle(p.turns[(p.turns.indexOf(turn)+1)%p.turns.length]);
  };
  function lift(index:number,fromProof=false){
    const stack=moves(),split=liftLayers(stack,fixed(),index);
    if(!split)return;
    const m=stack[index];
    redos.push(...split.redo);
    record(split.keep);
    selected=m.id;
    turn=m.turn;
    hint=null;
    message=split.redo.length===1?'Последний слой снят.':'Снято слоёв — '+split.redo.length+'. Можно вернуть их по одному.';
    render();
    if(fromProof){
      motion.rewind(split.redo.length);
      void sound.play('rewind',level().plates.find(p=>p.id===m.id)!.ink);
    }else{
      motion.undo();
      void sound.play('undo');
    }
    focusTool(btn('press'));
  }
  btn('undo').onclick=()=>lift(moves().length-1);
  function restart(){
    if(!won(level(),moves()))return;
    redos.length=0;
    record(moves().slice(0,fixed()));
    hint=null;
    message=studio.active?'Основа сохранена. Начните заново.':'Прошлый оттиск остался в альбоме.';
    chooseFirst();
    render();
    motion.page();
    void sound.play('page');
    focusTool(btn('p-'+selected));
  };
  btn('restart').onclick=restart;
  btn('hint').onclick=()=>{
    const reveal=!!hint&&!hint.move, choice=selected?{id:selected,turn}:undefined;
    const goal=!studio.active&&journey.current()?.stop.master?minimumLayers(level())??undefined:undefined;
    hint=studio.active?restorationHint(studio.active.order,moves(),reveal,choice):guide(level(),moves(),reveal,choice,goal);
    if(!hint)return;
    message=hint.message;
    if(hint.move){
      // Only a verified continuation can promise the overwritten marks back.
      const {matched,previous}=rubbing(level(),cells,hint.move);
      if(matched<previous)
        message+=' Совпадений станет меньше ('+previous+' → '+matched+'). Следующие слои вернут перекрытые метки.';
    }
    render();
    void sound.play('hint');
    el('live').scrollIntoView({block:'nearest',behavior:'instant'});
  };
  let stopReplay=()=>{};
  window.addEventListener('xsen-channel-pause',()=>stopReplay());
  window.addEventListener('pagehide',()=>stopReplay());
  document.addEventListener('visibilitychange',()=>stopReplay());
  btn('compare').onclick=()=>{
    stopReplay();
    stopReplay=showProof(compare,level(),moves(),fixed(),(sheet,back)=>{
      motion.layer(sheet,back);
      void sound.play('peel');
    },studio.active?undefined:s.album[s.levelId]);
    const stack=moves(),current=level();
    prepareTrace(current,stack,fixed(),motion,sound,stopReplay,index=>{
      if(!compare.open||compare.inert||document.body.inert||moves()!==stack||level()!==current)return;
      stopReplay();
      compare.close();
      lift(index,true);
    });
    motion.compare();
    void sound.play('compare');
    updatePortal();
  };
  btn('close-proof').onclick=()=>compare.close();
  compare.onclose=()=>{
    if(!compare.open)stopReplay();
    updatePortal();
  };
  btn('next').onclick=()=>{
    if(studio.active){
      const next=studio.active.index+1;
      if(studio.orders()[next])switchMode(next);
    }else{
      const trip=journey.current();
      if(trip){
        if(!trip.met)restart();
        else if(trip.next)openLevel(trip.next,trip.index);
        else map.open();
        return;
      }
      const next=catalog.orders[order().index+1];
      if(next)openLevel(next);
    }
  };
  btn('ambience').onclick=()=>{
    ambience=!ambience;
    try {safeStore.setItem(ambienceKey,ambience?'1':'0')} catch { /* session only */ }
    render();
    void sound.play('toggle');
  };
  btn('sound').onclick=()=>{
    s.muted=!s.muted;
    if(s.muted)sound.silence();
    else void sound.play('toggle');
    keep();
    render();
  };
  btn('pattern').onclick=()=>{s.patterns=!s.patterns;keep();render()};
  function showDrafts(origin:'primary'|'historical'){
    if(studio.active||!state.writable||writesBlocked()||draftDialog.open)return;
    const request=openHeldDrafts(safeStore,levels,s,origin);
    setText('draft-status','');
    if(request.status!=='ready'){
      if(request.status==='stale'){writeStatus='conflict';showWarning();offerDrafts();}
      setText('draft-status',request.status==='empty'&&origin==='historical'?'Отдельных резервных черновиков нет.':draftMessage(request.status));return;
    }
    draftView=request;draftPage=0;setText('draft-error','');
    el('draft-historical-note').hidden=origin!=='historical';
    setText('draft-title',origin==='historical'?'Резервные черновики':'Восстановление черновика');draftList();
    draftDialog.showModal();draftSelect.focus();if(__INKFOLD_YANDEX__)portal?.update(false);
  }
  btn('draft-open').onclick=()=>showDrafts('primary');
  btn('draft-backup-open').onclick=()=>showDrafts('historical');
  window.addEventListener('storage',e=>{
    if(e.key===SLOTS[1]||e.key===null){probeBackup();offerDrafts();}
    if(e.key===null||e.key.startsWith(MASTERY_KEY)){
      mastery.refresh();awards();map.refresh();render();
    }
  });
  draftSelect.onchange=draftDetails;
  btn('draft-prev').onclick=()=>{if(draftPage>0){draftPage--;draftList();draftSelect.focus();}};
  btn('draft-next').onclick=()=>{
    if(draftView&&(draftPage+1)*draftPageSize<draftView.choices.length){draftPage++;draftList();draftSelect.focus();}
  };
  btn('draft-cancel').onclick=()=>draftDialog.close();
  draftDialog.onclose=()=>{if(!draftDialog.open){draftView=null;setText('draft-error','');updatePortal();}};
  btn('draft-apply').onclick=()=>{
    if(!draftView||!draftSelect.value||writesBlocked())return;
    const selectedDraft=Number(draftSelect.value);
    const result=confirmHeldDraft(safeStore,levels,s,draftView,selectedDraft);
    if(result.status!=='restored'){
      if(result.status==='stale'||result.status==='unknown'){
        writeStatus=result.status==='unknown'?'uncertain':'conflict';showWarning();offerDrafts();setText('draft-status',draftMessage(result.status));
        btn('draft-apply').disabled=true;draftSelect.disabled=true;
      }
      setText('draft-error',draftMessage(result.status));return;
    }
    // Update the workspace only after exact primary read-back. Album receipts are not changed.
    Object.assign(s,result.s);writeStatus='confirmed';
    const loaded=loadSession(safeStore,levels);state.warning=loaded.warning;state.writable=loaded.writable;
    journey.select();mastery.refresh();awards();
    redos.length=0;album.select(order());chooseFirst();hint=null;
    message='Черновик восстановлен. Можно продолжить печать.';
    draftDialog.close();render();focusOrder();motion.page();void sound.play('restore');
  };
  const practice=practiceDesk(catalog,(entry,star)=>star?mastery.has(entry.level):Object.hasOwn(s.album,entry.level.id),
    (entry,enter)=>openLevel(entry,undefined,enter),card=>{
      motion.trace(card,el('practice-list'),true);
      void sound.play('page');
    });
  const album=mountAlbum(el('album'),catalog,Object.keys(s.album),order(),openLevel,()=>void sound.play('page'),o=>mastery.has(o.level));
  awards();
  chooseFirst();
  render();
  // A modal escapes inert ancestors. Restore it only once the platform
  // has enabled input, including after a reload in the middle of a puzzle.
  if(__INKFOLD_YANDEX__)portal=installYandexPreview(playing(),()=>{
    folio.cancel();
    glass.cancel();
    binding.cancel();
    roller.cancel();
    cancelCarry();
    stopReplay();
    sound.silence();
    motion.cancel();
  },resumePuzzle);
  else resumePuzzle();
}
