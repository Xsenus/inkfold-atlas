import assert from 'node:assert/strict';
import {referencePaint} from '../.test-build/solver.js';

export function minimum(level){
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
