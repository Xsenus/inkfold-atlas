import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint} from '../.test-build/solver.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';

const proofs=JSON.parse(readFileSync(new URL('./fixtures/control-campaign.json',import.meta.url),'utf8'));
const anchor=JSON.parse(readFileSync(new URL('./fixtures/anchor-24.json',import.meta.url),'utf8'));
test('first 24 stay fixed and distinct, without capping the full catalog at 24',()=>{
  const cohort=levels.slice(0,anchor.length);
  assert.equal(anchor.length,24);
  assert.deepEqual(cohort.map(level=>({id:level.id,sha256:createHash('sha256').update(JSON.stringify(level)).digest('hex')})),anchor);
  assert.deepEqual(catalog.chapters.slice(0,3).map(c=>[c.definition.id,c.orders.length]),[['street',8],['glasshouse',8],['night',8]]);
  assert.equal(new Set(campaignSignatures(levels)).size,levels.length);
  // Editorial gate for this cohort: don't repeat the picture even with different rules.
  assert.equal(new Set(cohort.map(l=>canonical({...l,plates:[]}))).size,24);
  assert.deepEqual(proofs.map(p=>p.id),cohort.slice(5).map(l=>l.id));
});
function minimum(level){
  const goal=level.target.join('');
  const poses=level.plates.map(p=>[...new Set(p.turns.map(turn=>referencePaint(level,[{id:p.id,turn}])))]
    .map(paint=>Array.from(paint,(ink,i)=>[i,ink]).filter(([,ink])=>ink!=='.')));
  let visits=0;
  for(let depth=1;depth<=poses.length;depth++){
    let matches=0;
    function visit(sheet,available,left){
      assert.ok(++visits<=40000, 'editorial proof exhausted its fixed budget');
      if(!left){matches+=Number(sheet.join('')===goal);return;}
      for(const i of available)for(const pose of poses[i]){
        const copy=sheet.slice();
        for(const [pos,ink] of pose)copy[pos]=ink;
        visit(copy,available.filter(j=>j!==i),left-1);
      }
    }
    visit(Array(goal.length).fill('.'),poses.map((_,i)=>i),depth);
    if(matches)return [depth,matches];
  }
  return [null,0];
}

for(const proof of proofs){
  test(proof.id+' authentic recipe, near miss and minimum independent proof',()=>{
    const level=levels.find(l=>l.id===proof.id);
    assert.ok(level);
    assert.equal(referencePaint(level,proof.recipe),level.target.join(''));
    assert.ok(won(level,proof.recipe));
    assert.equal(replay(level,proof.nearMiss).join(''),referencePaint(level,proof.nearMiss));
    assert.equal(won(level,proof.nearMiss),false);
    assert.deepEqual(minimum(level),[proof.minLayers,proof.distinctMinimumRecipes]);
  });
}
test('control arc has a one-press intro, taught exclusions, a 4-layer bridge, and a 5-layer final',()=>{
  for(const [id,min,plates] of [['IA-0011',2,3],['IA-0016',4,4],['IA-0023',4,5],['IA-0024',5,5]]){
    assert.equal(proofs.find(p=>p.id===id).minLayers,min);
    assert.equal(levels.find(l=>l.id===id).plates.length,plates);
  }
  assert.equal(levels[0].plates.length,1);
});
