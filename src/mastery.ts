import {packedPlates} from './packed-plates.js';
import type {Campaign} from './campaign.js';
import {won,type Level,type Move} from './core.js';
import {minimumLayers} from './guidance.js';
import {SLOTS,type Session} from './save.js';

// One marker avoids scanning the catalog on a fresh profile. Each order has
// its own write-once proof so two tabs never replace each other's collection.
export const MASTERY_KEY=SLOTS[0]+'.mastery.v1';
const key=(l:Level)=>MASTERY_KEY+'.'+l.id+'.'+l.revision;
const unavailable='Не удалось проверить запись знаков мастера. Новые знаки могут исчезнуть после перезагрузки.';
const protectedData='Некоторые записи знаков мастера не распознаны. Они оставлены без изменений.';

function qualifies(l:Level,moves:unknown):moves is Move[]{
  if(!Array.isArray(moves)||!moves.length||moves.length>=l.plates.length)return false;
  try{return won(l,moves)&&minimumLayers(l)===moves.length;}
  catch{return false;}
}

function verified(l:Level,raw:string):boolean{
  if(raw.length>1024)return false;
  try{
    const moves:unknown=JSON.parse(raw);
    return qualifies(l,moves)&&moves.every(m=>Object.keys(m).length===2);
  }catch{return false;}
}

export function createMastery(catalog:Campaign,s:Session,storage:Pick<Storage,'getItem'|'setItem'>){
  // Never replace an album's first win with a shorter replay.
  const local=new Set<Level>();
  let visible=new Set<Level>(),notice='';
  function accept(id:string,moves:unknown,revision?:number){
    const level=catalog.get(id)?.level;
    if(level&&!local.has(level)&&(revision===undefined||revision===level.revision)&&qualifies(level,moves))
      local.add(level);
  }
  function refresh(){
    for(const id of Object.keys(s.album))accept(id,s.album[id]);
    if(s.moves.length)accept(s.levelId,s.moves);
    // V2 retains alternate victories alongside unverified data in the archive.
    for(const h of s.held){
      const v=h.value;
      if(h.kind==='album'&&v&&typeof v==='object'&&'revision' in v&&typeof v.revision==='number'&&'moves' in v)
        accept(h.id,v.moves,v.revision);
    }
    const next=new Set(local);
    notice='';
    try{
      const version=storage.getItem(MASTERY_KEY);
      if(version==='1'){
        for(const {level} of catalog.orders){
          if(next.has(level)||(packedPlates(level)??level.plates).length<2)continue;
          const raw=storage.getItem(key(level));
          if(raw===null)continue;
          if(verified(level,raw))next.add(level);
          else notice=protectedData;
        }
      }else if(version!==null)notice=protectedData;
      visible=next;
    }catch{
      for(const l of next)visible.add(l);
      notice=unavailable;
    }
  }
  function write(k:string,value:string){
    // Recheck before writing. A different tab may already own this key.
    const current=storage.getItem(k);
    if(current===value)return;
    if(current!==null)throw Error('Mastery record changed');
    try{storage.setItem(k,value);}catch{/* A storage adapter can throw after committing. */}
    if(storage.getItem(k)!==value)throw Error('Unconfirmed mastery proof');
  }
  function earn(level:Level,moves:Move[]){
    if(catalog.get(level.id)?.level!==level||!qualifies(level,moves))return;
    local.add(level);
    visible.add(level);
    try{
      const version=storage.getItem(MASTERY_KEY);
      if(version===null)write(MASTERY_KEY,'1');
      else if(version!=='1'){notice=protectedData;return;}
      const k=key(level),previous=storage.getItem(k);
      if(previous!==null){
        if(!verified(level,previous))notice=protectedData;
        return;
      }
      const raw=JSON.stringify(moves.map(({id,turn})=>({id,turn})));
      if(raw.length>1024){notice=unavailable;return;}
      write(k,raw);
    }catch{notice=unavailable;}
  }
  refresh();
  return {earn,refresh,has:(level:Level)=>visible.has(level),count:()=>visible.size,get notice(){return notice;}};
}
