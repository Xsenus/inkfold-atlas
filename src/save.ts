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
// A compatible unfinished historical receipt is offered separately. Keep all
// opaque records and all completed proofs in the normal reconciliation path.
function historicalProofs(s:Session|null,all:ReadonlyMap<string,Level>):Progress|null {
  return s&&{album:s.album,held:s.held.filter(h=>!draftMoves(all.get(h.id),h))};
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
    const all=new Map(catalog.map(l=>[l.id,l]));
    const progress=combineProgress(s,[historicalProofs(backup.session,all)],all);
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
    const progress=combineProgress(s,[primaryData,historicalProofs(backupData,all)],all);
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

function encodeSession(catalog:Level[],s:Session):string|null {
  const all=new Map(catalog.map(l=>[l.id,l])), l=all.get(s.levelId);
  if(!l||!recipe(l,s.moves)||s.held.some(h=>!isHeld(h)))return null;
  const album:Record<string,{revision:number;moves:Move[]}>={};
  for(const [id,moves] of Object.entries(s.album)){
    const ll=all.get(id);
    if(!ll||!recipe(ll,moves)||!won(ll,moves))return null;
    album[id]={revision:ll.revision,moves};
  }
  const data={levelId:s.levelId,current:{revision:l.revision,moves:s.moves},album,muted:s.muted,patterns:s.patterns,held:s.held};
  const raw=JSON.stringify({schema:SCHEMA,data});read(raw,catalog);
  return raw;
}

export type SlotSnapshot=readonly [string|null,string|null];
const capture=(store:Store):SlotSnapshot=>[store.getItem(SLOTS[0]),store.getItem(SLOTS[1])];
const sameSlots=(a:SlotSnapshot,b:SlotSnapshot)=>a[0]===b[0]&&a[1]===b[1];
export type DraftChoice={index:number;id:string;moves:Move[]};
function draftMoves(l:Level|undefined,h:Held):Move[]|null {
  if(!l||h.kind!=='current'||!object(h.value)||h.value.revision!==l.revision
    ||Object.keys(h.value).length!==2||!Object.hasOwn(h.value,'moves'))return null;
  const m=h.value.moves;
  if(!recipe(l,m)||!m.length||m.some(move=>Object.keys(move).length!==2))return null;
  // The normal press stops at the first exact match. A later non-winning board is not a draft.
  if(m.some((_,i)=>won(l,m.slice(0,i+1))))return null;
  return m.map(({id,turn})=>({id,turn}));
}
// Only the chooser compares the transcript semantically. The raw records and
// storage snapshots still retain their original field order and stay exact.
const draftKey=(id:string,moves:Move[]):string=>JSON.stringify([id,moves.map(({id,turn})=>[id,turn])]);
function distinctDrafts(catalog:Level[],held:Held[],seen:Set<string>):DraftChoice[]{
  const all=new Map(catalog.map(l=>[l.id,l]));
  return held.flatMap((h,index)=>{
    const moves=draftMoves(all.get(h.id),h);
    if(!moves)return [];
    const key=draftKey(h.id,moves);
    if(seen.has(key))return [];
    seen.add(key);
    return [{index,id:h.id,moves}];
  });
}
export function listHeldDrafts(catalog:Level[],s:Session):DraftChoice[]{
  return distinctDrafts(catalog,s.held,new Set([draftKey(s.levelId,s.moves)]));
}

// Cache the archive independently of the workspace: a press or an undo can
// change the offer without touching the archived array. Only one matching
// transcript can be hidden from the already-distinct choices.
export function makeDraftOffer(catalog:Level[],s:Session):(workspace:Pick<Session,'levelId'|'moves'>)=>boolean {
  const choices=distinctDrafts(catalog,s.held,new Set());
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
    read(slots[0],catalog);
    return read(slots[1],catalog).session;
  }catch{return null;}
}
function choicesFor(catalog:Level[],s:Session,scope:DraftOrigin,slots:SlotSnapshot):DraftChoice[]{
  const current=listHeldDrafts(catalog,s);
  if(scope==='primary')return current;
  const previous=historicSource(catalog,slots);
  if(!previous)return [];
  // Exclude the live workspace and current archive, but not the inactive workspace of that copy.
  const present=new Set([draftKey(s.levelId,s.moves),...current.map(d=>draftKey(d.id,d.moves))]);
  return distinctDrafts(catalog,previous.held,present);
}
export function openHeldDrafts(store:Store,catalog:Level[],s:Session,origin:DraftOrigin='primary'):DraftOpen{
  try{
    const slots=capture(store),snapshot={getItem:(k:string)=>k===SLOTS[0]?slots[0]:slots[1],setItem:()=>{throw Error('read only')}};
    const seen=observed.get(s);
    if(seen&&!sameSlots(seen,slots))return {status:'stale'};
    const loaded=loadSession(snapshot,catalog);
    if(!loaded.writable)return {status:'blocked'};
    const initial=comparable(s);
    if(comparable(loaded.s)!==initial)return {status:'stale'};
    const choices=choicesFor(catalog,s,origin,slots);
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
    const selected=choicesFor(catalog,s,selection.origin,selection.slots).find(c=>c.index===index);
    if(!selected)return {status:'missing'};
    const moves=selected.moves;
    const held=selection.origin==='primary'?s.held.filter((_,i)=>i!==index):[...s.held];
    const current=catalog.find(l=>l.id===s.levelId);
    if(!current||!recipe(current,s.moves))return {status:'blocked'};
    if(s.moves.length&&!won(current,s.moves)){
      const fallback={kind:'current' as const,id:current.id,value:{revision:current.revision,moves:s.moves}};
      if(!draftMoves(current,fallback))return {status:'blocked'};
      const key=draftKey(current.id,s.moves);
      const alreadyHeld=held.some(h=>{
        if(h.id!==current.id)return false;
        const archived=draftMoves(current,h);
        return archived!==null&&draftKey(h.id,archived)===key;
      });
      if(key!==draftKey(selected.id,moves)&&!alreadyHeld)held.push(fallback);
    }
    next={...s,levelId:selected.id,moves,held:uniqueHeld(held)};
    try{intended=encodeSession(catalog,next);}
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
      observed.set(s,snapshot);observed.set(next!,snapshot);
      return {status:'restored',s:next!};
    }
    const backup=store.getItem(SLOTS[1]);
    return {status:sameSlots([primary,backup],selection.slots)?'not-written':'unknown'};
  }catch{return {status:'unknown'};}
}
