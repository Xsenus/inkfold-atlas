import {sheetStayed,watchTravel} from './pointer-travel.js';
import {inks,type Cell,type Level,type Move,type Plate,type Turn} from './core.js';
import {clearGrip,onSheet,stencil} from './plate.js';
import {grid,miniature,type workshopMotion} from './print.js';
import {rubbing} from './rubbing.js';
import {describePreview} from './preview.js';
import type {createWorkshopSound} from './sound.js';

type CarryState={level:Level;before:readonly Cell[];plate:Plate;turn:Turn};

export function angleRack(choose:(turn:Turn)=>void){
  const tray=document.getElementById('angles')!;
  let current:Plate|undefined;
  let buttons:HTMLButtonElement[]=[];
  function draw(plate:Plate|undefined,turn:Turn){
    if(plate?.turns.length===1)plate=undefined;
    if(plate!==current){
      current=plate;
      const part=plate;
      buttons=part?part.turns.map((angle,i)=>{
        const n=part.mask.length;
        const b=document.createElement('button'),shape=stencil(part,angle);
        const glyph=miniature(n,shape);
        const indices=shape.flatMap((c,j)=>c==='.'?[]:[j]);
        b.id='angle-'+angle;
        b.append(glyph,angle*90+'°');
        b.setAttribute('aria-label',part.title+', '+angle*90+'°. '+describePreview(indices,n));
        b.onclick=()=>choose(angle);
        b.onkeydown=e=>{
          if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
          const last=buttons.length-1;
          let next=i;
          if(e.key==='ArrowRight')next=i===last?0:i+1;
          else if(e.key==='ArrowLeft')next=i?i-1:last;
          else if(e.key==='Home')next=0;
          else if(e.key==='End')next=last;
          else return;
          e.preventDefault();
          buttons[next].focus({preventScroll:true});
          choose(part.turns[next]);
        };
        return b;
      }):[];
      tray.replaceChildren(...buttons);
      tray.hidden=!part;
    }
    if(plate)buttons.forEach((b,i)=>{
      const active=turn===plate.turns[i];
      b.setAttribute('aria-pressed',String(active));
      b.tabIndex=active?0:-1;
    });
  }
  return draw;
}

