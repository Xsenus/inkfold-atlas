import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build,normalizePath} from 'vite';
import {levels} from '../.test-build/levels.js';
import {compactCampaign} from '../scripts/pack-orders.mjs';

async function bundle(fixture){
  const path=fixture?'../src/orders-fixture.ts':'../src/levels.ts';
  const entry=normalizePath(fileURLToPath(new URL(path,import.meta.url)));
  const plugins=[compactCampaign()];
  if(fixture)plugins.push({
    name:'campaign-fixture',
    resolveId(id){if(id===entry)return id;},
    load(id){if(id===entry)return 'export const fixtureOrders='+JSON.stringify(fixture);}
  });
  const result=await build({configFile:false,publicDir:false,logLevel:'silent',plugins,
    build:{write:false,lib:{entry,formats:['es']}}});
  const output=[result].flat().flatMap(build=>build.output);
  assert.equal(output.length,1);
  const [chunk]=output;
  assert.equal(chunk.type,'chunk');
  assert.deepEqual(chunk.imports,[]);
  assert.deepEqual(chunk.dynamicImports,[]);
  assert.match(chunk.code,/Copyright \(c\) 2023 Arjun Barrett/);
  const url='data:text/javascript;base64,'+Buffer.from(chunk.code).toString('base64');
  return import(url);
}

test('one offline Vite module restores all authored fields, including lazy text and plate labels',async()=>{
  const {levels:bundled}=await bundle();
  // Open distant orders first, then compare every string and all gameplay data.
  for(const index of [999,8,7,263,264,519,520,775,776]){
    assert.deepEqual(structuredClone(bundled[index]),levels[index],levels[index].id);
  }
  assert.deepEqual(bundled,levels);
  const last=bundled.at(-1);
  last.note='changed';
  last.plates[0].title='changed';
  assert.equal(last.note,'changed');
  assert.equal(last.plates[0].title,'changed');
  assert.deepEqual(bundled.at(-2),levels.at(-2));
});

test('wide plate IDs, every pose, migrations and both Unicode text paths survive bundling',async()=>{
  const poses=[];
  function extend(prefix){
    if(prefix.length)poses.push(prefix);
    for(let n=0;n<4;n++)if(!prefix.includes(n))extend([...prefix,n]);
  }
  extend([]);
  assert.equal(poses.length,64);
  // Page 1 contains surrogate pairs. Page 2 needs more than 256 distinct symbols.
  const wide=Array.from({length:300},(_,i)=>String.fromCharCode(0x4e00+i)).join('');
  const fixture=Array.from({length:265},(_,i)=>({
    id:'IA-'+String(i+1).padStart(4,'0'),revision:1,title:'Печать 🖋',brief:'Поворот',note:i===264?wide:'🗺',
    target:['B....','.....','.....','.....','....B'],
    plates:[{id:'plate-'+i,title:'Синий угол',ink:'B',mask:['#....','.....','.....','.....','....#'],
      turns:poses[i%poses.length]}]
  }));
  const last=fixture.at(-1);
  last.revision=Number.MAX_SAFE_INTEGER;
  last.replayMigrations=[{fromRevision:1,plateIds:{old:'plate-264'}}];
  const {fixtureOrders:orders}=await bundle(fixture);
  assert.deepEqual(orders,fixture);
  orders[0].plates[0].turns.push(3);
  orders[0].plates[0].mask[0]='changed';
  orders[0].target[0]='changed';
  assert.deepEqual(orders[64],fixture[64]);
});

test('the byte encoder rejects invalid shapes before narrowing any values',()=>{
  const plugin=compactCampaign();
  const invalid=order=>assert.throws(()=>plugin.transform('export const badOrders=['+
    JSON.stringify(order)+']','/src/orders-bad.ts'),/invalid campaign/);
  const order=levels[0],plate=order.plates[0];
  invalid({...order,target:order.target.map(row=>row.replace(/./,'?'))});
  for(const fields of [{ink:'BO'},{turns:['1']},{turns:[0,0]},{turns:[4]},{turns:[]}]){
    invalid({...order,plates:[{...plate,...fields}]});
  }
});
