import assert from 'node:assert/strict';
import test from 'node:test';
import {levels} from '../.test-build/levels.js';
import {solve} from '../.test-build/solver.js';
import {won} from '../.test-build/core.js';
import {confirmHeldDraft,listHeldDrafts,loadSession,makeDraftOffer,openHeldDrafts,saveSession,SLOTS} from '../.test-build/save.js';

const [PRIMARY,BACKUP]=SLOTS, old=levels.slice(0,528), current=levels.slice(0,552);
const a=current[528],b=current[529], solved=level=>solve(level).solution;
const earlier=current[0], m=id=>({id,turn:0});
const long=[m('thin'),m('wide')], short=long.slice(0,1);
const record=(level,moves)=>({revision:level.revision,moves});
const draft=(level,moves)=>({kind:'current',id:level.id,value:record(level,moves)});
const seed=(level,moves,held=[],album={})=>JSON.stringify({schema:2,data:{
 levelId:level.id,current:record(level,moves),held,album,muted:false,patterns:false
}});
function memory(primary,backup){
 const files=new Map([[PRIMARY,primary],[BACKUP,backup]].filter(([,v])=>v!=null)), writes=[];
 return {files,writes,getItem:key=>files.get(key)??null,setItem(key,v){writes.push(key);files.set(key,v);}};
}
function opening(store){
 const s=loadSession(store,current).s, panel=openHeldDrafts(store,current,s);
 assert.equal(panel.status,'ready');
 return {panel,s};
}
const snap=store=>SLOTS.map(key=>store.getItem(key));

test('a true 552→528→552 rollback retains the held draft; explicit restore reopens and can continue',()=>{
 assert.equal(won(b,long),false);
 const receipts={[earlier.id]:record(earlier,solved(earlier)),[a.id]:record(a,solved(a))};
 const storage=memory(seed(b,long,[],receipts));
 const downgraded=loadSession(storage,old).s;
 assert.ok(saveSession(storage,old,downgraded));
 assert.ok(saveSession(storage,old,downgraded));
 const {panel,s}=opening(storage);
 assert.notEqual(s.levelId,b.id);
 assert.deepEqual(panel.choices[0],{index:s.held.findIndex(h=>h.id===b.id),id:b.id,moves:long});
 const before=structuredClone(s);
 const restored=confirmHeldDraft(storage,current,s,panel,panel.choices[0].index);
 assert.equal(restored.status,'restored');
 assert.deepEqual(s,before);
 const reopened=loadSession(storage,current).s;
 assert.equal(reopened.levelId,b.id);assert.deepEqual(reopened.moves,long);
 assert.deepEqual(reopened.album,before.album);
 assert.equal(reopened.muted,false);assert.equal(reopened.patterns,false);
 assert.equal(listHeldDrafts(current,reopened).some(choice=>choice.id===b.id),false);
 assert.ok(saveSession(storage,current,reopened));
 assert.deepEqual(loadSession(storage,current).s.moves,long);
});

test('choose a specific archive record even when two records have the same ID; preserve current draft',()=>{
 const active=solved(a).slice(0,1);
 const opaque={kind:'raw',id:b.id,value:{type:'unknown',version:'future'}};
 const oldRev={...draft(b,short),value:{revision:0,moves:short}};
 const status=memory(seed(a,active,[draft(b,short),draft(b,long),opaque,oldRev]));
 const {panel,s}=opening(status),before=snap(status);
 assert.equal(panel.choices.length,2);
 assert.deepEqual(panel.choices.map(c=>[c.id,c.moves]),[[b.id,short],[b.id,long]]);
 assert.equal(confirmHeldDraft(status,current,s,panel,99).status,'missing');
 assert.deepEqual(snap(status),before);assert.deepEqual(status.writes,[]);
 const applied=confirmHeldDraft(status,current,s,panel,panel.choices[1].index);
 assert.equal(applied.status,'restored');
 assert.deepEqual(applied.s.moves,long);
 assert.deepEqual(applied.s.held,[draft(b,short),opaque,oldRev,draft(a,active)]);
 assert.deepEqual(loadSession(status,current).s,applied.s);
});

