import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../.test-build/levels.js';
import {guide} from '../.test-build/guidance.js';
import {restorations,restorationChapters,restorationHint} from '../.test-build/restoration.js';
import {referencePaint} from '../.test-build/solver.js';
import {inspectSpot} from '../.test-build/lens.js';
import {chapterScenes,restorationScenes,settings} from '../.test-build/scenery.js';

test('every series and restoration has its own setting shared between the drawing and sound',()=>{
  assert.deepEqual(new Set(chapterScenes.keys()),new Set(catalog.chapters.map(c=>c.definition.id)));
  assert.equal(restorationScenes.length,restorationChapters.length);
  assert.deepEqual(new Set(chapterScenes.values()),new Set(settings.keys()));
  for(const i of restorationScenes)assert.ok(settings[i]);
});

test('lens traces visible and buried ink, and offers exactly the clean poses across all print jobs',t=>{
  let spots=0,options=0;
  function verify(level,restoring){
    const {plates,target}=level,goal=target.join('');
    const poses=plates.flatMap(p=>p.turns.map(turn=>{
      const move={id:p.id,turn};
      const print=referencePaint(level,[move]);
      return {move,print,stains:[...print].some((ink,i)=>ink!=='.'&&goal[i]==='.')};
    }));
    const path=[...restoring?.fixed??[]];
    const end=restoring?path.length+restoring.budget:plates.length;
    while(true){
      const before=[...referencePaint(level,path)];
      const stack=path.map(m=>poses.find(p=>p.move.id===m.id&&p.move.turn===m.turn));
      const available=poses.filter(p=>!p.stains && !stack.some(s=>s.move.id===p.move.id));
      for(let i=0;i<goal.length;i++){
        const {wanted,trail,candidates}=inspectSpot(level,path,before,i,end-path.length);
        assert.equal(wanted,goal[i]);
        assert.deepEqual(trail.map(({layer})=>layer),stack.flatMap((p,j)=>p.print[i]==='.'?[]:[j]));
        assert.equal(trail.at(-1)?.plate.ink??'.',before[i]);
        const expected=before[i]!==wanted&&wanted!=='.'&&path.length<end?available.filter(p=>p.print[i]===wanted):[];
        assert.deepEqual(candidates.map(c=>({id:c.plate.id,turn:c.turn})),expected.map(p=>p.move),level.id);
        for(const [j,c] of candidates.entries()){
          const after=referencePaint(level,[...path,expected[j].move]);
          assert.equal(c.matched,before.filter((_,k)=>goal[k]===after[k]).length);
          assert.equal(c.spoiled,before.filter((ink,k)=>ink===goal[k]&&ink!==after[k]).length);
          options++;
        }
        spots++;
      }
      if(before.join('')===goal)return;
      assert.ok(path.length<end,level.id);
      const hint=restoring?restorationHint(restoring,path,true):guide(level,path,true);
      assert.ok(hint?.move,level.id);
      path.push(hint.move);
    }
  }
  for(const {level} of catalog.orders)verify(level);
  for(const job of restorations(catalog))verify(job.level,job);
  t.diagnostic(spots+' cells, '+options+' candidate previews checked using the inverse-coordinate renderer');
});

test('an empty reserve blocks every option even with an unused matching plate',()=>{
  const level=catalog.orders[0].level;
  const before=[...referencePaint(level,[])];
  assert.equal(inspectSpot(level,[],before,0,1).candidates.length,1);
  assert.deepEqual(inspectSpot(level,[],before,0,0).candidates,[]);
});