// Dragging is opt-in via the miniature alone. The rest of the plate
// remains a native button and a scroll surface on small touch screens.
export function carryPlates(rack:HTMLElement,sheet:HTMLElement,
    motion:ReturnType<typeof workshopMotion>,sound:ReturnType<typeof createWorkshopSound>,
    read:(id:string)=>CarryState|undefined,commit:(move:Move)=>void){
  const banner=document.getElementById('carry-note')!;
  const bench=sheet.closest('.bench')!;
  const blocked=()=>document.hidden||!!sheet.closest('[inert]')||!!document.querySelector('dialog[open]');
  type Grip={pointer:number;button:HTMLButtonElement;x:number;y:number;state:CarryState};
  type Flight={rect:DOMRect;die:HTMLElement;proof:HTMLElement;notice:string;on:boolean};
  let grip:Grip|undefined,flight:Flight|undefined;
  let ignoreClick=false;
  function cancel(){
    const g=grip,f=flight;
    if(!g)return;
    grip=flight=undefined;
    if(g.button.hasPointerCapture(g.pointer))g.button.releasePointerCapture(g.pointer);
    if(f){
      motion.cancel();
      f.die.remove();
      f.proof.remove();
      banner.hidden=true;
      bench.classList.remove('carrying','registered');
      g.button.classList.remove('lifted');
    }
  }
  function lift(g:Grip){
    const {level,plate,before,turn}=g.state,n=level.target.length;
    motion.cancel();
    const rect=sheet.querySelector('.grid')!.getBoundingClientRect();
    const die=document.createElement('div');
    die.id='carried-plate';
    die.setAttribute('aria-hidden','true');
    die.append(miniature(n,stencil(plate,turn)));
    const sample=rubbing(level,before,{id:plate.id,turn});
    const proof=grid('',sample.cells,n);
    proof.id='carry-proof';
    proof.setAttribute('aria-hidden','true');
    proof.hidden=true;
    proof.style.width=rect.width+'px';
    proof.style.left=rect.left+'px';
    proof.style.top=rect.top+'px';
    sample.changes.forEach((kind,i)=>{
      if(kind!=='outside')proof.children[i].classList.add('new-ink');
    });
    document.body.append(die,proof);
    ignoreClick=true;
    banner.hidden=false;
    banner.textContent='Совместите пластину с правым листом';
    bench.classList.add('carrying');
    g.button.classList.add('lifted');
    void sound.play('pickup',plate.ink);
    return {rect,die,proof,on:false,notice:'Совпадения '+sample.previous+' → '+sample.matched+' · Отпустите для печати'};
  }
  function move(e:PointerEvent){
    const g=grip;
    if(!g||e.pointerId!==g.pointer)return;
    const up=e.type==='pointerup',x=e.clientX,y=e.clientY;
    if(blocked()||g.button.disabled){cancel();return}
    if(!flight){
      // A tap, even with a little finger jitter, keeps native selection.
      if(up){cancel();return}
      if(!clearGrip(x-g.x,y-g.y))return;
      flight=lift(g);
    }
    const f=flight,{plate,turn}=g.state;
    const hit=onSheet(x,y,f.rect);
    if(up){
      // A quick release may reach the sheet between two sampled moves.
      const allow=hit&&sheetStayed(sheet,f.rect)&&document.elementFromPoint(x,y)?.closest('#sheet')===sheet;
      cancel();
      if(allow)commit({id:plate.id,turn});
      else void sound.play('withdraw',plate.ink);
      return;
    }
    if(hit!==f.on){
      f.on=hit;
      f.die.hidden=hit;
      f.proof.hidden=!hit;
      bench.classList.toggle('registered',hit);
      if(hit){
        banner.textContent=f.notice;
        motion.register(f.proof);
        void sound.play('register',plate.ink);
      }else{
        banner.textContent='Отпустите вне листа для отмены';
        motion.cancel();
      }
    }
    if(!hit)f.die.style.transform='translate3d('+x+'px,'+y+'px,0)';
  }
  rack.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||grip||blocked()||!(e.target instanceof Element))return;
    const button=e.target.closest('.miniature')?.closest<HTMLButtonElement>('.plate:enabled');
    if(!button)return;
    const state=read(button.id.slice(2));
    if(!state)return;
    try{button.setPointerCapture(e.pointerId)}catch{return}
    grip={state,button,pointer:e.pointerId,x:e.clientX,y:e.clientY};
  });
  rack.addEventListener('pointermove',move);
  // Keep an active transfer out of native fling and compatibility-tap
  // handling. Ordinary taps and scrolling on the labels remain native.
  rack.addEventListener('touchmove',e=>{
    if(flight&&e.cancelable)e.preventDefault();
  },{passive:false});
  rack.addEventListener('pointerup',move);
  for(const name of ['pointercancel','lostpointercapture'] as const)
    rack.addEventListener(name,e=>{if(grip?.pointer===e.pointerId)cancel()});
  // Pointer capture may synthesize a click on the source after release,
  // even if Escape cancelled the drag. Do not consume keyboard activation.
  rack.addEventListener('click',e=>{
    if(ignoreClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();ignoreClick=false}
  },true);
  document.addEventListener('pointerdown',e=>{
    if(grip&&grip.pointer!==e.pointerId)cancel();
    if(e.isPrimary)ignoreClick=false;
  },true);
  window.addEventListener('keydown',cancel,true);
  for(const name of ['blur','resize','pagehide','xsen-channel-pause'])window.addEventListener(name,cancel);
  watchTravel(cancel);
  document.addEventListener('focusin',e=>{
    if(grip&&e.target!==grip.button)cancel();
  });
  document.addEventListener('visibilitychange',cancel);
  return cancel;
}
