// Historical DFS from 70c50c1 used for deterministic equivalence and benchmark.
import {referencePaint} from '../../.test-build/solver.js';

export function solveBaseline(level,budget=20_000){
  if(!Number.isSafeInteger(budget)||budget<1)throw Error('invalid budget');
  const target=level.target.join(''); let nodes=0, exhausted=false;
  function visit(path){
    if(nodes>=budget){exhausted=true;return null;}nodes++;
    if(referencePaint(level,path)===target)return path;
    for(const p of level.plates) if(!path.some(m=>m.id===p.id))for(const turn of p.turns){
      const r=visit([...path,{id:p.id,turn}]);if(r)return r;if(exhausted)return null;
    }
    return null;
  }
  const solution=visit([]);return {solution,nodes,exhausted};
}
