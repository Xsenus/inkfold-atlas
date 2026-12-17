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
  const target=level.target.join('');
  const blank=Array<string>(target.length).fill('.');
  const incorrect=blank.reduce((count,cell,i)=>count+Number(cell!==target[i]),0);
  if(incorrect===0)return {solution:[],nodes:1,exhausted:false};
  // Compute each legal placement once using the inverse-coordinate renderer, not
  // gameplay coverage. The visited node order and budget checks stay unchanged.
  const footprints=level.plates.map(plate=>plate.turns.map(turn=>{
    const move={id:plate.id,turn}, indices:number[]=[];
    const sheet=referencePaint(level,[move]);
    for(let i=0;i<sheet.length;i++)if(sheet[i]!=='.')indices.push(i);
    return {move,indices,ink:plate.ink};
  }));
  const path:Move[]=[];
  let nodes=0,exhausted=false;
  function visit(board:string[],used:number,mismatch:number):boolean {
    if(nodes>=budget){exhausted=true;return false;}nodes++;
    if(mismatch===0)return true;
    for(const [p,options] of footprints.entries()){
      const flag=1<<p; // Valid campaign levels have at most six plates.
      if(used&flag)continue;
      for(const option of options){
        const next=board.slice();let misses=mismatch;
        for(const i of option.indices){
          misses+=Number(option.ink!==target[i])-Number(board[i]!==target[i]);
          next[i]=option.ink;
        }
        path.push(option.move);
        if(visit(next,used|flag,misses))return true;
        path.pop();
        if(exhausted)return false;
      }
    }
    return false;
  }
  return {solution:visit(blank,0,incorrect)?path:null,nodes,exhausted};
}
