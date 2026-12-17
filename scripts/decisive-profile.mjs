// Screening of forced-order subgraphs, not a verdict about puzzle identity.
import {referencePaint} from '../.test-build/solver.js';

// There are at most six plates, thus at most 6! relabelings. This keeps the
// identity of shared tools across branches (unlike a degree histogram).
function* relabel(ids){
  if(!ids.length){yield [];return;}
  for(let i=0;i<ids.length;i++)for(const rest of relabel(ids.filter((_,j)=>j!==i)))yield [ids[i],...rest];
}

function freeInsertion(plan,id){
  const groups=new Map();
  for(const order of plan.sequences){
    const slot=order.indexOf(id);
    if(slot<0)return false;
    const rest=order.filter(p=>p!==id).join('|');
    const placements=groups.get(rest)??new Set();
    placements.add(slot);groups.set(rest,placements);
  }
  return groups.size>0&&[...groups.values()].every(slots=>slots.size===plan.placements.length);
}

export function decisiveProfile(level,row){
  if(row.status!=='complete')return {key:null,removed:[]};
  if(row.plans.some(p=>!p.sequences))throw Error("Decisive profiles require success sequences");
  const features=new Map();
  for(const card of row.cards){
    const inPlans=row.plans.filter(p=>p.placements.some(v=>v.id===card.id));
    if(!inPlans.length)continue; // No inference about longer or failed routes.
    // Group physical duplicates such as a symmetrical quarter-turn.
    const pose=turn=>referencePaint(level,[{id:card.id,turn}]);
    const legal=new Set(card.allowed.map(pose)).size;
    const successful=new Set(card.inMinimum.map(pose)).size;
    const linked=inPlans.some(p=>p.before.some(edge=>edge.includes(card.id)));
    features.set(card.id,{legal,successful,independent:!linked&&legal===1&&inPlans.length===row.plans.length&&inPlans.every(p=>freeInsertion(p,card.id))});
  }
  const removed=[...features].filter(([,f])=>f.independent).map(([id])=>id).sort();
  const retained=[...features.keys()].filter(id=>!features.get(id).independent);
  if(!retained.length)return {key:null,removed}; // No observed decisive order or pose.
  let key=null;
  for(const order of relabel(retained)){
    const assignment=new Map(order.map((id,i)=>[id,i]));
    const variants=row.plans.map(p=>[
      p.placements.filter(v=>assignment.has(v.id)).map(v=>assignment.get(v.id)).sort((a,b)=>a-b).join(''),
      [...new Set(p.sequences.map(order=>order.filter(id=>assignment.has(id)).map(id=>assignment.get(id)).join('')))].sort().join(',')
    ].join('/')).sort();
    const candidate=JSON.stringify([order.map(id=>{const f=features.get(id);return [f.legal,f.successful];}),variants]);
    if(key===null||candidate<key)key=candidate;
  }
  return {key,removed};
}

export function projectedComparisons(levels,profiles,from){
  const index=new Map(), matches=[];
  for(const [i,level] of levels.entries()){
    const projection=decisiveProfile(level,profiles[i]);
    if(projection.key===null)continue;
    const group=index.get(projection.key)??[];
    if(Number(level.id.slice(3))>=from&&group.length)
      matches.push({id:level.id,removed:projection.removed,possible:group});
    index.set(projection.key,[...group,{id:level.id,removed:projection.removed}]);
  }
  return matches;
}
