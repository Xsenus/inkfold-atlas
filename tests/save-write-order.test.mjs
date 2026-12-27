import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {levels} from '../.test-build/levels.js';
import {validate,won} from '../.test-build/core.js';
import {fresh,loadSession,saveSession,SLOTS,writeSession} from '../.test-build/save.js';

const [PRIMARY,BACKUP]=SLOTS;
const manifest=JSON.parse(readFileSync(new URL('../docs/campaign-manifest.json',import.meta.url),'utf8'));
const [first,second,third]=manifest, latest=manifest.at(-1);
const prior=levels.slice(0,-24); // Previous 24-order checkpoint.
const quota=()=>new DOMException('synthetic storage fault','QuotaExceededError');
for(const r of [first,second,third,latest]){
  assert.ok(won(levels.find(l=>l.id===r.id),r.verifiedRecipe),r.id);
}
function snapshot({wins=[],active=first,moves=[],held=[],muted=true}={}){
  return JSON.stringify({schema:2,data:{levelId:active.id,current:{revision:active.revision,moves},
    album:Object.fromEntries(wins.map(r=>[r.id,{revision:r.revision,moves:r.verifiedRecipe}])),
    muted,patterns:true,held}});
}
const stamp=(s,r)=>Object.hasOwn(s.album,r.id);
function memory(p,b,{fault,after}={}){
  const map=new Map([[PRIMARY,p],[BACKUP,b]]), attempts=[];
  return {attempts, replace:(k,v)=>map.set(k,v),bytes:()=>[map.get(PRIMARY),map.get(BACKUP)],
    getItem:k=>map.get(k)??null,setItem(k,v){
      attempts.push(k);
      const phase=fault?.(k,v);
      if(phase==='before')throw quota();
      if(phase==='silent')return;
      map.set(k,v);after?.(map,k,v);
      if(phase==='after')throw quota();
    }};
}
const STALE=snapshot({wins:[first]});
const RICH=snapshot({wins:[first,second]});
function edited(store,catalog=levels){const {s}=loadSession(store,catalog);s.muted=!s.muted;return s;}

test('primary quota failure keeps the richer durable backup byte-for-byte',()=>{
  const st=memory(STALE,RICH,{fault:k=>k===PRIMARY?'before':null});
  const s=edited(st);assert.ok(stamp(s,second));
  assert.equal(saveSession(st,levels,s),false);
  assert.deepEqual(st.attempts,[PRIMARY]);assert.deepEqual(st.bytes(),[STALE,RICH]);
  assert.ok(stamp(loadSession(st,levels).s,second));
});

test('a successful primary write keeps sole backup proofs even if primary is subsequently unreadable',()=>{
  const st=memory(STALE,RICH);
  assert.ok(saveSession(st,levels,edited(st)));
  assert.deepEqual(st.attempts,[PRIMARY]);assert.equal(st.getItem(BACKUP),RICH);
  st.replace(PRIMARY,'{unreadable');
  assert.ok(stamp(loadSession(st,levels).s,second));
});

test('a failed write under the previous catalogue preserves a later order, and successful rollback preserves held proof',()=>{
  const richer=snapshot({wins:[first,latest]});
  for(const fail of [true,false]){
    const st=memory(STALE,richer,{fault:k=>fail&&k===PRIMARY?'before':null});
    const s=edited(st,prior);
    assert.ok(!stamp(s,latest)&&s.held.some(h=>h.kind==='album'&&h.id===latest.id));
    assert.equal(saveSession(st,prior,s),!fail);
    assert.equal(st.getItem(BACKUP),richer);
    if(fail)assert.deepEqual(st.bytes(),[STALE,richer]);
    assert.ok(stamp(loadSession(st,levels).s,latest),fail?'interruption':'completed rollback');
  }
});

test('backup quota before or after a safe rotation is not reported as a failed primary write',()=>{
  for(const when of ['before','after']){
    const st=memory(RICH,STALE,{fault:k=>k===BACKUP?when:null});
    assert.deepEqual(writeSession(st,levels,edited(st)),
      {primary:'confirmed',backup:when==='before'?'unchanged':'confirmed'});
    assert.deepEqual(st.attempts,[PRIMARY,BACKUP]);
    assert.equal(st.getItem(BACKUP),when==='before'?STALE:RICH);
    assert.equal(loadSession(st,levels).s.muted,false);
    assert.ok(stamp(loadSession(st,levels).s,second));
  }
});

