import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {levels} from '../.test-build/levels.js';
import {compactCampaign} from '../scripts/pack-orders.mjs';

test('one offline Vite module restores all authored fields, including lazy text and plate labels',async()=>{
  const result=await build({configFile:false,publicDir:false,logLevel:'silent',plugins:[compactCampaign()],
    build:{write:false,lib:{entry:fileURLToPath(new URL('../src/levels.ts',import.meta.url)),formats:['es']}}});
  const output=[result].flat().flatMap(build=>build.output);
  assert.equal(output.length,1);
  const [chunk]=output;
  assert.equal(chunk.type,'chunk');
  assert.deepEqual(chunk.imports,[]);
  assert.deepEqual(chunk.dynamicImports,[]);
  assert.match(chunk.code,/Copyright \(c\) 2023 Arjun Barrett/);
  const url='data:text/javascript;base64,'+Buffer.from(chunk.code).toString('base64');
  const {levels:bundled}=await import(url);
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
