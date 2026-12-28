import {sheetStayed,watchTravel} from './pointer-travel.js';
import type {Cell,Level,Move} from './core.js';
import {grid,type workshopMotion} from './print.js';
import {rubbing} from './rubbing.js';
import type {createWorkshopSound} from './sound.js';

type Sheet={level:Level;before:readonly Cell[];move:Move};

export function mountRoller(sheet:HTMLElement,sound:ReturnType<typeof createWorkshopSound>,
    motion:ReturnType<typeof workshopMotion>,read:()=>Sheet|null,commit:(move:Move)=>void){
  const figure=sheet.parentElement!;
  const handle=document.createElement('div');
  handle.id='roll-handle';
  handle.tabIndex=0;
  handle.setAttribute('role','slider');
  handle.setAttribute('aria-orientation','vertical');
  handle.setAttribute('aria-label','Ручной валик');
  handle.setAttribute('aria-valuemin','0');
  handle.setAttribute('aria-valuemax','100');
  handle.setAttribute('aria-controls',sheet.id);
  const help=document.createElement('span');
  help.id='roll-help';
  help.className='album-sr';
  help.textContent='Проведите валик до нижнего края и отпустите. С клавиатуры прокатите стрелками вниз или вправо до конца и нажмите Enter. Для отмены нажмите Escape.';
  handle.setAttribute('aria-describedby',help.id);
  handle.title=help.textContent;
  const part=(name:string)=>{
    const node=document.createElement('span');
    node.className='roll-'+name;
    node.setAttribute('aria-hidden','true');
    handle.append(node);
    return node;
  };
  part('yoke');
  part('drum');
  part('bearing left');
  part('bearing right');
  const grip=part('grip');
  figure.classList.add('roll-station');
  figure.append(handle,help);
  handle.hidden=true;

  type Pass=Sheet&{id:number|null;start:number;bounds:DOMRect;travel:number;overlay:HTMLElement;
    amount:number;row:number};
  let pass:Pass|undefined;
  function cancel(){
    if(pass){
      const {id,overlay}=pass;
      pass=undefined;
      if(id!==null&&handle.hasPointerCapture(id))handle.releasePointerCapture(id);
      overlay.remove();
      handle.classList.remove('rolling','at-stop','by-pointer');
      handle.removeAttribute('style');
    }
    const state=read();
    handle.hidden=!state;
    if(state){
      handle.dataset.ink=state.level.plates.find(p=>p.id===state.move.id)?.ink;
      grip.textContent='Тяните ↓';
      handle.setAttribute('aria-valuenow','0');
      handle.setAttribute('aria-valuetext','Начало листа');
    }
  }
  const canPlay=()=>!document.hidden&&!handle.closest('[inert]')&&!document.querySelector('dialog[open]');
  function start(id:number|null,y:number){
    const state=read();
    if(!state||pass||!canPlay())return false;
    motion.cancel();
    const {level,move,before}=state;
    const bounds=sheet.querySelector('.grid')!.getBoundingClientRect();
    if(!bounds.height)return false;
    const origin=figure.getBoundingClientRect();
    const drum=handle.querySelector('.roll-drum')!.getBoundingClientRect();
    const travel=bounds.bottom-(drum.top+drum.height/2);
    const overlay=grid('',rubbing(level,before,move).cells,level.target.length);
    overlay.classList.add('roll-impression');
    overlay.setAttribute('aria-hidden','true');
    overlay.style.top=bounds.top-origin.top+'px';
    overlay.style.left=bounds.left-origin.left+'px';
    overlay.style.width=bounds.width+'px';
    figure.append(overlay);
    pass={level,move:{...move},before:[...before],id,start:y,bounds,travel,overlay,amount:0,row:0};
    handle.classList.add('rolling');
    handle.classList.toggle('by-pointer',id!==null);
    void sound.play('grip',level.plates.find(p=>p.id===move.id)!.ink);
    return true;
  }
  function valid(p:Pass){
    const state=read();
    if(state&&p.level===state.level&&state.move.id===p.move.id&&state.move.turn===p.move.turn&&
       p.before.length===state.before.length&&p.before.every((c,i)=>c===state.before[i])&&
       canPlay())return true;
    cancel();
    return false;
  }
  function roll(p:Pass,amount:number){
    if(!valid(p))return;
    const value=Math.min(1,Math.max(0,amount));
    const stop=value>=.94;
    const distance=value*p.travel;
    const reveal=Math.max(0,p.bounds.height-(1-value)*p.travel);
    const row=Math.round(reveal/p.bounds.height*p.level.target.length);
    if(row!==p.row){
      const direction=row>p.row?'down':'up';
      void sound.play('roller',p.level.plates.find(plate=>plate.id===p.move.id)!.ink,direction,Math.max(row,p.row));
      p.row=row;
    }
    p.amount=value;
    p.overlay.style.clipPath='inset(0 0 '+(p.bounds.height-reveal)+'px)';
    handle.style.transform='translateY('+distance+'px)';
    if(motion.enabled()){
      handle.style.setProperty('--roll-spin',distance/8+'rad');
      handle.style.setProperty('--roll-groove',-(distance%6)+'px');
    }
    handle.classList.toggle('at-stop',stop);
    const percent=Math.round(value*100);
    grip.textContent=stop?(p.id===null?'Enter ↵':'Отпустите'):percent+' %';
    handle.setAttribute('aria-valuenow',String(percent));
    handle.setAttribute('aria-valuetext',stop?(p.id===null?'Нажмите Enter для печати':'Отпустите для печати'):percent+' %');
  }
  function finish(p:Pass){
    if(!valid(p))return;
    cancel();
    if(p.amount>=.94&&(p.id===null||sheetStayed(sheet,p.bounds)))commit(p.move);
  }

  handle.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||pass)return;
    e.preventDefault();
    handle.focus({preventScroll:true});
    if(!start(e.pointerId,e.clientY))return;
    try{handle.setPointerCapture(e.pointerId);}catch{cancel();}
  });
  function move(e:PointerEvent){
    const p=pass;
    if(!p||p.id!==e.pointerId)return;
    const {left,right,bottom,width}=p.bounds;
    if(e.clientX<left-width*.2||e.clientX>right+width*.2||e.clientY>bottom+width*.45){
      cancel();return;
    }
    roll(p,(e.clientY-p.start)/(bottom-p.start));
    if(e.type==='pointerup'&&pass===p)finish(p);
  }
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',move);
  for(const event of ['pointercancel','lostpointercapture'] as const)
    handle.addEventListener(event,e=>{if(pass?.id===e.pointerId)cancel();});
  document.addEventListener('pointerdown',e=>{if(pass&&pass.id!==e.pointerId)cancel();},true);
  handle.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||pass&&pass.id!==null)return;
    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(e.key))return;
    e.preventDefault();
    if(e.key==='Home'){cancel();return;}
    if(e.key==='Enter'||e.key===' '){
      if(!e.repeat&&pass&&pass.amount>=.94)finish(pass);
      return;
    }
    if(!pass&&!start(null,0))return;
    const p=pass!;
    const step=e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1;
    roll(p,e.key==='End'?1:p.amount+step/p.level.target.length);
  });
  const stop=()=>{if(pass)cancel()};
  window.addEventListener('keydown',e=>{if(e.key==='Escape')stop()});
  for(const event of ['blur','resize','pagehide','xsen-channel-pause'])window.addEventListener(event,stop);
  // Focus scrolling is expected on keyboard navigation. Cancel only pointer
  // travel if the viewport moves away from the captured origin.
  watchTravel(()=>{if(pass&&pass.id!==null)cancel()});
  document.addEventListener('visibilitychange',stop);
  handle.addEventListener('blur',stop);
  return {cancel};
}
