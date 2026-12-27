import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {levels} from '../.test-build/levels.js';
import {SLOTS,loadSession,writeSession} from '../.test-build/save.js';

// Run after npm test. Use memory to isolate synchronous CPU work from browser I/O.
const orders=JSON.parse(readFileSync(new URL('../docs/campaign-manifest.json',import.meta.url),'utf8'));
assert.equal(orders.length,levels.length);
const rounds=50,warmup=8;
function measure(run){
  const samples=[];
  for(let n=0;n<warmup+rounds;n++){
    const t=performance.now();
    run(n);
    if(n>=warmup)samples.push(performance.now()-t);
  }
  samples.sort((a,b)=>a-b);
  const mid=Math.floor(rounds/2);
  return {medianMs:+((samples[mid]+samples[rounds-1-mid])/2).toFixed(2),
    p95Ms:+samples[Math.ceil(rounds*.95)-1].toFixed(2)};
}
for(const count of [0,100,500,orders.length]){
  const album=Object.fromEntries(orders.slice(0,count).map(r=>[r.id,{revision:r.revision,moves:r.verifiedRecipe}]));
  const last=orders.at(-1);
  const bytes=[0,1].map(n=>JSON.stringify({schema:2,data:{levelId:last.id,
    current:{revision:last.revision,moves:last.verifiedRecipe.slice(0,n)},album,muted:true,patterns:true,held:[]}}));
  const store={getItem:k=>bytes[SLOTS.indexOf(k)],setItem:(k,v)=>{bytes[SLOTS.indexOf(k)]=v;}};
  const {s}=loadSession(store,levels);
  assert.equal(Object.keys(s.album).length,count);
  const load=measure(()=>{assert.equal(loadSession(store,levels).warning,'');});
  const write=measure(i=>{
    s.moves=last.verifiedRecipe.slice(0,1+i%2);
    assert.equal(writeSession(store,levels,s).primary,'confirmed');
  });
  assert.deepEqual(loadSession(store,levels).s,s);
  console.log(JSON.stringify({node:process.version,count,rounds,chars:bytes[0].length,load,write}));
}