test('primary exception after commit is confirmed by readback without rotating the backup',()=>{
  const st=memory(RICH,STALE,{fault:k=>k===PRIMARY?'after':null});
  assert.ok(saveSession(st,levels,edited(st)));
  assert.deepEqual(st.attempts,[PRIMARY]);assert.equal(st.getItem(BACKUP),STALE);
  assert.equal(loadSession(st,levels).s.muted,false);
});

test('an unconfirmed primary write does not rotate or retry',()=>{
  const st=memory(RICH,STALE,{fault:k=>k===PRIMARY?'silent':null});
  assert.equal(saveSession(st,levels,edited(st)),false);
  assert.deepEqual(st.attempts,[PRIMARY]);assert.deepEqual(st.bytes(),[RICH,STALE]);
});

test('stale in-memory state preserves both valid album proofs and all held records',()=>{
  const proof={kind:'album',id:latest.id,value:{revision:latest.revision+1,moves:latest.verifiedRecipe}};
  const current={kind:'current',id:latest.id,value:{revision:latest.revision+1,moves:[]}};
  const opaque={kind:'raw',id:first.id,value:{field:'historical record',value:{kept:true}}};
  const backup=snapshot({wins:[second],held:[proof,current,opaque]});
  const st=memory(STALE,backup), stale=fresh(levels);
  assert.ok(saveSession(st,levels,stale));
  const after=JSON.parse(st.getItem(PRIMARY));
  assert.equal(after.schema,2);
  assert.deepEqual(Object.keys(after.data.album).sort(),[first.id,second.id]);
  assert.deepEqual(after.data.held,[proof,current,opaque]);
  assert.equal(st.getItem(BACKUP),backup);
  assert.deepEqual(stale.album,{});
});

test('a different valid unfinished backup is retained without changing the active sheet',()=>{
  const unfinished=snapshot({wins:[first,second],active:second,moves:[second.verifiedRecipe[0]]});
  const st=memory(RICH,unfinished);
  assert.ok(saveSession(st,levels,edited(st)));
  assert.equal(loadSession(st,levels).s.levelId,first.id);
  assert.equal(st.getItem(BACKUP),unfinished);
  st.replace(PRIMARY,'{broken');
  const recovered=loadSession(st,levels).s;
  assert.equal(recovered.levelId,second.id);assert.deepEqual(recovered.moves,[second.verifiedRecipe[0]]);
});

test('rollback enriches a different V2 backup draft without replacing it or changing its settings',()=>{
  const evidence={kind:'raw',id:first.id,value:{example:'original backup metadata'}};
  const later=snapshot({wins:[first,latest],held:[evidence]});
  const original=JSON.parse(snapshot({wins:[first],active:second,moves:[second.verifiedRecipe[0]],
    muted:false,held:[evidence,evidence]}));
  original.data.current.marker='leave this field intact';
  original.data.preference={other:true};
  original.metadata={backup:'carry through'};
  const unfinished=JSON.stringify(original), st=memory(later,unfinished);
  assert.ok(saveSession(st,prior,edited(st,prior)));
  assert.deepEqual(st.attempts,[PRIMARY,BACKUP]);
  const written=JSON.parse(st.getItem(BACKUP)), oldBackup=original.data, newBackup=written.data;
  assert.deepEqual(written.metadata,original.metadata);
  assert.deepEqual(newBackup.current,oldBackup.current);
  assert.deepEqual(newBackup.album[first.id],oldBackup.album[first.id]);
  assert.deepEqual(newBackup.preference,oldBackup.preference);
  assert.deepEqual(newBackup.held.slice(0,2),oldBackup.held);
  assert.deepEqual([newBackup.levelId,newBackup.muted,newBackup.patterns],[oldBackup.levelId,oldBackup.muted,oldBackup.patterns]);
  assert.ok(newBackup.held.some(h=>h.kind==='album'&&h.id===latest.id));
  st.replace(PRIMARY,'{broken');
  const recovered=loadSession(st,levels).s;
  assert.equal(recovered.levelId,second.id);assert.deepEqual(recovered.moves,[second.verifiedRecipe[0]]);
  assert.ok(stamp(recovered,latest));
});

test('a newly changed backup detected after primary commit is left untouched',()=>{
  const changed=snapshot({wins:[first,second,third]});
  const st=memory(RICH,STALE,{after:(map,k)=>{if(k===PRIMARY)map.set(BACKUP,changed);}});
  assert.ok(saveSession(st,levels,edited(st)));
  assert.deepEqual(st.attempts,[PRIMARY]);assert.equal(st.getItem(BACKUP),changed);
  assert.ok(stamp(loadSession(st,levels).s,third));
});

