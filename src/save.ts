import {replay,won,type Level,type Move} from './core.js';

type Held = { kind:'album'|'current'|'raw'; id:string; value:unknown };
export interface Session {
  levelId:string; moves:Move[]; album:Record<string,Move[]>;
  muted:boolean; patterns:boolean; held:Held[];
}
interface Store { getItem(k:string):string|null; setItem(k:string,v:string):void }
type ReadResult={ session:Session; interrupted:boolean };
const SCHEMA=2, MAX_LENGTH=450000;
export const SLOTS=['inkfold.v1.primary','inkfold.v1.backup'] as const;
// Historic v1 had no per-level revision. Never infer it from the CURRENT catalog.
const V1_IDS = new Set(['IA-0001','IA-0002','IA-0003','IA-0004','IA-0005']);
export function fresh(catalog:Level[]):Session {
  return {levelId:catalog[0].id,moves:[],album:{},muted:true,patterns:true,held:[]};
}
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validId=(v:unknown):v is string=>typeof v==='string'&&/^IA-\d{4}$/.test(v);
function recipe(l:Level,v:unknown):v is Move[] {
  if(!Array.isArray(v)||v.length>l.plates.length||v.some(m=>!object(m)||typeof m.id!=='string'||!Number.isInteger(m.turn)))return false;
  try{replay(l,v);return true;}catch{return false;}
}
function restore(l:Level|undefined,record:unknown,complete:boolean):Move[]|null {
  if(!l||!object(record))return null;
  let moves=record.moves;
  if(record.revision!==l.revision){
    const map=l.replayMigrations?.find(m=>m.fromRevision===record.revision)?.plateIds;
    if(!map||!Array.isArray(moves)||moves.some(m=>!object(m)||typeof m.id!=='string'||!Object.hasOwn(map,m.id)))return null;
    moves=moves.map(m=>({id:map[m.id],turn:m.turn}));
  }
  return recipe(l,moves)&&(!complete||won(l,moves))?moves:null;
}
const isHeld=(v:unknown):v is Held=>object(v)&&(v.kind==='current'||v.kind==='album'||v.kind==='raw')&&validId(v.id)&&Object.hasOwn(v,'value');
const heldKey=(h:Held):string=>JSON.stringify([h.kind,h.id,h.value]);
function uniqueHeld(entries:Held[]):Held[] {
  return [...new Map(entries.map(h=>[heldKey(h),h])).values()];
}
// Never overwrite an envelope that might belong to a newer version or is too large to inspect.
class ProtectedPersistence extends Error {}
function read(raw:string,catalog:Level[]):ReadResult {
  if(raw.length>MAX_LENGTH)throw new ProtectedPersistence('size');
  const obj:unknown=JSON.parse(raw);
  if(!object(obj)||(obj.schema!==1&&obj.schema!==SCHEMA))throw new ProtectedPersistence('unknown schema');
  if(!object(obj.data))throw Error('session envelope');
  const data=obj.data, legacy=obj.schema===1;
  if(typeof data.muted!=='boolean'||typeof data.patterns!=='boolean')throw Error('session');
  const all=new Map(catalog.map(l=>[l.id,l]));
  const s=fresh(catalog);s.muted=data.muted;s.patterns=data.patterns;
  const legacyRecord=(id:string,moves:unknown)=>({revision:V1_IDS.has(id)?1:null,moves});
  const anchor=validId(data.levelId)?data.levelId:s.levelId;
  const keepRaw=(field:string,value:unknown)=>s.held.push({kind:'raw',id:anchor,value:{field,value:value??null}});
  if(!object(data.album))keepRaw('album',data.album);
  for(const [id,value] of Object.entries(object(data.album)?data.album:{})){
    if(!validId(id)){keepRaw('album entry',{id,value});continue;}
    const record=legacy?legacyRecord(id,value):value;
    const moves=restore(all.get(id),record,true);
    if(moves)s.album[id]=moves;else s.held.push({kind:'album',id,value:record});
  }
  if(!legacy){
    if(!Array.isArray(data.held))keepRaw('held',data.held);
    for(const h of Array.isArray(data.held)?data.held:[]){
      if(!isHeld(h)){keepRaw('held entry',h);continue;}
      // An earlier orphan can return when an explicit migration becomes available.
      const moves=h.kind==='album'?restore(all.get(h.id),h.value,true):null;
      if(moves)s.album[h.id]??=moves;else s.held.push(h);
    }
  }
  let interrupted=false;
  if(validId(data.levelId)){
    const record=legacy?legacyRecord(data.levelId,data.moves):data.current;
    const l=all.get(data.levelId), inFlight=restore(l,record,false);
    if(l)s.levelId=l.id;
    if(l&&inFlight){s.moves=inFlight;if(won(l,inFlight))s.album[l.id]??=inFlight;}
    else {
      s.moves=(s.album[s.levelId]??[]).map(m=>({...m}));
      s.held.push({kind:'current',id:data.levelId,value:record??null});
      interrupted=true;
    }
  }else{
    keepRaw('current',{levelId:data.levelId??null,record:(legacy?data.moves:data.current)??null});
    interrupted=true;
  }
  s.held=uniqueHeld(s.held);
  return {session:s,interrupted};
}