test('empty, duplicate, wrong revision, unknown extensions and winning prefix are never choices',()=>{
 const spareLevel=current.slice(5,30).find(level=>solved(level).length<level.plates.length);
 assert.ok(spareLevel);
 const win=solved(spareLevel), unused=spareLevel.plates.find(p=>!win.some(m=>m.id===p.id));
 assert.ok(unused);
 const invalid=[draft(b,[]),draft(b,[m('thin'),m('thin')]),draft(b,[{...m('thin'),turn:7}]),
   draft(spareLevel,win),draft(spareLevel,[...win,{id:unused.id,turn:unused.turns[0]}]),draft(b,[{...m('thin'),extra:true}]),
   {...draft(b,long),value:{...record(b,long),later:'unknown'}},
   {...draft(b,long),kind:'album'}, {...draft(b,long),value:{revision:500,moves:long}}];
 const status=memory(seed(a,[],invalid));
 const s=loadSession(status,current).s;
 assert.deepEqual(listHeldDrafts(current,s),[]);
 assert.equal(openHeldDrafts(status,current,s).status,'empty');
 assert.deepEqual(status.writes,[]);
});

test('opening and cancelling do not write; a changed backup or changed live state rejects stale selection',()=>{
 for(const slot of SLOTS){
  const status=memory(seed(a,[],[draft(b,long)]));
  const original=snap(status),{panel,s}=opening(status);
  assert.deepEqual(snap(status),original);assert.deepEqual(status.writes,[]);
  status.files.set(slot,seed(a,solved(a).slice(0,1),[draft(b,long)]));
  const concurrent=snap(status);
  assert.equal(confirmHeldDraft(status,current,s,panel,panel.choices[0].index).status,'stale');
  assert.deepEqual(snap(status),concurrent);assert.deepEqual(status.writes,[]);
 }
 const status=memory(seed(a,[],[draft(b,long)]));const {panel,s}=opening(status);
 s.patterns=true;
 assert.equal(confirmHeldDraft(status,current,s,panel,panel.choices[0].index).status,'stale');
 assert.deepEqual(status.writes,[]);
});

test('backup-only source survives primary refusal and remains recoverable until a confirmed write',()=>{
 const saved=seed(a,[],[draft(b,long)]),status=memory('{',saved),before=snap(status);
 const {panel,s}=opening(status);
 const broken={...status,setItem(key){assert.equal(key,PRIMARY);throw Error('quota');}};
 assert.equal(confirmHeldDraft(broken,current,s,panel,panel.choices[0].index).status,'not-written');
 assert.deepEqual(snap(status),before);
 assert.deepEqual(opening(status).panel.choices,panel.choices);
 const applied=confirmHeldDraft(status,current,s,panel,panel.choices[0].index);
 assert.equal(applied.status,'restored');assert.deepEqual(status.writes,[PRIMARY]);
 assert.equal(status.getItem(BACKUP),saved);
 assert.deepEqual(loadSession(status,current).s.moves,long);
 assert.equal(listHeldDrafts(current,loadSession(status,current).s).length,0);
});

test('write exceptions are reconciled by primary read-back, and unreadable outcomes are never retried',()=>{
 for(const hideAck of [false,true]){
  const status=memory(seed(a,[],[draft(b,long)]));
  const {panel,s}=opening(status);let attempted=0;
  const interrupted={
   getItem(key){if(hideAck&&attempted)throw Error('unavailable');return status.getItem(key);},
   setItem(key,value){assert.equal(key,PRIMARY);attempted++;status.setItem(key,value);throw Error('lost response');}
  };
  const output=confirmHeldDraft(interrupted,current,s,panel,panel.choices[0].index);
  assert.equal(output.status,hideAck?'unknown':'restored');assert.equal(attempted,1);
  assert.deepEqual(loadSession(status,current).s.moves,long);
  assert.notDeepEqual(s.moves,long);
 }
});

test('future envelope and merged receipts over the archive limit block without writes',()=>{
 const valid=seed(a,[],[draft(b,long)]);
 const future=memory(valid,'{"schema":404,"data":{"opaque":true}}');
 const baseline=snap(future);
 assert.equal(openHeldDrafts(future,current,loadSession(future,current).s).status,'blocked');
 assert.deepEqual(snap(future),baseline);assert.deepEqual(future.writes,[]);
 const payload={kind:'raw',id:a.id,value:{blob:''}};
 const empty=seed(a,[],[draft(b,long),payload]);
 payload.value.blob='q'.repeat(450000-empty.length);
 const receipts=Object.fromEntries(current.slice(0,5).map(l=>[l.id,record(l,solved(l))]));
 const saturated=memory(seed(a,[],[draft(b,long),payload]),seed(a,[],[],receipts));
 const {panel,s}=opening(saturated);const before=snap(saturated);
 assert.equal(saturated.getItem(PRIMARY).length,450000);
 assert.equal(confirmHeldDraft(saturated,current,s,panel,panel.choices[0].index).status,'too-large');
 assert.deepEqual(snap(saturated),before);assert.deepEqual(saturated.writes,[]);
});

