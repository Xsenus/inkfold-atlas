import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint} from '../.test-build/solver.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {minimum} from './campaign-proof.mjs';

const proofs=JSON.parse(readFileSync(new URL('./fixtures/secondary-campaign.json',import.meta.url),'utf8'));
const move=(id,turn=0)=>({id,turn});
test('new checkpoint extends all 24 anchors to six groups of eight, without visual or mechanical repeats',()=>{
  const cohort=levels.slice(0,48), first=cohort.slice(24);
  assert.equal(first.length,24);
  assert.deepEqual(proofs.map(p=>p.id),first.map(l=>l.id));
  assert.deepEqual(first.map(l=>l.id),Array.from({length:24},(_,i)=>'IA-'+String(i+25).padStart(4,'0')));
  assert.deepEqual(catalog.chapters.slice(3,6).map(c=>[c.definition.id,c.orders.length]),[
    ['mist-maps',8],['depot-mosaic',8],['labels-and-seals',8]
  ]);
  assert.equal(new Set(campaignSignatures(cohort)).size,48);
  assert.equal(new Set(cohort.map(l=>canonical({...l,plates:[]}))).size,48);
});

for(const proof of proofs){
  test(proof.id+' authentic minimum recipe and transparent near-miss proof',()=>{
    const level=catalog.get(proof.id)?.level;
    assert.ok(level);
    assert.equal(referencePaint(level,proof.recipe),level.target.join(''));
    assert.ok(won(level,proof.recipe));
    assert.equal(replay(level,proof.nearMiss).join(''),referencePaint(level,proof.nearMiss));
    assert.equal(won(level,proof.nearMiss),false);
    const tray=level.plates.map(p=>move(p.id,p.turns[0]));
    assert.equal(tray.some((_,i)=>won(level,tray.slice(0,i+1))),false,'default tray is not a working recipe');
    assert.deepEqual(minimum(level),[proof.minLayers,proof.distinctMinimumRecipes]);
  });
}

test('IA-0028 accepts two visibly different tunnel poses only after covering tails',()=>{
  const l=catalog.get('IA-0028').level,first=move('tunnel'),second=move('tunnel',3);
  assert.notEqual(referencePaint(l,[first]),referencePaint(l,[second]));
  for(const tunnel of [first,second]){
    assert.ok(won(l,[tunnel,move('patch'),move('edge')]));
    assert.equal(won(l,[move('patch'),tunnel,move('edge')]),false);
  }
});
test('IA-0034 has two independent precedence chains and all six valid interleavings',()=>{
  const l=catalog.get('IA-0034').level;
  function orders(left){return left.length===0?[[]]:left.flatMap((m,i)=>orders(left.filter((_,j)=>i!==j)).map(p=>[m,...p]));}
  const options=orders(l.plates.map(p=>move(p.id)));
  const winner=options.filter(order=>won(l,order));
  assert.equal(winner.length,6);
  for(const order of winner){
    const ids=order.map(p=>p.id);
    assert.ok(ids.indexOf('left-bed')<ids.indexOf('left-cap'));
    assert.ok(ids.indexOf('right-bed')<ids.indexOf('right-cap'));
  }
});
test('IA-0041 has substitute plates, IA-0043 accepts a safely covered non-minimal stamp',()=>{
  const interchangeable=catalog.get('IA-0041').level,hidden=catalog.get('IA-0043').level;
  for(const id of ['seal-a','seal-b'])assert.ok(won(interchangeable,[move('blue-label'),move(id),move('guard')]));
  assert.ok(won(hidden,[move('foil'),move('orange-tip'),move('hidden'),move('top-seal')]));
  assert.equal(won(hidden,[move('foil'),move('orange-tip'),move('top-seal'),move('hidden')]),false);
});
test('IA-0042 and IA-0046 leave forbidden printed marks; IA-0048 requires every piece',()=>{
  for(const [id,decoy] of [['IA-0042','fake-tag'],['IA-0046','trial']]){
    const l=catalog.get(id).level, proof=proofs.find(p=>p.id===id);
    assert.equal(won(l,[move(decoy),...proof.recipe]),false);
  }
  const end=catalog.get('IA-0048').level, p=proofs.at(-1);
  assert.equal(p.minLayers,6);assert.equal(p.distinctMinimumRecipes,1);
  for(const omitted of p.recipe)assert.equal(won(end,p.recipe.filter(m=>m.id!==omitted.id)),false);
});