export function loadSession(store:Store,catalog:Level[]):{s:Session;warning:string;writable:boolean}{
  let damaged=false,protectedSlot=false,denied=false;
  const slots=SLOTS.map(k=>{
    let raw:string|null;
    try{raw=store.getItem(k);}catch{denied=true;return null;}
    if(raw===null)return null;
    try{return read(raw,catalog);}catch(err){damaged=true;protectedSlot||=err instanceof ProtectedPersistence;return null;}
  });
  const [primary,backup]=slots, result=primary??backup;
  if(!result){
    const blocked=damaged||denied;
    return {s:fresh(catalog),warning:blocked?'Сохранение недоступно. Играйте в этой вкладке; прежние данные не перезаписываются.':'',writable:!blocked};
  }
  const s=result.session, warnings:string[]=[];
  if(!primary)warnings.push('Открыта запасная копия.');
  else if(backup){
    s.album={...backup.session.album,...s.album};
    s.held=uniqueHeld([...s.held,...backup.session.held.filter(h=>h.kind==='album')]);
    if(result.interrupted&&s.moves.length===0&&s.album[s.levelId])s.moves=s.album[s.levelId].map(m=>({...m}));
  }
  if(result.interrupted)warnings.push('Незавершённый заказ из старого сохранения не открыт; его данные сохранены отдельно.');
  if(s.held.length)warnings.push('Есть записи прошлой версии или неподтверждённые оттиски. Они сохранены отдельно; остальные заказы доступны.');
  if(protectedSlot||denied)warnings.push('Перезапись отключена, чтобы не потерять данные из другого сохранения.');
  return {s,warning:warnings.join(' '),writable:!protectedSlot&&!denied};
}

function coversBackup(previous:Session,backup:Session):boolean {
  if(Object.keys(backup.album).some(id=>!Object.hasOwn(previous.album,id)))return false;
  const archived=new Set(previous.held.map(heldKey));
  return backup.held.every(entry=>archived.has(heldKey(entry)));
}

export function saveSession(store:Store,catalog:Level[],s:Session):boolean{
  try{
    const all=new Map(catalog.map(l=>[l.id,l])), l=all.get(s.levelId);
    if(!l||!recipe(l,s.moves)||s.held.some(h=>!isHeld(h)))return false;
    const album:Record<string,{revision:number;moves:Move[]}>={};
    for(const [id,moves] of Object.entries(s.album)){
      const ll=all.get(id);
      if(!ll||!recipe(ll,moves)||!won(ll,moves))return false;
      album[id]={revision:ll.revision,moves};
    }
    const data={levelId:s.levelId,current:{revision:l.revision,moves:s.moves},album,muted:s.muted,patterns:s.patterns,held:s.held};
    const raw=JSON.stringify({schema:SCHEMA,data});read(raw,catalog);
    const [old,backup]=SLOTS.map(k=>{
      const stored=store.getItem(k);
      if(stored===null)return null;
      try{return {raw:stored,session:read(stored,catalog).session};}
      catch(err){if(err instanceof ProtectedPersistence)throw err;return null;}
    });
    // A parseable primary can lack a receipt or archive that only the backup holds.
    const protectsBackup=old&&backup?coversBackup(old.session,backup.session):true;
    // Commit the current session before touching its independent recovery slot.
    store.setItem(SLOTS[0],raw);
    if(old&&protectsBackup){
      // A failed optional rotation is not a failed primary save.
      try{store.setItem(SLOTS[1],old.raw);}catch{/* Keep the existing backup. */}
    }
    return true;
  }catch{return false;}
}