test('explicit restore never touches backup, even if the first write races a fresh or future snapshot',()=>{
 for(const replacement of [seed(a,[],[draft(current[530],solved(current[530]).slice(0,1))]),'{"schema":400,"data":{"new":true}}']){
  const storage=memory(seed(a,[],[draft(b,long)]),seed(a,[]));
  const {panel,s}=opening(storage);
  const changed={
   getItem:storage.getItem,
   setItem(key,value){
    storage.setItem(key,value);
    if(key===PRIMARY)storage.files.set(BACKUP,replacement);
   }
  };
  const result=confirmHeldDraft(changed,current,s,panel,panel.choices[0].index);
  assert.equal(result.status,'restored');
  assert.deepEqual(storage.writes,[PRIMARY]);
  assert.equal(storage.getItem(BACKUP),replacement);
 }
});

test('a primary write that returns normally but has no effect does not rotate backup',()=>{
 const storage=memory(seed(a,[],[draft(b,long)]),seed(a,[])),before=snap(storage);
 const {panel,s}=opening(storage);
 const seen=[];
 const noOp={getItem:storage.getItem,setItem(key,value){seen.push(key);if(key!==PRIMARY)storage.setItem(key,value);}};
 assert.equal(confirmHeldDraft(noOp,current,s,panel,panel.choices[0].index).status,'not-written');
 assert.deepEqual(seen,[PRIMARY]);assert.deepEqual(snap(storage),before);
});

test('only explicitly opening the healthy historical backup offers its otherwise hidden draft',()=>{
 const another=current[530];
 const use=solved(another).slice(0,1);
 const historic=seed(a,[],[draft(another,use),draft(b,long)]);
 const storage=memory(seed(b,long),historic);
 const s=loadSession(storage,current).s;
 assert.equal(openHeldDrafts(storage,current,s).status,'empty');
 const before=snap(storage);
 const panel=openHeldDrafts(storage,current,s,'historical');
 assert.equal(panel.status,'ready');
 assert.deepEqual(panel.choices,[{index:0,id:another.id,moves:use}]);
 assert.deepEqual(snap(storage),before);assert.deepEqual(storage.writes,[]);
 const applied=confirmHeldDraft(storage,current,s,panel,panel.choices[0].index);
 assert.equal(applied.status,'restored');
 assert.equal(storage.getItem(BACKUP),historic);
 assert.deepEqual(storage.writes,[PRIMARY]);
 assert.deepEqual(applied.s.held,[draft(b,long)]);
 const reopened=loadSession(storage,current).s;
 assert.equal(openHeldDrafts(storage,current,reopened,'historical').status,'empty');
 assert.equal(openHeldDrafts(storage,current,reopened).status,'ready');
 // The UI keeps its original session object. Rebase both snapshots after
 // confirmation so the next local edit works, but stale tabs remain blocked.
 Object.assign(s,applied.s);
 s.muted=!s.muted;
 assert.equal(saveSession(storage,current,s),true);
 assert.equal(saveSession(storage,current,reopened),false);
 // After a later unrelated primary-only snapshot, an explicitly requested earlier backup can
 // offer its archived copy again. There is deliberately no V2 tombstone or private marker.
 storage.files.set(PRIMARY,seed(a,[]));
 const changed=loadSession(storage,current).s;
 assert.equal(openHeldDrafts(storage,current,changed).status,'empty');
 assert.equal(openHeldDrafts(storage,current,changed,'historical').status,'ready');
 assert.equal(storage.getItem(BACKUP),historic);
});

const aliasMoves=moves=>moves.map(({id,turn})=>({turn,id}));
const aliasDraft=(level,moves)=>({kind:'current',id:level.id,value:{moves:aliasMoves(moves),revision:level.revision}});

