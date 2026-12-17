import {replay,won,type Level,type Move} from './core.js';

export interface Session{levelId:string; moves:Move[]; album:Record<string,Move[]>; muted:boolean; patterns:boolean}
interface Store{getItem(k:string):string|null;setItem(k:string,v:string):void}
export const SLOTS=['inkfold.v1.primary','inkfold.v1.backup'] as const;
export function fresh(catalog:Level[]):Session {return {levelId:catalog[0].id,moves:[],album:{},muted:true,patterns:true};}
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function recipe(l:Level,v:unknown):v is Move[]{if(!Array.isArray(v)||v.length>l.plates.length||v.some(m=>!object(m)||typeof m.id!=='string'||!Number.isInteger(m.turn)))return false;try{replay(l,v);return true;}catch{return false;}}
function read(raw:string,catalog:Level[]):Session{
  if(raw.length>450000)throw Error('size');
  const obj:unknown=JSON.parse(raw);
  if(!object(obj)||obj.schema!==1||!object(obj.data))throw Error('schema');const s=obj.data;
  const l=catalog.find(l=>l.id===s.levelId);
  if(!l||!recipe(l,s.moves)||typeof s.muted!=='boolean'||typeof s.patterns!=='boolean'||!object(s.album))throw Error('session');
  const album:Record<string,Move[]>={};for(const [id,m] of Object.entries(s.album)){
    const ll=catalog.find(x=>x.id===id);if(!ll||!recipe(ll,m)||!won(ll,m))throw Error('album');album[id]=m;
  }return {levelId:l.id,moves:s.moves,muted:s.muted,patterns:s.patterns,album};
}
export function loadSession(store:Store,catalog:Level[]):{s:Session;warning:string;writable:boolean}{
  let damaged=false;for(const k of SLOTS)try{
    const v=store.getItem(k);if(v===null)continue;const s=read(v,catalog);
    return {s,warning:damaged?'Открыта запасная копия.':'',writable:true};
  }catch{damaged=true;}
  return {s:fresh(catalog),warning:damaged?'Сохранение недоступно. Играйте в этой вкладке; прежние данные не перезаписываются.':'',writable:!damaged};
}
export function saveSession(store:Store,catalog:Level[],s:Session):boolean{
  try {
    const raw=JSON.stringify({schema:1,data:s});read(raw,catalog);
    const old=store.getItem(SLOTS[0]);let previousGood=false;
    if(old!==null)try{read(old,catalog);previousGood=true;}catch{/* preserve valid backup */}
    if(previousGood)store.setItem(SLOTS[1],old!);
    store.setItem(SLOTS[0],raw);return true;
  }catch{return false;}
}