test('primary write with denied readback is distinct from a confirmed unchanged primary',()=>{
  let committed=false;
  const st=memory(RICH,STALE,{after:(_map,k)=>{if(k===PRIMARY)committed=true;}});
  const io={setItem:st.setItem,getItem(k){if(k===PRIMARY&&committed)throw Error('readback unavailable');return st.getItem(k);}};
  assert.deepEqual(writeSession(io,levels,edited(st)),{primary:'uncertain',backup:'skipped'});
  assert.deepEqual(st.attempts,[PRIMARY]);assert.equal(st.getItem(BACKUP),STALE);
  const unchanged=memory(RICH,STALE,{fault:k=>k===PRIMARY?'before':null});
  assert.deepEqual(writeSession(unchanged,levels,edited(unchanged)),{primary:'unchanged',backup:'skipped'});
  assert.deepEqual(unchanged.bytes(),[RICH,STALE]);
});

test('backup error with no readable outcome leaves confirmed primary, without a second attempt',()=>{
  let rotated=false;
  const st=memory(RICH,STALE,{after:(_map,k)=>{if(k===BACKUP)rotated=true;},fault:k=>k===BACKUP?'after':null});
  const io={setItem:st.setItem,getItem(k){if(k===BACKUP&&rotated)throw Error('backup readback unavailable');return st.getItem(k);}};
  assert.deepEqual(writeSession(io,levels,edited(st)),{primary:'confirmed',backup:'uncertain'});
  assert.deepEqual(st.attempts,[PRIMARY,BACKUP]);assert.equal(loadSession(st,levels).s.muted,false);
});

test('external primary change seen before backup rotate aborts and is not called a rollback',()=>{
  let confirmed=false, seen=false;
  const external=snapshot({wins:[first,second,third]});
  const st=memory(RICH,STALE,{after:(_map,k)=>{if(k===PRIMARY)confirmed=true;}});
  const io={setItem:st.setItem,getItem(k){
    if(k===PRIMARY&&confirmed)seen=true;
    if(k===BACKUP&&seen)st.replace(PRIMARY,external);
    return st.getItem(k);
  }};
  assert.deepEqual(writeSession(io,levels,edited(st)),{primary:'uncertain',backup:'skipped'});
  assert.deepEqual(st.attempts,[PRIMARY]);assert.deepEqual(st.bytes(),[external,STALE]);
});

test('unknown schema in either slot never attempts a write',()=>{
  const future=JSON.stringify({schema:3,data:{sentinel:'different app version'}});
  for(const pair of [[STALE,future],[future,RICH]]){
    const st=memory(...pair);
    assert.equal(saveSession(st,levels,fresh(levels)),false);
    assert.deepEqual(st.attempts,[]);assert.deepEqual(st.bytes(),pair);
  }
});

test('a stale tab cannot replace another tab’s newly written active draft, even on a no-op',()=>{
  const fifth=manifest[4], eighth=manifest[7];
  const st=memory(snapshot(),snapshot({active:eighth,moves:[eighth.verifiedRecipe[0]],wins:[second]}));
  const {s:a}=loadSession(st,levels), {s:b}=loadSession(st,levels);
  b.levelId=fifth.id;b.moves=[fifth.verifiedRecipe[0]];
  assert.deepEqual(writeSession(st,levels,b),{primary:'confirmed',backup:'skipped'});
  const durable=st.bytes();
  for(const mutate of [false,true]){
    if(mutate)a.muted=!a.muted;
    assert.deepEqual(writeSession(st,levels,a),{primary:'conflict',backup:'skipped'});
    assert.deepEqual(st.bytes(),durable);
  }
  assert.deepEqual(st.attempts,[PRIMARY]);
  const reloaded=loadSession(st,levels).s;
  assert.equal(reloaded.levelId,fifth.id);
  assert.deepEqual(reloaded.moves,[fifth.verifiedRecipe[0]]);
});

test('a replacement in only the backup also conflicts with a previously loaded session',()=>{
  const st=memory(RICH,STALE), s=edited(st);
  const updated=snapshot({active:third,moves:[third.verifiedRecipe[0]],wins:[first,third]});
  st.replace(BACKUP,updated);
  assert.deepEqual(writeSession(st,levels,s),{primary:'conflict',backup:'skipped'});
  assert.deepEqual(st.attempts,[]);
  assert.deepEqual(st.bytes(),[RICH,updated]);
});

