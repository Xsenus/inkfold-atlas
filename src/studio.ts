import type {Campaign} from './campaign.js';
import {won,type Move} from './core.js';
import {restorations,type Restoration} from './restoration.js';
import {SLOTS} from './save.js';

type StoragePair = Pick<Storage,'getItem'|'setItem'>;
// The platform packager scopes SLOTS[0] to the current game and channel.
const prefix = SLOTS[0]+'.restoration.v1.';
const key = (r:Restoration)=>prefix+r.level.id+'.'+r.level.revision;
const open = prefix+'open';

function read(store:StoragePair,k:string){
  try {return store.getItem(k)} catch {return null}
}
function write(store:StoragePair,k:string,value:string){
  try {
    store.setItem(k,value);
    return store.getItem(k)===value;
  } catch {return false}
}

// The fixed underprint belongs to the puzzle. Never take it from a save.
// Only the player's moves are stored, and a permanent proof must win.
function decode(r:Restoration,raw:string|null,proof:boolean):Move[]|undefined{
  if(!raw||raw.length>1024)return;
  try {
    const value:unknown=JSON.parse(raw);
    if(!Array.isArray(value)||value.length>r.budget)return;
    const moves=[...r.fixed];
    for(const item of value){
      if(typeof item?.id!=='string'||!Number.isInteger(item.turn)||won(r.level,moves))return;
      moves.push({id:item.id,turn:item.turn});
    }
    if(won(r.level,moves)||!proof)return moves;
  }catch{ /* malformed or illegal transcript */ }
}

export function createStudio(catalog:Campaign,storage:StoragePair,tab:StoragePair){
  let list:Restoration[]|undefined;
  const orders=()=>list??=restorations(catalog);
  let active:{index:number,order:Restoration,moves:Move[]}|undefined;
  // Each tab can independently work on unfinished sheets. A solved sheet has
  // its own permanent key, so another tab cannot discard unrelated victories.
  const attempts=new Map<Restoration,Move[]>();
  const completed=new Map<Restoration,Move[]>();
  function proof(r:Restoration){
    const saved=completed.get(r)??decode(r,read(storage,key(r)),true);
    if(saved)completed.set(r,saved);
    return saved;
  }
  function draft(r:Restoration){
    return attempts.get(r)??decode(r,read(tab,key(r)),false);
  }
  let notice='';
  function select(index:number|undefined){
    const order=index===undefined?undefined:orders()[index];
    active=order&&index!==undefined?{index,order,moves:draft(order)??proof(order)??[...order.fixed]}:undefined;
    notice=write(tab,open,order?key(order):'')?'':'Не удалось запомнить выбранный режим в этой вкладке.';
  }
  const last=read(tab,open);
  if(last){
    const index=orders().findIndex(r=>key(r)===last);
    if(index>=0)select(index);
  }
  return {
    orders,select,
    get active(){return active},
    get notice(){return notice},
    progress(){
      return orders().map(r=>{
        const path=draft(r);
        return {done:!!proof(r)||!!path&&won(r.level,path),started:(path?.length??0)>r.fixed.length};
      });
    },
    record(moves:Move[]){
      if(!active)return;
      const {order:r}=active;
      if(r.fixed.some((m,i)=>moves[i]?.id!==m.id||moves[i].turn!==m.turn))
        throw Error('Cannot change the restoration base');
      const encoded=JSON.stringify(moves.slice(r.fixed.length));
      const checked=decode(r,encoded,false);
      if(!checked)throw Error('Illegal restoration attempt');
      active.moves=checked;
      attempts.set(r,checked);
      notice=write(tab,key(r),encoded)?'':'После перезагрузки попытка может потеряться.';
      if(won(r.level,checked)){
        if(!decode(r,read(storage,key(r)),true)&&!write(storage,key(r),encoded))
          notice='Не удалось сохранить победу на устройстве. Отметка доступна до перезагрузки.';
        completed.set(r,checked);
      }
    }
  };
}
