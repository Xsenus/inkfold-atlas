import test from 'node:test';
import assert from 'node:assert/strict';
import {levels} from '../.test-build/levels.js';
import {solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';

const catalog=levels.slice(0,5);
const [main,backup]=SLOTS;
const first=catalog[0], second=catalog[1];
const proof1=solve(first).solution, proof2=solve(second).solution;
const receipt=(level,moves)=>({revision:level.revision,moves});
const copy=({album={},level=first,held=[],muted=true}={})=>JSON.stringify({schema:2,data:{
  levelId:level.id,current:receipt(level,[]),album,muted,patterns:true,held
}});
function faulted(primary,spare,denied){
  const values=new Map([[main,primary],[backup,spare]]),writes=[];
  return {writes, getItem:key=>values.get(key)??null, setItem(key,value){
    writes.push(key);
    if(key===denied)throw new DOMException('simulated storage rejection','QuotaExceededError');
    values.set(key,value);
  }};
}
const partial=copy({album:{[first.id]:receipt(first,proof1),[second.id]:receipt(second,proof2.slice(0,1))}});
const goodBackup=copy({album:{[second.id]:receipt(second,proof2)}});

test('rejected primary write does not erase the only verified IA-0002 completion',()=>{
  const store=faulted(partial,goodBackup,main);
  const loaded=loadSession(store,catalog);
  assert.equal(loaded.writable,true);
  assert.deepEqual(loaded.s.album[first.id],proof1);
  assert.deepEqual(loaded.s.album[second.id],proof2);
  assert.equal(saveSession(store,catalog,loaded.s),false);
  // Reload on a fresh session, not the in-memory recovered Session.
  const after=loadSession(store,catalog).s.album;
  assert.deepEqual(after[first.id],proof1);
  assert.deepEqual(after[second.id],proof2,
    'a rejected primary replacement must leave the recovered completion on disk');
  assert.equal(store.getItem(backup),goodBackup);
  assert.equal(store.getItem(main),partial);
  assert.deepEqual(store.writes,[main]);
});

test('successful recovery keeps the stronger backup usable even if the new primary later breaks',()=>{
  const store=faulted(partial,goodBackup);
  const loaded=loadSession(store,catalog).s;
  assert.ok(saveSession(store,catalog,loaded));
  const saved=JSON.parse(store.getItem(main));
  assert.equal(saved.schema,2);
  assert.deepEqual(saved.data.album[second.id],receipt(second,proof2));
  assert.deepEqual(saved.data.held,loaded.held);
  assert.equal(store.getItem(backup),goodBackup);
  assert.deepEqual(store.writes,[main]);
  store.setItem(main,'{');
  assert.deepEqual(loadSession(store,catalog).s.album[second.id],proof2);
});

test('healthy rotation commits the new V2 primary before copying the byte-exact prior primary',()=>{
  const old=copy({album:{[first.id]:receipt(first,proof1)},muted:false});
  const redundant=copy({album:{[first.id]:receipt(first,proof1)}});
  const store=faulted(old,redundant);
  const next=loadSession(store,catalog).s;
  next.album[second.id]=proof2;
  assert.ok(saveSession(store,catalog,next));
  assert.deepEqual(store.writes,[main,backup]);
  assert.equal(store.getItem(backup),old);
  assert.equal(JSON.parse(store.getItem(main)).schema,2);
  assert.deepEqual(loadSession(store,catalog).s,next);
});

test('backup-only rotation rejection leaves the committed new primary usable',()=>{
  const old=copy({album:{[first.id]:receipt(first,proof1)}});
  const redundant=copy();
  const store=faulted(old,redundant,backup);
  const next=loadSession(store,catalog).s;
  next.album[second.id]=proof2;
  assert.ok(saveSession(store,catalog,next));
  assert.deepEqual(store.writes,[main,backup]);
  assert.equal(store.getItem(backup),redundant);
  assert.deepEqual(loadSession(store,catalog).s.album[second.id],proof2);
});

test('a rejected old-catalog save preserves a newer receipt, then two successful saves retain the archive',()=>{
  const newerLevel={...first,id:'IA-0999'};
  const newer=[...catalog,newerLevel];
  const newerBackup=copy({album:{[newerLevel.id]:receipt(newerLevel,proof1)}});
  const old=copy({album:{[first.id]:receipt(first,proof1)}});
  const failing=faulted(old,newerBackup,main);
  const loaded=loadSession(failing,catalog).s;
  assert.deepEqual(loaded.held,[{kind:'album',id:newerLevel.id,value:receipt(newerLevel,proof1)}]);
  assert.equal(saveSession(failing,catalog,loaded),false);
  assert.deepEqual(failing.writes,[main]);
  assert.equal(failing.getItem(backup),newerBackup);
  assert.deepEqual(loadSession(failing,newer).s.album[newerLevel.id],proof1);

  const succeeding=faulted(old,newerBackup);
  assert.ok(saveSession(succeeding,catalog,loadSession(succeeding,catalog).s));
  assert.equal(succeeding.getItem(backup),newerBackup);
  assert.ok(saveSession(succeeding,catalog,loadSession(succeeding,catalog).s));
  assert.deepEqual(succeeding.writes,[main,main,backup]);
  for(const key of SLOTS){
    const encoded=JSON.parse(succeeding.getItem(key));
    assert.equal(encoded.schema,2);
    assert.deepEqual(encoded.data.held,loaded.held);
    assert.deepEqual(loadSession({getItem:k=>k===key?succeeding.getItem(key):null},newer).s.album[newerLevel.id],proof1);
  }
});

test('backup-only unrecognized raw archive is not overwritten by partial prior state',()=>{
  const archived=copy({held:[{kind:'raw',id:first.id,value:{field:'old field',value:7}}]});
  const old=copy();
  const store=faulted(old,archived);
  assert.ok(saveSession(store,catalog,loadSession(store,catalog).s));
  assert.equal(store.getItem(backup),archived);
  assert.deepEqual(store.writes,[main]);
});

test('future and oversized envelopes in either slot still cause exactly zero writes',()=>{
  for(const unknown of [JSON.stringify({schema:8,data:{}}),'x'.repeat(450001)]){
    for(const [primary,spare] of [[unknown,goodBackup],[partial,unknown]]){
      const store=faulted(primary,spare);
      assert.equal(loadSession(store,catalog).writable,false);
      assert.equal(saveSession(store,catalog,fresh(catalog)),false);
      assert.deepEqual(store.writes,[]);
      assert.equal(store.getItem(main),primary);
      assert.equal(store.getItem(backup),spare);
    }
  }
});
