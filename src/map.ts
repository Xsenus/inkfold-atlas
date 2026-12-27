import type {Campaign,Order} from './campaign.js';
import type {createJourney} from './journey.js';
import {routes} from './routes.js';
import type {Cell} from './core.js';
import {miniature} from './print.js';
import {minimumLayers} from './guidance.js';

const points=[[8,66],[19,29],[31,65],[44,30],[56,69],[68,34],[80,66],[92,31],
              [13,63],[38,31],[62,66],[87,31]];
export function mountMap(catalog:Campaign,journey:ReturnType<typeof createJourney>,
    visit:(order:Order,route:number)=>void,update:()=>void,turn:(open:boolean)=>void){
  const node=(id:string)=>document.getElementById(id)!;
  const button=(id:string)=>node(id) as HTMLButtonElement;
  const dialog=node('route-map') as HTMLDialogElement;
  const pins=node('pins'),stops=node('stops');
  let page=0;
  const pinButtons=routes.map((route,i)=>{
    const b=document.createElement('button');
    b.id='route-'+(i+1);
    b.style.left=points[i][0]+'%';
    b.style.top=points[i][1]+'%';
    b.textContent=String(i+1);
    b.title=route.title;
    b.setAttribute('aria-controls','stops');
    b.onclick=()=>{page=i;draw();turn(false)};
    return b;
  });
  pins.replaceChildren(...pinButtons);
  const mainland=button('map-mainland'),island=button('map-island');
  const selected=[0,8];
  function switchPage(side:number){
    if(Number(page>=8)===side)return;
    page=selected[side];
    draw();
    turn(true);
  }
  mainland.onclick=()=>switchPage(0);
  island.onclick=()=>switchPage(1);
  function draw(){
    const second=page>=8;
    selected[Number(second)]=page;
    mainland.setAttribute('aria-pressed',String(!second));
    island.setAttribute('aria-pressed',String(second));
    dialog.classList.toggle('islands',second);
    const {route,flags,count,done}=journey.progress(page);
    const index=flags.indexOf(false);
    for(const [i,b] of pinButtons.entries()){
      b.hidden=(i>=8)!==second;
      const {route:r,count:n,done:clear}=journey.progress(i);
      b.setAttribute('aria-label',(i+1)+'. '+r.title+' · '+n+' из '+r.stops.length);
      b.setAttribute('aria-pressed',String(i===page));
      b.classList.toggle('charted',clear);
    }
    node('route-heading').textContent=route.title;
    node('route-intro').textContent=route.intro;
    node('route-score').textContent=(done?'✓ Пройдено ':'')+count+' из '+route.stops.length;
    const go=button('follow');
    go.hidden=done;
    if(!done){
      go.textContent=(count?'Продолжить':'Начать')+' с № '+route.stops[index].order+' →';
      go.onclick=()=>choose(index);
    }
    function choose(i:number){
      const entry=catalog.orders[route.stops[i].order-1];
      dialog.close();
      visit(entry,page);
    }
    stops.replaceChildren(...route.stops.map((stop,i)=>{
      const {level}=catalog.orders[stop.order-1];
      const b=document.createElement('button'),label=document.createElement('span'),meta=document.createElement('small');
      b.id='stop-'+(i+1);
      b.classList.toggle('finished',flags[i]);
      b.onclick=()=>choose(i);
      if(i===index)b.setAttribute('aria-current','step');
      label.textContent=(flags[i]?'✓ ':'')+level.title;
      meta.textContent='№ '+stop.order+' · '+(stop.master?'★ Минимум '+minimumLayers(level):'Любое решение');
      label.append(meta);
      b.append(miniature(level.target.length,level.target.join('').split('') as Cell[]),label);
      return b;
    }));
  }
  const open=()=>{
    page=journey.current()?.index??page;
    draw();
    dialog.showModal();
    dialog.scrollTop=0;
    update();
    turn(true);
  };
  button('routes-open').onclick=open;
  button('route-close').onclick=()=>dialog.close();
  dialog.onclose=update;
  function refresh(){
    if(!dialog.open)return;
    const focused=document.activeElement;
    const stop=focused&&stops.contains(focused)?focused.id:undefined;
    draw();
    // A medal from another tab updates the map while a keyboard user may
    // already be choosing a stop. Keep that choice and the scroll position.
    if(stop)button(stop).focus({preventScroll:true});
    else if(focused===button('follow')&&button('follow').hidden)pinButtons[page].focus();
  }
  return {open,refresh};
}
