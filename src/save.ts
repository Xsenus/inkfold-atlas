import {replay,won,type Level,type Move} from './core.js';

type Held = { kind:'album'|'current'|'raw'; id:string; value:unknown };
export interface Session {
  levelId:string; moves:Move[]; album:Record<string,Move[]>;
  muted:boolean; patterns:boolean; held:Held[];
}
interface Store { getItem(k:string):string|null; setItem(k:string,v:string):void }
type ReadResult={ session:Session; interrupted:boolean };
type Readback='confirmed'|'unchanged'|'uncertain';
export type SaveOutcome={primary:Readback|'conflict';backup:Readback|'skipped'};
type Snapshot=readonly [string|null,string|null];
// Only sessions loaded from storage have an initial observed version. Keep it out of V2 JSON.
const observed=new WeakMap<Session,Snapshot|null>();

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
const heldKey=(h:Held)=>JSON.stringify([h.kind,h.id,h.value]);
function uniqueHeld(entries:Held[]):Held[] {
  return [...new Map(entries.map(h=>[heldKey(h),h])).values()];
}
type Progress=Pick<Session,'album'|'held'>;
function addProof(progress:Progress,id:string,moves:Move[],alternative:Held):void {
  const shown=progress.album[id];
  if(!shown)progress.album[id]=moves;
  else if(!sameRecipe(shown,moves))progress.held.push(alternative);
}
function combineProgress(preferred:Progress,other:readonly (Progress|null)[],
  all:ReadonlyMap<string,Level>):Progress {
  const result:Progress={album:{...preferred.album},held:[...preferred.held]};
  for(const source of other){
    if(!source)continue;
    result.held.push(...source.held);
    for(const [id,moves] of Object.entries(source.album)){
      const l=all.get(id);
      if(l)addProof(result,id,moves,{kind:'album',id,value:{revision:l.revision,moves}});
    }
  }
  result.held=uniqueHeld(result.held);
  return result;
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
      // A recovered proof can occupy a vacant album slot. A different winning recipe
      // for an occupied slot remains in its original archive record.
      const moves=h.kind==='album'?restore(all.get(h.id),h.value,true):null;
      if(moves)addProof(s,h.id,moves,h);else s.held.push(h);
    }
  }
  let interrupted=false;
  if(validId(data.levelId)){
    const record=legacy?legacyRecord(data.levelId,data.moves):data.current;
    const l=all.get(data.levelId), inFlight=restore(l,record,false);
    if(l)s.levelId=l.id;
    if(l&&inFlight){
      s.moves=inFlight;
      if(won(l,inFlight))addProof(s,l.id,inFlight,{kind:'album',id:l.id,value:record});
    }else {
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
  const bytes:[string|null,string|null]=[null,null];
  const slots=SLOTS.map((k,i)=>{
    let raw:string|null;
    try{raw=store.getItem(k);}catch{denied=true;return null;}
    bytes[i]=raw;
    if(raw===null)return null;
    try{return read(raw,catalog);}catch(err){damaged=true;protectedSlot||=err instanceof ProtectedPersistence;return null;}
  });
  const [primary,backup]=slots, result=primary??backup;
  if(!result){
    const blocked=damaged||denied,s=fresh(catalog);
    observed.set(s,denied?null:bytes);
    return {s,warning:blocked?'Сохранение недоступно. Играйте в этой вкладке; прежние данные не перезаписываются.':'',writable:!blocked};
  }
  const s=result.session, warnings:string[]=[];
  observed.set(s,denied?null:bytes);
  if(!primary)warnings.push('Открыта запасная копия.');
  else if(backup){
    const progress=combineProgress(s,[backup.session],new Map(catalog.map(l=>[l.id,l])));
    s.album=progress.album;s.held=progress.held;
    if(result.interrupted&&s.moves.length===0&&s.album[s.levelId])s.moves=s.album[s.levelId].map(m=>({...m}));
  }
  if(result.interrupted)warnings.push('Незавершённый заказ из старого сохранения не открыт; его данные сохранены отдельно.');
  if(s.held.length)warnings.push('Есть записи прошлой версии или неподтверждённые оттиски. Они сохранены отдельно; остальные заказы доступны.');
  if(protectedSlot||denied)warnings.push('Перезапись отключена, чтобы не потерять данные из другого сохранения.');
  return {s,warning:warnings.join(' '),writable:!protectedSlot&&!denied};
}

function readForWrite(raw:string|null,catalog:Level[]):Session|null {
  if(raw===null)return null;
  try{return read(raw,catalog).session;}
  catch(err){if(err instanceof ProtectedPersistence)throw err;return null;}
}

function includesPrefix(actual:readonly Move[]|undefined,expected:readonly Move[]):boolean {
  return actual!==undefined&&actual.length>=expected.length&&expected.every((m,i)=>actual[i].id===m.id&&actual[i].turn===m.turn);
}

function sameRecipe(a:readonly Move[]|undefined,b:readonly Move[]):boolean {
  return a?.length===b.length&&includesPrefix(a,b);
}
// Замена запасной копии не должна убрать единственный полный оттиск или архив.
function coversProofs(candidate:Session,backup:Session):boolean {
  for(const [id,moves] of Object.entries(backup.album)){
    if(!sameRecipe(candidate.album[id],moves))return false;
  }
  const entries=new Set(candidate.held.map(heldKey));
  return backup.held.every(h=>entries.has(heldKey(h)));
}
function coversDraft(candidate:Session,backup:Session):boolean {
  return !backup.moves.length||
    (candidate.levelId===backup.levelId&&includesPrefix(candidate.moves,backup.moves));
}
function albumRecords(entries:Session['album'],all:ReadonlyMap<string,Level>):Record<string,{revision:number;moves:Move[]}>{
  const album:Record<string,{revision:number;moves:Move[]}>={};
  for(const [id,moves] of Object.entries(entries)){
    const l=all.get(id);
    if(!l||!recipe(l,moves)||!won(l,moves))throw Error('invalid album');
    album[id]={revision:l.revision,moves};
  }
  return album;
}
function rotatedBackup(old:string,primary:Session,raw:string|null,backup:Session|null,
  all:ReadonlyMap<string,Level>,catalog:Level[]):string|null {
  if(!backup)return old;
  if(!coversProofs(primary,backup))return null;
  if(coversDraft(primary,backup))return old;
  if(!raw||coversProofs(backup,primary))return null;

  // При откате архивные записи можно перенести в другой открытый черновик
  // без смены выбранного заказа, рецепта и настроек этой копии.
  const envelope:unknown=JSON.parse(raw);
  if(!object(envelope)||envelope.schema!==SCHEMA||!object(envelope.data)||
    !object(envelope.data.album)||!Array.isArray(envelope.data.held)||
    !envelope.data.held.every(isHeld))return null;
  const album={...albumRecords(primary.album,all),...envelope.data.album};
  const keys=new Set(envelope.data.held.map(heldKey));
  const held=[...envelope.data.held,...primary.held.filter(h=>!keys.has(heldKey(h)))];
  const data={...envelope.data,album,held};
  const enriched=JSON.stringify({...envelope,data});read(enriched,catalog);
  return enriched;
}

function readback(store:Store,slot:string,before:string|null,expected:string):Readback {
  try{
    const actual=store.getItem(slot);
    return actual===expected?'confirmed':actual===before?'unchanged':'uncertain';
  }catch{return 'uncertain';}
}

export function writeSession(store:Store,catalog:Level[],s:Session):SaveOutcome{
  const idle:SaveOutcome={primary:'unchanged',backup:'skipped'};
  const conflict:SaveOutcome={primary:'conflict',backup:'skipped'};
  try{
    const expected=observed.get(s);
    if(expected===null)return idle;
    const old=store.getItem(SLOTS[0]), backup=store.getItem(SLOTS[1]);
    if(expected&&(expected[0]!==old||expected[1]!==backup))return conflict;
    const all=new Map(catalog.map(l=>[l.id,l])), l=all.get(s.levelId);
    if(!l||!recipe(l,s.moves)||s.held.some(h=>!isHeld(h)))return idle;
    const primaryData=readForWrite(old,catalog), backupData=readForWrite(backup,catalog);
    if(!primaryData&&!backupData&&(old!==null||backup!==null))return idle;
    const progress=combineProgress(s,[primaryData,backupData],all);
    const album=albumRecords(progress.album,all);
    const data={levelId:s.levelId,current:{revision:l.revision,moves:s.moves},album,muted:s.muted,patterns:s.patterns,held:progress.held};
    const raw=JSON.stringify({schema:SCHEMA,data});read(raw,catalog);
    if(store.getItem(SLOTS[1])!==backup||store.getItem(SLOTS[0])!==old)return conflict;
    observed.set(s,[old,backup]);

    // Основная запись и ротация — разные операции. После ошибки не повторяем запись вслепую.
    let writeThrew=false;
    try{store.setItem(SLOTS[0],raw);}catch{writeThrew=true;}
    const primary=readback(store,SLOTS[0],old,raw);
    const outcome:SaveOutcome={primary,backup:'skipped'};
    if(primary==='confirmed')observed.set(s,[raw,backup]);
    if(primary!=='confirmed'||writeThrew||old===null||old===backup||!primaryData)return outcome;
    try{
      const next=rotatedBackup(old,primaryData,backup,backupData,all,catalog);
      if(next===null||next===backup||store.getItem(SLOTS[1])!==backup)return outcome;
      if(store.getItem(SLOTS[0])!==raw)return {primary:'uncertain',backup:'skipped'};
      try{store.setItem(SLOTS[1],next);}catch{/* Проверяем фактические байты и после отказа. */}
      outcome.backup=readback(store,SLOTS[1],backup,next);
      if(outcome.backup==='confirmed')observed.set(s,[raw,next]);
    }catch{/* Подтверждённый основной слот не отменяет ошибка подготовки резерва. */}
    return outcome;
  }catch{return idle;}
}

export function saveSession(store:Store,catalog:Level[],s:Session):boolean{
  return writeSession(store,catalog,s).primary==='confirmed';
}
