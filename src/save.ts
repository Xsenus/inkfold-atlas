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
function persist(store:Store,catalog:Level[],raw:string):void {
  const snapshot=capture(store);
  const [old,backup]=snapshot.map(stored=>{
    if(stored===null)return null;
    try{return {raw:stored,session:read(stored,catalog).session};}
    catch(err){if(err instanceof ProtectedPersistence)throw err;return null;}
  });
  const protectsBackup=old&&backup?coversBackup(old.session,backup.session):true;
  store.setItem(SLOTS[0],raw);
  if(old&&protectsBackup){
    try{store.setItem(SLOTS[1],old.raw);}catch{/* Keep the existing backup. */}
  }
}

export function saveSession(store:Store,catalog:Level[],s:Session):boolean{
  try{const raw=encodeSession(catalog,s);if(raw===null)return false;persist(store,catalog,raw);return true;}
  catch{return false;}
}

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
    if(primary===intended)return {status:'restored',s:next!};
    const backup=store.getItem(SLOTS[1]);
    return {status:sameSlots([primary,backup],selection.slots)?'not-written':'unknown'};
  }catch{return {status:'unknown'};}
}
