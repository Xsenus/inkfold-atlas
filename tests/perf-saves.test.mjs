import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {levels} from '../.test-build/levels.js';
import {loadSession,SLOTS,writeSession} from '../.test-build/save.js';

const orders=JSON.parse(readFileSync(new URL('../docs/campaign-manifest.json',import.meta.url),'utf8'));
const [first,second,third,fourth]=orders;
function entry(order,moves=order.verifiedRecipe){
  return {revision:order.revision,moves};
}
function album(rows){
  return Object.fromEntries(rows.map(r=>[r.id,entry(r)]));
}
// Leave several receipts out so a current sheet can be the only proof.
const large=album(orders.slice(4,100));
function slot(order,moves=[],receipts=large,held=[]){
  return JSON.stringify({schema:2,data:{levelId:order.id,current:entry(order,moves),
    album:receipts,muted:true,patterns:true,held}});
}
function memory(...bytes){
  return {bytes,getItem:k=>bytes[SLOTS.indexOf(k)]??null,setItem(k,v){bytes[SLOTS.indexOf(k)]=v;}};
}

test('matching V2 progress is decoded once per operation, never trusted on the next press',()=>{
  const all=album(orders),last=orders.at(-1),catalog=levels.slice();
  const l=catalog[0]={...levels[0]},revision=l.revision;
  let reads=0;
  Object.defineProperty(l,'revision',{get(){reads++;return revision;}});
  const store=memory(slot(last,[],all),slot(last,last.verifiedRecipe.slice(0,1),all));
  const {s}=loadSession(store,catalog);
  assert.equal(reads,1);
  assert.equal(Object.keys(s.album).length,1000);
  reads=0;
  s.moves=last.verifiedRecipe.slice(0,2);
  assert.equal(writeSession(store,catalog,s).primary,'confirmed');
  // One read on admission of the receipt, one to emit its revision.
  assert.equal(reads,2);
  assert.equal(store.bytes[0],slot(last,s.moves,all));
  const before=store.bytes.slice();
  l.target=['..','..'];
  assert.equal(writeSession(store,catalog,s).primary,'unchanged');
  assert.deepEqual(store.bytes,before);
  assert.equal(loadSession(store,catalog).s.album[first.id],undefined);
});

test('a win on one sheet does not authorize rotating away a win on the other',()=>{
  const left=slot(first,first.verifiedRecipe),right=slot(second,second.verifiedRecipe);
  const store=memory(left,right);
  const {s}=loadSession(store,levels);
  assert.deepEqual(s.album[first.id],first.verifiedRecipe);
  assert.deepEqual(s.album[second.id],second.verifiedRecipe);
  assert.equal(writeSession(store,levels,s).backup,'skipped');
  assert.equal(store.bytes[1],right);
  const other=fourth.verifiedRecipe.slice().reverse();
  const different=memory(slot(fourth,fourth.verifiedRecipe),slot(fourth,other));
  const {s:merged}=loadSession(different,levels);
  assert.deepEqual(merged.album[fourth.id],fourth.verifiedRecipe);
  assert.deepEqual(merged.held,[{kind:'album',id:fourth.id,value:entry(fourth,other)}]);
});

test('malformed archive items remain anchored to the current order in each slot',()=>{
  const broken=[{unknown:'future'}];
  const store=memory(slot(first,[],large,broken),slot(third,[],large,broken));
  const {s}=loadSession(store,levels);
  assert.deepEqual(s.held.map(h=>[h.kind,h.id]),[['raw',first.id],['raw',third.id]]);
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  assert.deepEqual(loadSession(store,levels).s.held,s.held);
});

test('identical trailing bytes cannot hide duplicate keys or a different schema',()=>{
  const left=slot(first),right=slot(second,second.verifiedRecipe);
  // A second "current" field overrides both headers. The backup has no win.
  const duplicate=raw=>raw.replace(',"album":',',"current":{"revision":1,"moves":[]},"album":');
  const {s}=loadSession(memory(duplicate(left),duplicate(right)),levels);
  assert.equal(s.album[second.id],undefined);
  const future=right.replace('"schema":2','"schema":3');
  const store=memory(left,future);
  const loaded=loadSession(store,levels);
  assert.equal(loaded.writable,false);
  assert.equal(writeSession(store,levels,loaded.s).primary,'unchanged');
  assert.deepEqual(store.bytes,[left,future]);
});

test('equal-length suffixes with different receipts require independent validation',()=>{
  const other=fourth.verifiedRecipe.slice().reverse();
  const left=slot(first,[],{...large,[fourth.id]:entry(fourth)});
  const right=slot(first,[],{...large,[fourth.id]:entry(fourth,other)});
  assert.equal(left.length,right.length);
  const store=memory(left,right);
  const {s}=loadSession(store,levels);
  assert.deepEqual(s.album[fourth.id],fourth.verifiedRecipe);
  assert.deepEqual(s.held,[{kind:'album',id:fourth.id,value:entry(fourth,other)}]);
  assert.equal(writeSession(store,levels,s).backup,'skipped');
  assert.equal(store.bytes[1],right);
  store.bytes[1]=left;
  assert.equal(writeSession(store,levels,s).primary,'conflict');
});
