import type {Level,Move} from './core.js';
// Independent inverse-coordinate renderer. Never calls gameplay replay/coverage.
export function referencePaint(level:Level, moves:readonly Move[]):string {
  const n=level.target.length, seen=new Set<string>();
  for(const m of moves){const p=level.plates.find(p=>p.id===m.id);
    if(!p || seen.has(m.id) || !p.turns.includes(m.turn)) throw Error('invalid reference recipe'); seen.add(m.id);}
  let out='';
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){let cell='.';
    for(const m of moves){const p=level.plates.find(p=>p.id===m.id)!;
      const [a,b]=([[x,y],[y,n-1-x],[n-1-x,n-1-y],[n-1-y,x]] as const)[m.turn];
      if(p.mask[b][a]==='#')cell=p.ink;} out+=cell;}return out;
}
export function solve(level:Level,budget=20_000):{solution:Move[]|null;nodes:number;exhausted:boolean}{
  if(!Number.isSafeInteger(budget)||budget<1)throw Error('invalid budget');
  const target=level.target.join(''); let nodes=0, exhausted=false;
  function visit(path:Move[]):Move[]|null{
    if(nodes>=budget){exhausted=true;return null;}nodes++;
    if(referencePaint(level,path)===target)return path;
    for(const p of level.plates) if(!path.some(m=>m.id===p.id))for(const turn of p.turns){
      const r=visit([...path,{id:p.id,turn}]);if(r)return r;if(exhausted)return null;
    }return null;
  }
  const solution=visit([]);return {solution,nodes,exhausted};
}
