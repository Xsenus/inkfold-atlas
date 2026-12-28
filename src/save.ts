import {replay,unfinished,won,type Level,type Move} from './core.js';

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
// Keep at most one private, canonical JSON parse per live writer. Never
// retain values returned by loadSession, or results of a recipe check.
type Parsed={raw:string;value:unknown};
const parsedPrimary=new WeakMap<Session,Parsed>();

const SCHEMA=2, MAX_LENGTH=450000;
export const SLOTS=['inkfold.v1.primary','inkfold.v1.backup'] as const;
// Historic v1 had no per-level revision. Never infer it from the CURRENT catalog.
const V1_IDS = new Set(['IA-0001','IA-0002','IA-0003','IA-0004','IA-0005']);
export function fresh(catalog:Level[]):Session {
  return {levelId:catalog[0].id,moves:[],album:{},muted:true,patterns:true,held:[]};
}
// One synchronous read or write can inspect the same receipt in both slots,
// the live album and its new V2 encoding. Never trust a previous operation's
// results: both the level definitions and the live recipes are mutable.
type SharedProgress=Pick<Session,'album'|'held'|'muted'|'patterns'>&{
  suffix:string;canonical:()=>boolean;body:Record<string,unknown>;
};
function inspection(catalog:Level[],previous?:Parsed){
  const all=new Map<string,Level>();
  for(const level of catalog)all.set(level.id,level);
  return {catalog,all,previous,prepared:undefined as Parsed|undefined,
    proofs:new Map<Level,Move[]>(),shared:undefined as SharedProgress|undefined};
}
type Inspection=ReturnType<typeof inspection>;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validId=(v:unknown):v is string=>typeof v==='string'&&/^IA-\d{4}$/.test(v);
function moveList(l:Level,v:unknown):v is Move[] {
  if(!Array.isArray(v)||v.length>l.plates.length)return false;
  for(const m of v)if(!object(m)||typeof m.id!=='string'||!Number.isInteger(m.turn))return false;
  return true;
}
function recipe(l:Level,v:unknown,proofs?:ReadonlyMap<Level,Move[]>):v is Move[] {
  if(!moveList(l,v))return false;
  try{
    // won() already replays the transcript and rejects illegal moves.
    if(proofs)return sameRecipe(proofs.get(l),v)||won(l,v);
    replay(l,v);return true;
  }catch{return false;}
}
function restore(l:Level|undefined,record:unknown,proofs?:Map<Level,Move[]>):Move[]|null {
  if(!l||!object(record))return null;
  let moves=record.moves;
  if(record.revision!==l.revision){
    const map=l.replayMigrations?.find(m=>m.fromRevision===record.revision)?.plateIds;
    if(!map||!Array.isArray(moves)||moves.some(m=>!object(m)||typeof m.id!=='string'||!Object.hasOwn(map,m.id)))return null;
    moves=moves.map(m=>({id:map[m.id],turn:m.turn}));
  }
  if(!recipe(l,moves,proofs))return null;
  // Only ever cache private values decoded from JSON, never live arrays.
  proofs?.set(l,moves);
  return moves;
}
const isHeld=(v:unknown):v is Held=>object(v)&&(v.kind==='current'||v.kind==='album'||v.kind==='raw')&&validId(v.id)&&Object.hasOwn(v,'value');
const heldKey=(h:Held)=>JSON.stringify([h.kind,h.id,h.value]);
function uniqueHeld(entries:Held[]):Held[] {
  const seen=new Map<string,Held>();
  for(const h of entries)seen.set(heldKey(h),h);
  return [...seen.values()];
}
type Progress=Pick<Session,'album'|'held'>;
function addProof(progress:Progress,id:string,moves:Move[],alternative:Held):void {
  const shown=progress.album[id];
  if(!shown)progress.album[id]=moves;
  else if(!sameRecipe(shown,moves))progress.held.push(alternative);
}
// A compatible unfinished historical receipt is offered separately. Keep all
// opaque records and all completed proofs in the normal reconciliation path.
function historicalProofs(s:Session|null,primary:Session|null,all:ReadonlyMap<string,Level>):Progress|null {
  if(!s)return null;
  const held=s.held.filter((h,i)=>{
    if(h.kind!=='current')return true;
    // Exact V2 suffix reuse can give us the very same object, which
    // is already preserved by the primary regardless of its validity.
    if(primary?.held[i]===h)return false;
    return !draftMoves(all.get(h.id),h);
  });
  return {album:s.album,held};
}
function combineProgress(preferred:Progress,other:readonly (Progress|null)[],
  all:ReadonlyMap<string,Level>):Progress {
  // Usually the live album already contains every proof in both slots.
  // Copy it only when a missing proof must be added during reconciliation.
  let album=preferred.album,previous=album;
  const held=[...preferred.held];
  for(const source of other){
    if(!source)continue;
    held.push(...source.held);
    // Matching V2 suffixes can share an album but have different held items.
    if(source.album===album||source.album===previous)continue;
    previous=source.album;
    for(const id of Object.keys(source.album)){
      const moves=source.album[id],shown=album[id];
      if(!shown){
        if(album===preferred.album)album={...album};
        album[id]=moves;
      }else if(!sameRecipe(shown,moves)){
        const l=all.get(id)!; // Sources come from read(), which validates their level IDs.
        held.push({kind:'album',id,value:{revision:l.revision,moves}});
      }
    }
  }
  return {album,held:uniqueHeld(held)};
}
// Never overwrite an envelope that might belong to a newer version or is too large to inspect.
class ProtectedPersistence extends Error {}
// A normal press changes the V2 header (active order and moves). Require an
// exact reconstruction of the first envelope before reusing its verified
// suffix. Never infer JSON boundaries by searching for a field name.
function header({levelId,current}:Record<string,unknown>){
  return JSON.stringify({schema:SCHEMA,data:{levelId,current}}).slice(0,-2);
}
function remember(raw:string,data:Record<string,unknown>,s:Session,check:Inspection){
  // For small saves the split does not pay off. Raw recovery records can
  // be anchored to the current order and must be rebuilt for each slot.
  if(raw.length<4096||s.held.some(h=>h.kind==='raw'))return;
  try{
    const start=header(data);
    if(!raw.startsWith(start))return;
    const suffix=raw.slice(start.length);
    const {album,muted,patterns,held}=data,body={album,muted,patterns,held};
    let checked:boolean|undefined=check.previous?.raw===raw?true:undefined;
    const canonical=()=>checked??=suffix===','+JSON.stringify(body).slice(1)+'}';
    check.shared={suffix,canonical,body,album:s.album,held:[...s.held],muted:s.muted,patterns:s.patterns};
  }catch{ /* A deeply nested, opaque extension need not be serializable. */ }
}
function matchingHeader(raw:string,shared?:SharedProgress){
  if(!shared||!raw.endsWith(shared.suffix))return;
  try{
    const prefix=raw.slice(0,-shared.suffix.length);
    const obj:unknown=JSON.parse(prefix+'}}');
    if(object(obj)&&object(obj.data)&&prefix===header(obj.data)&&shared.canonical())return obj;
  }catch{ /* The ordinary parser retains its original error handling. */ }
}
function read(raw:string,check:Inspection,rememberFirst=false):ReadResult {
  const {catalog,all,proofs,shared}=check;
  if(raw.length>MAX_LENGTH)throw new ProtectedPersistence('size');
  const current=matchingHeader(raw,shared);
  // Exact bytes can spare parsing. Run restore() again even for a hit:
  // the same level id and revision may have a changed target or masks.
  const obj:unknown=current??(check.previous?.raw===raw?check.previous.value:JSON.parse(raw));
  if(!object(obj)||(obj.schema!==1&&obj.schema!==SCHEMA))throw new ProtectedPersistence('unknown schema');
  if(!object(obj.data))throw Error('session envelope');
  const data=obj.data, legacy=obj.schema===1;
  const s=fresh(catalog);
  const legacyRecord=(id:string,moves:unknown)=>({revision:V1_IDS.has(id)?1:null,moves});
  const anchor=validId(data.levelId)?data.levelId:s.levelId;
  const keepRaw=(field:string,value:unknown)=>s.held.push({kind:'raw',id:anchor,value:{field,value:value??null}});
  if(current&&shared){
    // Both parts just matched the canonical V2 encoding. Keep only the
    // parsed fields, not a merged album or validated receipts.
    check.prepared={raw,value:{schema:SCHEMA,data:{...data,...shared.body}}};
    s.muted=shared.muted;s.patterns=shared.patterns;
    s.album=shared.album;s.held=[...shared.held];
  }else{
    if(typeof data.muted!=='boolean'||typeof data.patterns!=='boolean')throw Error('session');
    s.muted=data.muted;s.patterns=data.patterns;
    if(!object(data.album))keepRaw('album',data.album);
    else for(const id of Object.keys(data.album)){
      const value=data.album[id];
      if(!validId(id)){keepRaw('album entry',{id,value});continue;}
      const record=legacy?legacyRecord(id,value):value;
      const moves=restore(all.get(id),record,proofs);
      if(moves)s.album[id]=moves;else s.held.push({kind:'album',id,value:record});
    }
    if(!legacy){
      if(!Array.isArray(data.held))keepRaw('held',data.held);
      for(const h of Array.isArray(data.held)?data.held:[]){
        if(!isHeld(h)){keepRaw('held entry',h);continue;}
        // A recovered proof can occupy a vacant album slot. A different winning recipe
        // for an occupied slot remains in its original archive record.
        const moves=h.kind==='album'?restore(all.get(h.id),h.value,proofs):null;
        if(moves)addProof(s,h.id,moves,h);else s.held.push(h);
      }
    }
    if(rememberFirst&&!legacy)remember(raw,data,s,check);
  }
  let interrupted=false;
  if(validId(data.levelId)){
    const record=legacy?legacyRecord(data.levelId,data.moves):data.current;
    const l=all.get(data.levelId), inFlight=restore(l,record);
    if(l)s.levelId=l.id;
    if(l&&inFlight){
      s.moves=inFlight;
      if(won(l,inFlight)){
        // A win found only on this sheet must not appear in another slot.
        if(check.shared?.album===s.album&&!s.album[l.id])s.album={...s.album};
        addProof(s,l.id,inFlight,{kind:'album',id:l.id,value:record});
      }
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

type Loaded={s:Session;warning:string;writable:boolean};
export function loadSession(store:Store,catalog:Level[]):Loaded{
  return inspectSlots(store,catalog).loaded;
}
// Keep the verified historical slot local to this operation. Opening a
// chooser need not parse the same two strings or verify every receipt twice.
function inspectSlots(store:Store,catalog:Level[]):{loaded:Loaded;previous:Session|null}{
  let damaged=false,protectedSlot=false,denied=false;
  const check=inspection(catalog),{all}=check;
  const bytes:[string|null,string|null]=[null,null];
  const slots=SLOTS.map((k,i)=>{
    let raw:string|null;
    try{raw=store.getItem(k);}catch{denied=true;return null;}
    bytes[i]=raw;
    if(raw===null)return null;
    try{return read(raw,check,i===0);}catch(err){damaged=true;protectedSlot||=err instanceof ProtectedPersistence;return null;}
  });
  const [primary,backup]=slots, result=primary??backup;
  if(!result){
    const blocked=damaged||denied,s=fresh(catalog);
    observed.set(s,denied?null:bytes);
    return {previous:null,loaded:{s,warning:blocked?'Сохранение недоступно. Играйте в этой вкладке; прежние данные не перезаписываются.':'',writable:!blocked}};
  }
  const s=result.session, warnings:string[]=[];
  observed.set(s,denied?null:bytes);
  if(!primary)warnings.push('Открыта запасная копия.');
  else if(backup){
    const progress=combineProgress(s,[historicalProofs(backup.session,s,all)],all);
    s.album=progress.album;s.held=progress.held;
    if(result.interrupted&&s.moves.length===0&&s.album[s.levelId])s.moves=s.album[s.levelId].map(m=>({...m}));
  }
  if(result.interrupted)warnings.push('Незавершённый заказ из старого сохранения не открыт; его данные сохранены отдельно.');
  const unrecognized=s.held.some(h=>h.kind==='album'
    ?!restore(all.get(h.id),h.value,check.proofs)
    :!draftMoves(all.get(h.id),h));
  if(unrecognized)warnings.push('Есть записи прошлой версии или неподтверждённые оттиски. Они сохранены отдельно. Остальные заказы доступны.');
  if(protectedSlot||denied)warnings.push('Перезапись отключена, чтобы не потерять данные из другого сохранения.');
  return {previous:primary&&backup?backup.session:null,
    loaded:{s,warning:warnings.join(' '),writable:!protectedSlot&&!denied}};
}

function readForWrite(raw:string|null,check:Inspection,first=false):Session|null {
  if(raw===null)return null;
  try{return read(raw,check,first).session;}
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
  if(candidate.album!==backup.album){
    for(const id of Object.keys(backup.album))if(!sameRecipe(candidate.album[id],backup.album[id]))return false;
  }
  const entries=new Set(candidate.held.map(heldKey));
  return backup.held.every(h=>entries.has(heldKey(h)));
}
function coversDraft(candidate:Session,backup:Session):boolean {
  return !backup.moves.length||
    (candidate.levelId===backup.levelId&&includesPrefix(candidate.moves,backup.moves));
}
function albumRecords(entries:Session['album'],{all,proofs}:Inspection):Record<string,{revision:number;moves:Move[]}>{
  const album:Record<string,{revision:number;moves:Move[]}>={};
  for(const id of Object.keys(entries)){
    const l=all.get(id),moves=entries[id];
    if(!l||!recipe(l,moves,proofs))throw Error('invalid album');
    album[id]={revision:l.revision,moves};
  }
  return album;
}
function rotatedBackup(old:string,primary:Session,raw:string|null,backup:Session|null,check:Inspection):string|null {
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
  const album={...albumRecords(primary.album,check),...envelope.data.album};
  const keys=new Set(envelope.data.held.map(heldKey));
  const held=[...envelope.data.held,...primary.held.filter(h=>!keys.has(heldKey(h)))];
  const data={...envelope.data,album,held};
  const enriched=JSON.stringify({...envelope,data});read(enriched,check);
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
    const check=inspection(catalog,parsedPrimary.get(s)),{all}=check;
    if(s.held.some(h=>!isHeld(h)))return idle;
    const primaryData=readForWrite(old,check,true), backupData=backup===old?primaryData:readForWrite(backup,check);
    if(!primaryData&&!backupData&&(old!==null||backup!==null))return idle;
    const progress=combineProgress(s,[primaryData,backup===old?null:historicalProofs(backupData,primaryData,all)],all);
    const encoded=encodeSession(check,{...s,...progress});
    if(!encoded)return idle;
    const {raw}=encoded;
    if(store.getItem(SLOTS[1])!==backup||store.getItem(SLOTS[0])!==old)return conflict;
    observed.set(s,[old,backup]);

    // Основная запись и ротация — разные операции. После ошибки не повторяем запись вслепую.
    let writeThrew=false;
    try{store.setItem(SLOTS[0],raw);}catch{writeThrew=true;}
    const primary=readback(store,SLOTS[0],old,raw);
    const outcome:SaveOutcome={primary,backup:'skipped'};
    if(primary==='confirmed'){
      observed.set(s,[raw,backup]);
      // A second winning order of the same plates is a new receipt on read.
      // Keep the live archive in sync before the draft chooser compares it
      // with the confirmed bytes. Never publish a failed write to the chooser.
      // A newly recovered archive may expose a private record to callers.
      // In that case drop the parsed data before transferring ownership.
      if(encoded.held.length>progress.held.length){
        parsedPrimary.delete(s);
        s.held=encoded.held;
      }else if(check.prepared?.raw===raw)parsedPrimary.set(s,check.prepared);
      else parsedPrimary.delete(s);
    }
    if(primary!=='confirmed'||writeThrew||old===null||old===backup||!primaryData)return outcome;
    try{
      const next=rotatedBackup(old,primaryData,backup,backupData,check);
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

function encodeSession(check:Inspection,s:Session):{raw:string;held:Held[]}|null {
  const l=check.all.get(s.levelId);
  if(!l||!recipe(l,s.moves)||s.held.some(h=>!isHeld(h)))return null;
  const album=albumRecords(s.album,check);
  const data={levelId:s.levelId,current:{revision:l.revision,moves:s.moves},album,muted:s.muted,patterns:s.patterns,held:s.held};
  const raw=JSON.stringify({schema:SCHEMA,data});
  return {raw,held:read(raw,check).session.held};
}

export type SlotSnapshot=readonly [string|null,string|null];
const capture=(store:Store):SlotSnapshot=>[store.getItem(SLOTS[0]),store.getItem(SLOTS[1])];
const sameSlots=(a:SlotSnapshot,b:SlotSnapshot)=>a[0]===b[0]&&a[1]===b[1];
export type DraftChoice={index:number;id:string;moves:Move[]};
function draftMoves(l:Level|undefined,h:Held):Move[]|null {
  if(!l||h.kind!=='current'||!object(h.value)||h.value.revision!==l.revision
    ||Object.keys(h.value).length!==2||!Object.hasOwn(h.value,'moves'))return null;
  const m=h.value.moves;
  if(!moveList(l,m)||!m.length||m.some(move=>Object.keys(move).length!==2))return null;
  try{return unfinished(l,m)?m:null;}
  catch{return null;}
}
function appendDraft(level:Level,moves:Move[],held:Held[]):boolean {
  const record:Held={kind:'current',id:level.id,value:{revision:level.revision,moves}};
  if(!draftMoves(level,record))return false;
  for(const h of held){
    if(h.id!==level.id)continue;
    const previous=draftMoves(level,h);
    if(previous&&sameRecipe(previous,moves))return true;
  }
  // Preserve field order and keep the stored draft independent from the live sheet.
  held.push({...record,value:{revision:level.revision,moves:moves.map(m=>({...m}))}});
  return true;
}
// Stage a copy for a confirmed order change. writeSession remains the only
// autosave, with its ordinary conflict detection and readback of both slots.
export function archiveDraft(catalog:Level[],s:Session,nextId=s.levelId):boolean {
  try{
    const check=inspection(catalog),current=check.all.get(s.levelId),held=[...s.held];
    if(!current||!appendDraft(current,s.moves,held))return false;
    const moves=nextId===s.levelId?s.moves:s.album[nextId]??[];
    if(encodeSession(check,{...s,levelId:nextId,moves,held})===null)return false;
    if(held.length!==s.held.length)s.held=held;
    return true;
  }catch{return false;}
}
// The chooser compares the transcript semantically. The raw records and
// storage snapshots still retain their original field order and stay exact.
const draftKey=(id:string,moves:Move[]):string=>JSON.stringify([id,moves.map(({id,turn})=>[id,turn])]);
function distinctDrafts(catalog:Level[],held:Held[],seen:Set<string>,limit=Infinity,onlyId?:string):DraftChoice[]{
  if(!held.length)return [];
  const all=new Map(catalog.map(l=>[l.id,l]));
  const choices:DraftChoice[]=[];
  for(let index=0;index<held.length;index++){
    if(!(index in held))continue;
    const h=held[index];
    if(onlyId!==undefined&&h.id!==onlyId)continue;
    const moves=draftMoves(all.get(h.id),h);
    if(!moves)continue;
    const key=draftKey(h.id,moves);
    if(seen.has(key))continue;
    seen.add(key);
    choices.push({index,id:h.id,moves:moves.map(({id,turn})=>({id,turn}))});
    if(choices.length===limit)break;
  }
  return choices;
}
export function listHeldDrafts(catalog:Level[],s:Session):DraftChoice[]{
  return distinctDrafts(catalog,s.held,new Set([draftKey(s.levelId,s.moves)]));
}

// Cache the archive independently of the workspace: a press or an undo can
// change the offer without touching the archived array. Only one matching
// transcript can be hidden from the already-distinct choices.
export function makeDraftOffer(catalog:Level[],s:Session):(workspace:Pick<Session,'levelId'|'moves'>)=>boolean {
  const choices=distinctDrafts(catalog,s.held,new Set(),2);
  if(choices.length!==1){const multiple=choices.length>1;return ()=>multiple;}
  const only=choices[0], key=draftKey(only.id,only.moves);
  return ({levelId,moves})=>draftKey(levelId,moves)!==key;
}

function comparable(s:Session):string {
  return JSON.stringify([s.levelId,s.moves,Object.keys(s.album).sort().map(id=>[id,s.album[id]]),
    s.muted,s.patterns,s.held.map(heldKey)]);
}
type DraftOrigin='primary'|'historical';
type DraftOpen={status:'ready';origin:DraftOrigin;slots:SlotSnapshot;initial:string;choices:DraftChoice[]}
  |{status:'stale'|'blocked'|'empty'};
function historicSource(catalog:Level[],slots:SlotSnapshot):Session|null {
  if(slots[0]===null||slots[1]===null)return null;
  try{
    // If primary is unusable, loadSession already reads backup as the workspace, not as an extra archive.
    const check=inspection(catalog);
    read(slots[0],check,true);
    return read(slots[1],check).session;
  }catch{return null;}
}
function choicesFor(catalog:Level[],s:Session,scope:DraftOrigin,previous:Session|null,index?:number):DraftChoice[]{
  const source=scope==='primary'?s:previous;
  if(!source)return [];
  // Different orders cannot be aliases. Confirm only the selected order,
  // checking all its entries for duplicates and hidden active transcripts.
  const id=index===undefined?undefined:source.held[index]?.id;
  if(index!==undefined&&id===undefined)return [];
  const present=new Set([draftKey(s.levelId,s.moves)]);
  const current=distinctDrafts(catalog,s.held,present,Infinity,id);
  if(scope==='primary')return current;
  // The inactive workspace of the historical copy is not an exclusion.
  return distinctDrafts(catalog,source.held,present,Infinity,id);
}
export function openHeldDrafts(store:Store,catalog:Level[],s:Session,origin:DraftOrigin='primary'):DraftOpen{
  try{
    const slots=capture(store),snapshot={getItem:(k:string)=>k===SLOTS[0]?slots[0]:slots[1],setItem:()=>{throw Error('read only')}};
    const seen=observed.get(s);
    if(seen&&!sameSlots(seen,slots))return {status:'stale'};
    const {loaded,previous}=inspectSlots(snapshot,catalog);
    if(!loaded.writable)return {status:'blocked'};
    const initial=comparable(s);
    if(comparable(loaded.s)!==initial)return {status:'stale'};
    const choices=choicesFor(catalog,s,origin,previous);
    return choices.length?{status:'ready',origin,slots,initial,choices}:{status:'empty'};
  }catch{return {status:'blocked'};}
}

export type DraftRestore={status:'restored';s:Session}
  |{status:'stale'|'blocked'|'missing'|'too-large'|'not-written'|'unknown'};
export function confirmHeldDraft(store:Store,catalog:Level[],s:Session,
  selection:Extract<DraftOpen,{status:'ready'}>,index:number):DraftRestore {
  let intended:string|null=null,next:Session|undefined;
  try{
    if(comparable(s)!==selection.initial||!sameSlots(capture(store),selection.slots))return {status:'stale'};
    if(!selection.choices.some(c=>c.index===index))return {status:'missing'};
    // Confirmation is a new operation. Check the current catalog and
    // captured slots again, never trusting moves returned to the caller.
    const previous=selection.origin==='historical'?historicSource(catalog,selection.slots):null;
    const selected=choicesFor(catalog,s,selection.origin,previous,index).find(c=>c.index===index);
    if(!selected)return {status:'missing'};
    const moves=selected.moves;
    const held=selection.origin==='primary'?s.held.filter((_,i)=>i!==index):[...s.held];
    const current=catalog.find(l=>l.id===s.levelId);
    if(!current||!recipe(current,s.moves))return {status:'blocked'};
    if(s.moves.length&&!won(current,s.moves)&&!appendDraft(current,s.moves,held))return {status:'blocked'};
    next={...s,levelId:selected.id,moves,held:uniqueHeld(held)};
    try{intended=encodeSession(inspection(catalog),next)?.raw??null;}
    catch(err){return {status:err instanceof ProtectedPersistence?'too-large':'blocked'};}
    if(intended===null)return {status:'blocked'};
  }catch{return {status:'blocked'};}
  // Restoring is not an ordinary autosave: never rotate or touch the historical slot.
  try{if(!sameSlots(capture(store),selection.slots))return {status:'stale'};}
  catch{return {status:'blocked'};}
  try{store.setItem(SLOTS[0],intended);}
  catch{/* A failing adapter may not know whether the write took effect. Read it back. */}
  try{
    const primary=store.getItem(SLOTS[0]);
    if(primary===intended){
      // The caller may either adopt the result or update its existing session in place.
      const snapshot:Snapshot=[primary,selection.slots[1]];
      parsedPrimary.delete(s);
      observed.set(s,snapshot);observed.set(next!,snapshot);
      return {status:'restored',s:next!};
    }
    const backup=store.getItem(SLOTS[1]);
    return {status:sameSlots([primary,backup],selection.slots)?'not-written':'unknown'};
  }catch{return {status:'unknown'};}
}
