import {coverage} from '../.test-build/core.js';

const palette=['B','O','K'];
const names=palette.flatMap(a=>palette.filter(b=>b!==a).map(b=>[a,b,palette.find(c=>c!==a&&c!==b)]));

// Remove only an inactive perimeter: a cell counts even if it stays blank in the
// target, provided ANY legal placement can paint it. Group poses by plate because
// the player can use each plate at most once. IDs, titles and list order are not rules.
export function canonical(level){
  const n=level.target.length, variants=[];
  const target=level.target.join('').split('').flatMap((ink,pos)=>ink==='.'?[]:[{ink,pos}]);
  const plates=level.plates.map(p=>({ink:p.ink,poses:p.turns.map(t=>coverage(p.mask,t))}));
  for(let reflect=0;reflect<2;reflect++)for(let rot=0;rot<4;rot++){
    const transform=pos=>{
      let x=pos%n,y=Math.trunc(pos/n);
      if(reflect)x=n-1-x;
      for(let k=0;k<rot;k++)[x,y]=[n-1-y,x];
      return [x,y];
    };
    const active=[...target.map(c=>transform(c.pos)),...plates.flatMap(p=>p.poses.flatMap(s=>s.map(transform)))];
    const left=Math.min(...active.map(p=>p[0])),top=Math.min(...active.map(p=>p[1]));
    const width=Math.max(...active.map(p=>p[0]))-left+1,height=Math.max(...active.map(p=>p[1]))-top+1;
    const cell=i=>{const [x,y]=transform(i);return (y-top)*width+x-left;};
    const posed=plates.map(p=>({ink:p.ink,group:[...new Set(p.poses.map(s=>s.map(cell).sort((a,b)=>a-b).join(',')))].sort().join('/')}));

    for(const mapping of names){
      const color=c=>String(mapping.indexOf(c)+1);
      const desired=Array(width*height).fill('.');
      for(const c of target)desired[cell(c.pos)]=color(c.ink);
      variants.push(width+'x'+height+':'+desired.join('')+':'+posed.map(p=>color(p.ink)+'='+p.group).sort().join(';'));
    }
  }
  return variants.sort()[0];
}

export function campaignSignatures(levels){
  const seen=new Map();
  return levels.map(level=>{
    const key=canonical(level);
    if(seen.has(key))throw Error('Equivalent levels: '+seen.get(key)+' and '+level.id);
    seen.set(key,level.id);return key;
  });
}
