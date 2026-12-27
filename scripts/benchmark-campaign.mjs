import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpus,totalmem,release,platform,arch} from 'node:os';
import {performance} from 'node:perf_hooks';
import {levels} from '../.test-build/levels.js';
import {solve} from '../.test-build/solver.js';
import {campaignSignatures} from './canonical.mjs';
import {profile} from './decision-profile.mjs';
import {solveBaseline} from '../tests/fixtures/solver-baseline-70c50c1.mjs';

const rounds=Number(process.env.BENCH_ROUNDS??30);
if(!Number.isSafeInteger(rounds)||rounds<20||rounds>100)throw Error('Use 20 to 100 rounds');
const warmups=4;
const benchmarkCatalog=levels.slice(0,120);
assert.equal(benchmarkCatalog.length,120,'fixed catalog for the 70c50c1 comparison');
const scope=[{name:'catalog-120',data:benchmarkCatalog},...['IA-0003','IA-0088','IA-0115','IA-0112'].map(id=>({
  name:id,data:[benchmarkCatalog.find(l=>l.id===id)]
}))];
let sink=0;
function timed(fn,samples){
  const t=performance.now();
  const n=fn();
  samples?.push(performance.now()-t);
  sink=(sink+n)|0;
}
function stats(xs){
  const a=[...xs].sort((x,y)=>x-y), round=n=>Number(n.toFixed(4));
  return {medianMs:round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2),
    p95Ms:round(a[Math.ceil(a.length*.95)-1])};
}
const measured=[];
for(const {name,data} of scope){
  const before=data.map(l=>solveBaseline(l));
  assert.deepEqual(data.map(l=>solve(l)),before,name+' exact solver behavior');
  const actions=[
    ['baselineSolve',()=>data.reduce((s,l)=>s+solveBaseline(l).nodes,0)],
    ['optimizedSolve',()=>data.reduce((s,l)=>s+solve(l).nodes,0)],
    ['canonicalize',()=>campaignSignatures(data).length],
    ['editorProfile',()=>data.reduce((s,l)=>s+profile(l).visited,0)]
  ];
  const samples=actions.map(()=>[]);
  for(let i=-warmups;i<rounds;i++)for(let j=0;j<actions.length;j++){
    // Rotate phase order to reduce the effect of consistently going first or last.
    const k=(j+i+warmups)%actions.length;
    timed(actions[k][1],i<0?null:samples[k]);
  }
  measured.push({scope:name,levels:data.length,solverNodes:before.reduce((s,x)=>s+x.nodes,0),
    phases:Object.fromEntries(actions.map(([key],i)=>[key,stats(samples[i])]))});
}
console.log(JSON.stringify({
  baselineAlgorithm:'70c50c1db3511a64697eafef90be7bd1969be810',
  catalogBase:process.env.BENCH_CATALOG_REF??null,
  catalogSHA256:createHash('sha256').update(JSON.stringify(benchmarkCatalog)).digest('hex'),rounds,warmups,
  machine:{cpu:cpus()[0]?.model.trim(),logicalCpu:cpus().length,ramGiB:Number((totalmem()/2**30).toFixed(1)),
    os:platform(),kernel:release(),arch:arch(),node:process.version,v8:process.versions.v8},
  solverBudget:20_000,editorBudget:40_000,measured,sink
},null,2));
