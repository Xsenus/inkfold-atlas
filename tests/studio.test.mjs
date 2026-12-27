import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../.test-build/levels.js';
import {won} from '../.test-build/core.js';
import {createStudio} from '../.test-build/studio.js';
import {restorationHint} from '../.test-build/restoration.js';
import {SLOTS} from '../.test-build/save.js';

function store(){
  const values=new Map();
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
}
function solve(studio,index){
  studio.select(index);
  const {order,moves}=studio.active,stack=[...moves];
  while(!won(order.level,stack)){
    const next=restorationHint(order,stack,true);
    assert.ok(next?.move);
    stack.push(next.move);
    studio.record(stack);
    assert.notEqual(studio.active.moves,stack);
  }
  return stack;
}

test('unfinished restorations resume per tab without updating the campaign',()=>{
  const storage=store(),tab=store();
  for(const key of SLOTS)storage.setItem(key,'unrelated');
  const game=createStudio(catalog,storage,tab);
  assert.equal(game.active,undefined);
  const i=game.orders().findIndex(o=>o.budget>=2);
  game.select(i);
  const {order,moves}=game.active;
  const partial=[...moves,restorationHint(order,moves,true).move];
  game.record(partial);
  const loaded=createStudio(catalog,storage,tab);
  assert.deepEqual(loaded.active.moves,partial);
  assert.equal(loaded.progress()[i].done,false);
  loaded.select(undefined);
  assert.equal(createStudio(catalog,storage,tab).active,undefined);
  const other=createStudio(catalog,storage,store());
  other.select(i);
  assert.deepEqual(other.active.moves,order.fixed);
  assert.equal(storage.values.size,SLOTS.length);
  for(const key of SLOTS)assert.equal(storage.getItem(key),'unrelated');
});

test('proofs survive undo, different winners in two tabs and removal of tab state',()=>{
  const storage=store(),tab=store();
  const a=createStudio(catalog,storage,tab),b=createStudio(catalog,storage,store());
  const first=solve(a,0);
  const second=solve(b,1);
  a.record(a.active.order.fixed);
  assert.deepEqual(a.progress().slice(0,2).map(v=>v.done),[true,true]);
  assert.deepEqual(createStudio(catalog,storage,tab).active.moves,a.active.order.fixed);
  const reopened=createStudio(catalog,storage,store());
  reopened.select(0);assert.deepEqual(reopened.active.moves,first);
  reopened.select(1);assert.deepEqual(reopened.active.moves,second);
  assert.equal(storage.values.size,2);
});

test('unknown, invalid, over-budget or unfinished moves never become permanent proofs',()=>{
  const storage=store();
  solve(createStudio(catalog,storage,store()),0);
  const [key]=storage.values.keys();
  for(const malformed of ['','{}','null','[]','['.repeat(1500),'[{"id":"base","turn":0}]',
    '[{"id":"missing","turn":1}]','[{"id":"a","turn":5}]','[{"id":"a","turn":0},{"id":"b","turn":0}]']){
    storage.setItem(key,malformed);
    const studio=createStudio(catalog,storage,store());
    assert.equal(studio.progress()[0].done,false);
    studio.select(0);
    assert.deepEqual(studio.active.moves,studio.active.order.fixed);
    assert.equal(storage.getItem(key),malformed);
  }
});

test('storage denied or silently discarded still permits play, with a warning',()=>{
  const denied=()=>{throw new Error('denied')};
  for(const db of [{getItem:denied,setItem:denied},{getItem:()=>null,setItem:()=>{}}]){
    const studio=createStudio(catalog,db,db);
    const recipe=solve(studio,1);
    assert.ok(studio.notice);
    assert.ok(studio.progress()[1].done);
    studio.select(0);studio.select(1);
    assert.deepEqual(studio.active.moves,recipe);
  }
});