test('one tab can write successive genuine changes after advancing both observed slots',()=>{
  const st=memory(RICH,STALE), s=edited(st);
  assert.deepEqual(writeSession(st,levels,s),{primary:'confirmed',backup:'confirmed'});
  s.patterns=false;
  assert.equal(writeSession(st,levels,s).primary,'confirmed');
  const restored=loadSession(st,levels).s;
  assert.equal(restored.muted,false);assert.equal(restored.patterns,false);
});

const branchOrder=manifest.find(r=>r.id==='IA-0072');
const sameOrderMain=['foundation','direct','repair','seal'].map(id=>({id,turn:0}));
const sameOrderOther=[{id:'bypass',turn:0},{id:'foundation',turn:0},{id:'repair',turn:2},{id:'seal',turn:0}];
const branchLevel=levels.find(l=>l.id===branchOrder.id);
const otherHeld={kind:'album',id:branchOrder.id,value:{revision:branchOrder.revision,moves:sameOrderOther}};
assert.ok(won(branchLevel,sameOrderMain));assert.ok(won(branchLevel,sameOrderOther));

test('an alternate verified held victory of the same order survives saving and backup recovery',()=>{
  const main={...branchOrder,verifiedRecipe:sameOrderMain};
  const left=snapshot({wins:[main]}), right=snapshot({wins:[main],held:[otherHeld]});
  const st=memory(left,right), s=edited(st);
  assert.deepEqual(s.album[branchOrder.id],sameOrderMain);
  assert.ok(saveSession(st,levels,s));
  assert.equal(st.getItem(BACKUP),right);
  assert.deepEqual(JSON.parse(st.getItem(PRIMARY)).data.held,[otherHeld]);
  const recoveredPrimary=loadSession(st,levels).s;
  assert.deepEqual(recoveredPrimary.held,[otherHeld]);
  st.replace(PRIMARY,'{broken');
  const recoveredBackup=loadSession(st,levels).s;
  assert.deepEqual(recoveredBackup.album[branchOrder.id],sameOrderMain);
  assert.deepEqual(recoveredBackup.held,[otherHeld]);
});

test('different verified live recipes for the same order across slots are not silently collapsed',()=>{
  const left=snapshot({wins:[{...branchOrder,verifiedRecipe:sameOrderMain}]});
  const right=snapshot({wins:[{...branchOrder,verifiedRecipe:sameOrderOther}]});
  const st=memory(left,right), s=edited(st);
  assert.deepEqual(s.album[branchOrder.id],sameOrderMain);
  assert.deepEqual(s.held,[otherHeld]);
  assert.ok(saveSession(st,levels,s));
  assert.equal(st.getItem(BACKUP),right);
  assert.deepEqual(JSON.parse(st.getItem(PRIMARY)).data.held,[otherHeld]);
});

test('an explicitly migrated alternate victory keeps its original archived revision and moves',()=>{
  const oldRevision=branchOrder.revision-1;
  const priorIds=Object.fromEntries(sameOrderOther.map(m=>['old-'+m.id,m.id]));
  const withMigration=levels.map(l=>l===branchLevel
    ?{...l,replayMigrations:[...(l.replayMigrations??[]),{fromRevision:oldRevision,plateIds:priorIds}]}
    :l);
  validate(withMigration.find(l=>l.id===branchOrder.id));
  const oldProof={kind:'album',id:branchOrder.id,value:{revision:oldRevision,
    moves:sameOrderOther.map(m=>({...m,id:'old-'+m.id}))}};
  const main={...branchOrder,verifiedRecipe:sameOrderMain};
  const left=snapshot({wins:[main]}), right=snapshot({wins:[main],held:[oldProof]});
  const st=memory(left,right), s=edited(st,withMigration);
  assert.deepEqual(s.held,[oldProof]);
  assert.ok(saveSession(st,withMigration,s));
  assert.deepEqual(JSON.parse(st.getItem(PRIMARY)).data.held,[oldProof]);
  assert.equal(st.getItem(BACKUP),right);
});

test('a previous tab’s active draft changed during validation aborts before the first write',()=>{
  const external=snapshot({active:third,moves:[third.verifiedRecipe[0]],wins:[third]});
  const st=memory(RICH,STALE), s=edited(st);
  let readsOfBackup=0;
  const io={setItem:st.setItem,getItem(k){
    if(k===BACKUP&&++readsOfBackup===2)st.replace(PRIMARY,external);
    return st.getItem(k);
  }};
  assert.deepEqual(writeSession(io,levels,s),{primary:'conflict',backup:'skipped'});
  assert.deepEqual(st.attempts,[]);
  assert.deepEqual(st.bytes(),[external,STALE]);
});
