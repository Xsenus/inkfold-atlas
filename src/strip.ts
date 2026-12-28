import type {Shift} from './engravings.js';
import type {workshopMotion} from './print.js';

type Drag={
  id:number; x:number; y:number; r:DOMRect; n:number;
  tiles:HTMLElement[]; axis?:Shift['axis']; line:number; progress:number;
};

// A drag moves only the view. Lock the axis once, and never use the release
// position to pick a different strip from the one the player took hold of.
export function stripGesture(board:HTMLElement,motion:ReturnType<typeof workshopMotion>,
    size:()=>number,play:(move:Shift,progress:number)=>void,foley:(cue:'lift'|'settle')=>void){
  let active:Drag|undefined;
  function clear(snap=false){
    const d=active;
    if(!d)return;
    active=undefined;
    if(board.hasPointerCapture(d.id))board.releasePointerCapture(d.id);
    if(!d.axis)return;
    const from=d.tiles[0].style.transform;
    for(const tile of d.tiles){
      tile.style.removeProperty('transform');
      tile.classList.remove('held');
      if(!snap)tile.classList.remove('wrap');
    }
    if(snap){
      if(from)motion.returnStrip(d.tiles,from);
      foley('settle');
    }
  }
  board.onpointerdown=e=>{
    if(active||!e.isPrimary||e.button!==0)return;
    const n=size();
    if(!n)return;
    const r=board.getBoundingClientRect();
    if(!r.width||!r.height)return;
    board.setPointerCapture(e.pointerId);
    active={id:e.pointerId,x:e.clientX,y:e.clientY,r,n,tiles:[],line:0,progress:0};
  };
  function move(e:PointerEvent,d:Drag){
    const {r,n}=d,dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.axis){
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return;
      motion.cancel();
      const row=Math.abs(dx)>Math.abs(dy);
      d.axis=row?'row':'column';
      const p=row?(d.y-r.top)/r.height:(d.x-r.left)/r.width;
      d.line=Math.max(0,Math.min(n-1,Math.floor(p*n)));
      board.querySelector('.wrap')?.classList.remove('wrap');
      for(let i=0;i<n;i++){
        const tile=board.children[row?d.line*n+i:i*n+d.line] as HTMLElement;
        tile.classList.add('held');
        d.tiles.push(tile);
      }
      foley('lift');
    }
    const row=d.axis==='row';
    const v=(row?dx/r.width:dy/r.height)*n;
    d.progress=Math.max(-1,Math.min(1,v));
    const edge=d.progress>0?n-1:0;
    const wrap=(edge?-1:1)*n*100;
    board.style.setProperty('--wrap',row?'translateX('+wrap+'%)':'translateY('+wrap+'%)');
    const transform=(row?'translateX(':'translateY(')+(d.progress*100)+'%)';
    for(const [i,tile] of d.tiles.entries()){
      tile.classList.toggle('wrap',i===edge);
      tile.style.transform=transform;
    }
  }
  board.onpointermove=e=>{
    if(active?.id===e.pointerId)move(e,active);
  };
  board.onpointerup=e=>{
    const d=active;
    if(!d||e.pointerId!==d.id)return;
    if(!size()){clear();return}
    move(e,d);
    if(!d.axis||Math.abs(d.progress)<Math.max(.17,12*d.n/d.r.width)){
      clear(true);
      return;
    }
    clear();
    play({axis:d.axis,line:d.line,dir:d.progress>0?1:-1},Math.abs(d.progress));
  };
  board.onpointercancel=board.onlostpointercapture=e=>{if(active?.id===e.pointerId)clear()};
  window.addEventListener('resize',()=>clear());
  window.addEventListener('blur',()=>clear());
  return ()=>clear();
}
