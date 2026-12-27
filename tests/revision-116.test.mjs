import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {levels,catalog} from '../.test-build/levels.js';
import {won,replay} from '../.test-build/core.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';
import {profile} from '../scripts/decision-profile.mjs';

const prior=JSON.parse(readFileSync(new URL('./fixtures/revision-116-v1.json',import.meta.url),'utf8'));
const revised=catalog.get('IA-0116').level, mark=(id,turn=0)=>({id,turn});

test('IA-0116 v2 removes the conditional covering graph and teaches symmetric footprints and an irreversible decoy',()=>{
  const before=profile(prior.level),neighbor=profile(catalog.get('IA-0101').level),after=profile(revised);
  assert.equal(prior.level.revision,1);
  assert.equal(revised.revision,2);
  assert.ok(before.plans.every(p=>p.before.length===1));
  assert.ok(neighbor.plans.every(p=>p.before.length===1));
  assert.equal(after.minimum,2);
  assert.equal(after.orders,2);
  assert.equal(after.plans.length,1);
  assert.deepEqual(after.plans[0].before,[]);
  assert.deepEqual(after.cards.find(c=>c.id==='pair').inMinimum,[1,3]);
  assert.ok(levels.slice(0,115).every(l=>profile(l).key!==after.key),'same minimal profile as an earlier short order');
  const direct=mark('pair',1),reverse=mark('pair',3),serial=mark('serial'),fake=mark('imitation');
  assert.equal(referencePaint(revised,[direct]),referencePaint(revised,[reverse]));
  for(const stamp of [direct,reverse]){
    assert.ok(won(revised,[stamp,serial]));
    assert.ok(won(revised,[serial,stamp]));
    assert.equal(won(revised,[fake,stamp,serial]),false);
    assert.equal(replay(revised,[fake,stamp,serial])[12],'B');
  }
  assert.equal(won(revised,[mark('pair',0),serial]),false);
  assert.equal(won(revised,[fake,serial]),false);
});

test('archived IA-0116 v1 proof survives both V2 slots, rollback, and a new v2 achievement',()=>{
  const oldList=levels.map(l=>l.id===revised.id?prior.level:l), data=new Map();
  const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const saved=fresh(oldList);
  saved.levelId=prior.level.id;saved.moves=prior.proof.recipe.slice(0,1);
  for(const l of oldList.slice(0,115))saved.album[l.id]=solve(l).solution;
  saved.album[prior.level.id]=prior.proof.recipe;
  assert.ok(saveSession(store,oldList,saved));
  const next=loadSession(store,levels);
  assert.ok(next.writable);
  assert.match(next.warning,/сохранены отдельно/);
  assert.equal(next.s.levelId,revised.id);
  assert.deepEqual(next.s.moves,[]);
  assert.equal(next.s.album[revised.id],undefined);
  assert.equal(Object.keys(next.s.album).length,115);
  const original={kind:'album',id:prior.level.id,value:{revision:1,moves:prior.proof.recipe}};
  assert.ok(saveSession(store,levels,next.s));assert.ok(saveSession(store,levels,next.s));
  for(const key of SLOTS){
    const {data}=JSON.parse(store.getItem(key));
    assert.ok(data.held.some(h=>JSON.stringify(h)===JSON.stringify(original)));
    assert.equal(data.album[revised.id],undefined);
  }
  assert.deepEqual(loadSession(store,oldList).s.album,saved.album);
  next.s.album[revised.id]=[mark('pair',3),mark('serial')];
  assert.ok(saveSession(store,levels,next.s));assert.ok(saveSession(store,levels,next.s));
  const solved=loadSession(store,levels).s;
  assert.deepEqual(solved.album[revised.id],next.s.album[revised.id]);
  assert.ok(solved.held.some(h=>JSON.stringify(h)===JSON.stringify(original)));
});
