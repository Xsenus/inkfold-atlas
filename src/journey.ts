import type {Campaign,Order} from './campaign.js';
import type {Session} from './save.js';
import {SLOTS} from './save.js';
import {routes} from './routes.js';
import type {Level} from './core.js';

// Only the selected itinerary belongs to this tab. Progress is derived from
// verified campaign and master proofs, so there is no second progress counter.
export function createJourney(catalog:Campaign,s:Session,hasMedal:(level:Level)=>boolean,
    tab:Pick<Storage,'getItem'|'setItem'>){
  const key=SLOTS[0]+'.route.v1';
  const entry=(n:number)=>catalog.orders[n-1];
  const completed=(stop:{order:number,master:boolean})=>{
    const level=entry(stop.order)?.level;
    return !!level&&(stop.master?hasMedal(level):Object.hasOwn(s.album,level.id));
  };
  let active:number|undefined,stored='';
  function valid(index:number){
    return routes[index]?.stops.some(stop=>entry(stop.order)?.level.id===s.levelId);
  }
  try{
    stored=tab.getItem(key)??'';
    const id=Number(stored);
    if(Number.isInteger(id)&&String(id)===stored&&valid(id))active=id;
  }catch{ /* tab storage is optional */ }

  function select(index?:number){
    const next=index!==undefined&&valid(index)?index:undefined;
    active=next;
    // Another tab can change the campaign sheet while this tab retains its
    // itinerary. An explicit album selection must also clear a stale value.
    const value=next===undefined?'':String(next);
    if(value!==stored){
      try{tab.setItem(key,value);stored=value}catch{ /* in memory */ }
    }
  }
  function progress(index:number){
    const route=routes[index],flags=route.stops.map(completed);
    const count=flags.filter(Boolean).length;
    return {route,flags,count,done:count===flags.length};
  }
  function current(){
    if(active===undefined||!valid(active))return;
    const {route,flags,count,done}=progress(active);
    const i=route.stops.findIndex(stop=>entry(stop.order).level.id===s.levelId);
    // Let a player start midway, skip prior wins, then wrap around once.
    let next:Order|undefined;
    for(let offset=1;offset<flags.length;offset++){
      const j=(i+offset)%flags.length;
      if(!flags[j]){next=entry(route.stops[j].order);break}
    }
    return {route,index:active,stop:route.stops[i],number:i+1,met:flags[i],next,count,done};
  }
  return {select,current,progress};
}