test('a legal active recipe is not itself an archive choice, regardless of move key order',()=>{
 const historic=seed(a,[],[draft(b,long)]);
 const storage=memory(seed(b,aliasMoves(long),[draft(b,long)]),historic);
 const s=loadSession(storage,current).s,before=snap(storage);
 assert.deepEqual(Object.keys(s.moves[0]),['turn','id']);
 assert.equal(openHeldDrafts(storage,current,s,'historical').status,'empty');
 assert.equal(openHeldDrafts(storage,current,s).status,'empty');
 assert.deepEqual(snap(storage),before);assert.deepEqual(storage.writes,[]);
});

test('field order aliases collapse per archive view, not stored records or distinct recipe order',()=>{
 const reversed=[...long].reverse();
 assert.equal(won(b,reversed),false);
 const duplicate=aliasDraft(b,long), first=draft(b,long), second=draft(b,reversed);
 const preserve=aliasDraft(b,short);
 const primary=seed(a,[],[preserve]), historical=seed(b,long,[first,duplicate,second,draft(b,short)]);
 const storage=memory(primary,historical);
 const {panel:live,s}=opening(storage);
 assert.deepEqual(live.choices,[{index:0,id:b.id,moves:short}]);
 const panel=openHeldDrafts(storage,current,s,'historical');
 assert.equal(panel.status,'ready');
 assert.deepEqual(panel.choices,[{index:0,id:b.id,moves:long},{index:2,id:b.id,moves:reversed}]);
 const applied=confirmHeldDraft(storage,current,s,panel,2);
 assert.equal(applied.status,'restored');
 assert.deepEqual(applied.s.moves,reversed);
 assert.equal(storage.getItem(BACKUP),historical);
 assert.deepEqual(storage.writes,[PRIMARY]);
 assert.equal(JSON.stringify(JSON.parse(storage.getItem(PRIMARY)).data.held),JSON.stringify([preserve]));
 const reopened=loadSession(storage,current).s;
 assert.deepEqual(openHeldDrafts(storage,current,reopened,'historical').choices,[{index:0,id:b.id,moves:long}]);

 const withPrimaryAliases=memory(seed(a,[],[first,duplicate,second]),historical);
 const normal=opening(withPrimaryAliases);
 assert.deepEqual(normal.panel.choices,panel.choices);
 const appliedNormal=confirmHeldDraft(withPrimaryAliases,current,normal.s,normal.panel,2);
 assert.equal(appliedNormal.status,'restored');
 assert.equal(JSON.stringify(appliedNormal.s.held),JSON.stringify([first,duplicate]));
 assert.equal(withPrimaryAliases.getItem(BACKUP),historical);
});

test('restoring a distinct recipe does not add a fallback alias when an exact-revision archived recipe exists',()=>{
 const activeAlias=aliasDraft(b,long), kept=draft(b,short);
 const oldRevision={...draft(b,long),value:{...record(b,long),revision:0}};
 const storage=memory(seed(b,long,[activeAlias,kept,oldRevision]));
 const {panel,s}=opening(storage);
 assert.deepEqual(panel.choices,[{index:1,id:b.id,moves:short}]);
 const applied=confirmHeldDraft(storage,current,s,panel,1);
 assert.equal(applied.status,'restored');
 assert.equal(JSON.stringify(applied.s.held),JSON.stringify([activeAlias,oldRevision]));
 assert.deepEqual(loadSession(storage,current).s.moves,short);
 const wrongOnly=memory(seed(b,long,[kept,oldRevision]));
 const alternate=opening(wrongOnly);
 const fromWrong=confirmHeldDraft(wrongOnly,current,alternate.s,alternate.panel,0);
 assert.equal(fromWrong.status,'restored');
 assert.deepEqual(fromWrong.s.held,[oldRevision,draft(b,long)]);
});


test('a cached archive offer tracks both workspace ID and ordered moves, not raw field order',()=>{
 const before=memory(seed(b,aliasMoves(long),[draft(b,long),aliasDraft(b,long)]));
 const s=loadSession(before,current).s,cached=makeDraftOffer(current,s);
 assert.equal(cached(s),false);
 assert.equal(cached({...s,moves:short}),true);
 assert.equal(cached({...s,moves:long}),false);
 assert.equal(cached({...s,levelId:a.id,moves:long}),true);
 assert.equal(cached({...s,moves:[...long].reverse()}),true);
 assert.equal(makeDraftOffer(current,{...s,held:[]})(s),false);
 assert.equal(makeDraftOffer(current,{...s,held:[...s.held,draft(b,short)]})(s),true);
 assert.deepEqual(before.writes,[]);
});
