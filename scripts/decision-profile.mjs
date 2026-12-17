// Editorial diagnostics only: shapes and release eligibility are verified elsewhere.
import {referencePaint} from '../.test-build/solver.js';

const sort=(a,b)=>a<b?-1:a>b?1:0;
export function profile(level,budget=40_000,{sequences=false}={}){
  const goal=level.target.join('');
  const poses=level.plates.map(p=>{
    const group=new Map();
    for(const t of p.turns){
      const sheet=referencePaint(level,[{id:p.id,turn:t}]);
      if(!group.has(sheet))group.set(sheet,[]);
      group.get(sheet).push(t);
    }
    return [...group].map(([sheet,turns])=>({
      turns,paint:[...sheet].map((c,i)=>[i,c]).filter(([,c])=>c!=='.')
    }));
  });
  let visited=0;
  for(let minimum=1;minimum<=level.plates.length;minimum++){
    const groups=new Map();
    const add=path=>{
      const domain=[...path].sort(([a],[b])=>a-b);
      const key=domain.map(([p,t])=>p+':'+t).join('/');
      const edges=new Set();
      for(let i=0;i<path.length;i++)for(let j=i+1;j<path.length;j++)edges.add(path[i][0]+':'+path[j][0]);
      const known=groups.get(key);
      if(!known)groups.set(key,{domain,edges,orders:1,paths:sequences?[path.map(([p])=>p)]:null});
      else {known.orders++;if(known.paths)known.paths.push(path.map(([p])=>p));for(const pair of known.edges)if(!edges.has(pair))known.edges.delete(pair);}
    };
    function walk(sheet,used,path){
      if(++visited>budget)return false;
      if(path.length===minimum){if(sheet.join('')===goal)add(path);return true;}
      for(const [p,choices] of poses.entries())if(!(used&(1<<p)))for(const [t,pose] of choices.entries()){
        const next=sheet.slice();
        for(const [i,c] of pose.paint)next[i]=c;
        if(!walk(next,used|(1<<p),[...path,[p,t]]))return false;
      }
      return true;
    }
    if(!walk(Array(goal.length).fill('.'),0,[]))return {id:level.id,status:'budget',visited};
    if(!groups.size)continue;
    const plans=[...groups.values()].map(({domain,edges,orders,paths})=>{
      const reduced=[...edges].map(x=>x.split(':').map(Number))
        .filter(([a,b])=>!domain.some(([c])=>edges.has(a+':'+c)&&edges.has(c+':'+b)));
      const graph=domain.map(([p])=>''+reduced.filter(([,b])=>b===p).length+':'+reduced.filter(([a])=>a===p).length).sort().join(',');
      return {orders,graph,...(paths?{sequences:paths.map(items=>items.map(p=>level.plates[p].id))}:{}),placements:domain.map(([p,t])=>({id:level.plates[p].id,turns:poses[p][t].turns})),
        before:reduced.map(([a,b])=>[level.plates[a].id,level.plates[b].id]).sort(([a,b],[c,d])=>sort(a,c)||sort(b,d))};
    });
    const cards=level.plates.map(p=>({id:p.id,allowed:p.turns,
      inMinimum:[...new Set(plans.flatMap(r=>r.placements.find(x=>x.id===p.id)?.turns??[]))].sort((a,b)=>a-b)}));
    // An unlabeled degree signature may collide even for non-isomorphic graphs.
    // It is useful to find neighboring manual comparisons, never a dup verdict.
    const key=JSON.stringify([minimum,level.plates.length-minimum,plans.map(p=>[p.orders,p.graph].join('/')).sort()]);
    return {id:level.id,status:'complete',visited,minimum,orders:plans.reduce((s,p)=>s+p.orders,0),plans,cards,key};
  }
  return {id:level.id,status:'no-solution',visited};
}

export function comparisons(rows,from=1,maxMatches=5){
  const remembered=new Map(), notices=[];
  for(const row of rows){
    if(row.status!=='complete')continue;
    const similar=remembered.get(row.key)??[];
    if(Number(row.id.slice(3))>=from&&similar.length)notices.push({
      id:row.id,possible:similar.slice(-maxMatches),total:similar.length
    });
    remembered.set(row.key,[...similar,row.id]);
  }
  return notices;
}
