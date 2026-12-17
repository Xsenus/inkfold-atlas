import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {minimum} from './campaign-proof.mjs';

const anchor=JSON.parse(readFileSync(new URL('./fixtures/anchor-48.json',import.meta.url),'utf8'));
const proofs=JSON.parse(readFileSync(new URL('./fixtures/tertiary-campaign.json',import.meta.url),'utf8'));
const move=(id,turn=0)=>({id,turn});
const find=id=>catalog.get(id).level;
const proof=id=>proofs.find(p=>p.id===id).recipe;

test('all original 48 stay byte-stable in parsed game data; all 72 shapes and puzzles are different',()=>{
  const checkpoint=levels.slice(0,72);
  assert.equal(checkpoint.length,72);
  assert.deepEqual(checkpoint.slice(0,48).map(level=>({id:level.id,sha256:createHash('sha256').update(JSON.stringify(level)).digest('hex')})),anchor);
  assert.deepEqual(checkpoint.slice(48).map(l=>l.id),proofs.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(6,9).map(c=>[c.definition.id,c.orders.length]),[
    ['workshop-markings',8],['type-and-binding',8],['central-archive',8]
  ]);
  assert.equal(new Set(campaignSignatures(checkpoint)).size,72);
  assert.equal(new Set(checkpoint.map(l=>canonical({...l,plates:[]}))).size,72);
});

for(const p of proofs){
  test(p.id+' genuine minimum recipe and independently reproduced near miss',()=>{
    const level=find(p.id);
    assert.equal(referencePaint(level,p.recipe),level.target.join(''));
    assert.ok(won(level,p.recipe));
    assert.equal(replay(level,p.nearMiss).join(''),referencePaint(level,p.nearMiss));
    assert.equal(won(level,p.nearMiss),false);
    const tray=level.plates.map(t=>move(t.id,t.turns[0]));
    assert.equal(tray.some((_,i)=>won(level,tray.slice(0,i+1))),false);
    assert.deepEqual(minimum(level),[p.minLayers,p.distinctMinimumRecipes]);
  });
}

test('IA-0049 disallows non-detent turns and IA-0055 rejects the decoy on bare paper',()=>{
  const l=find('IA-0049'),r=find('IA-0055');
  assert.throws(()=>replay(l,[move('slots',1)]),/illegal/);
  assert.throws(()=>referencePaint(l,[move('slots',1)]),/invalid reference/);
  assert.ok(won(l,proof('IA-0049')));
  assert.equal(won(r,[move('detour'),...proof('IA-0055')]),false);
});
test('IA-0057 keeps the precedence chains independent; IA-0061 cannot skip the third mark',()=>{
  const l=find('IA-0057');
  function orders(a){return a.length?a.flatMap((m,i)=>orders(a.filter((_,j)=>j!==i)).map(v=>[m,...v])):[[]];}
  const correct=orders(l.plates.map(p=>move(p.id))).filter(p=>won(l,p));
  assert.equal(correct.length,6);
  for(const p of correct){
    const ids=p.map(m=>m.id);
    assert.ok(ids.indexOf('north')<ids.indexOf('north-cover'));
    assert.ok(ids.indexOf('south')<ids.indexOf('south-cover'));
  }
  assert.equal(won(find('IA-0061'),proof('IA-0061').filter(p=>p.id!=='pair')),false);
});
test('IA-0066/0069/0071 distinguish substitute, hideable, and irreversible decoy impressions',()=>{
  const alt=find('IA-0066'),fog=find('IA-0069'),both=find('IA-0071');
  assert.ok(won(alt,[move('large'),move('seal'),move('bar')]));
  assert.equal(won(alt,[move('seal'),move('large'),move('bar')]),false);
  assert.ok(won(fog,[move('inside'),...proof('IA-0069')]));
  assert.equal(won(fog,[move('outside'),...proof('IA-0069')]),false);
  assert.equal(won(fog,[...proof('IA-0069'),move('inside')]),false);
  assert.ok(won(both,proof('IA-0071').map(m=>m.id==='small'?move('medium'):m)));
  assert.equal(won(both,proof('IA-0071').filter(m=>m.id!=='small')),false);
});
test('IA-0072 needs every piece and has a single minimum recipe',()=>{
  const l=find('IA-0072'),p=proofs.at(-1);
  assert.equal(p.minLayers,6);
  assert.equal(p.distinctMinimumRecipes,1);
  for(const missing of p.recipe)assert.equal(won(l,p.recipe.filter(m=>m.id!==missing.id)),false);
});

test('older v2 saves retain the 48 solved records and an in-flight recipe across expansion and downgrade',()=>{
  const memory=new Map(),store={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  const old=levels.slice(0,48),now=levels.slice(0,72);
  const oldSession=fresh(old);
  oldSession.levelId='IA-0048';oldSession.moves=solve(old.at(-1)).solution.slice(0,-1);
  for(const l of old)oldSession.album[l.id]=solve(l).solution;
  assert.ok(saveSession(store,old,oldSession));
  const imported=loadSession(store,now);
  assert.equal(imported.warning,'');
  assert.deepEqual(imported.s,oldSession);
  assert.ok(saveSession(store,now,imported.s));
  for(const l of now.slice(48))imported.s.album[l.id]=solve(l).solution;
  imported.s.levelId='IA-0072';imported.s.moves=imported.s.album['IA-0072'];
  assert.ok(saveSession(store,now,imported.s));
  const downgrade=loadSession(store,old);
  assert.ok(downgrade.writable);
  assert.deepEqual(downgrade.s.album,oldSession.album);
  assert.equal(downgrade.s.held.filter(h=>h.kind==='album').length,24);
  assert.ok(saveSession(store,old,downgrade.s));
  assert.ok(saveSession(store,old,downgrade.s));
  for(const key of SLOTS)assert.equal(JSON.parse(store.getItem(key)).data.held.filter(h=>h.kind==='album').length,24);
  assert.deepEqual(loadSession(store,now).s.album,imported.s.album);
});
