import assert from 'node:assert/strict';
import test from 'node:test';
import {makeCampaign} from '../.test-build/campaign.js';
import {chapterDefinitions,levels} from '../.test-build/levels.js';
const order=n=>({...levels[0],id:'IA-'+String(n).padStart(4,'0')});
const s=(id,first,last)=>({id,title:id,first,last});
const first=()=>s('street',1,8);

test('IA-0025 is accepted into its declared series without changing the existing anchor',()=>{
  const anchor=levels.slice(0,24), starter=makeCampaign(chapterDefinitions,anchor);
  const expanded=makeCampaign(chapterDefinitions,[...anchor,order(25)]);
  assert.equal(starter.chapters.length,3);
  assert.equal(expanded.chapters.length,4);
  assert.equal(expanded.chapters[3].orders.length,1);
  assert.equal(expanded.get('IA-0025')?.index,24);
  assert.equal(expanded.get('IA-0025')?.indexInChapter,0);
  assert.equal(expanded.chapters[3].definition.id,'mist-maps');
  assert.equal(expanded.get('IA-0024')?.chapterIndex,2);
  assert.equal(expanded.get('IA-0026'),undefined);
});

test('series definitions must be unique, start at one, cover consecutive ordered ranges and fit IDs',()=>{
  for(const invalid of [
    [s('street',2,8)], [first(),s('gap',10,12)], [first(),s('overlap',8,12)],
    [s('later',9,12),first()], [first(),s('street',9,12)], [s('street',1,0)],
    [s('street',1,99999)], [s('street',1,8.5)], [s('!',1,8)], [{id:'x',title:' ',first:1,last:8}]
  ])assert.throws(()=>makeCampaign(invalid,[order(1)]),/series/);
});

test('unknown, nonsequential or missing level IDs cannot enter the campaign',()=>{
  assert.throws(()=>makeCampaign([first()],[]),/covered/);
  assert.throws(()=>makeCampaign([s('tiny',1,1)],[order(1),order(2)]),/covered/);
  for(const invalid of [[order(2),order(1)],[order(1),order(1)],[order(1),order(3)],[{...order(1),id:'IA-1'}]])
    assert.throws(()=>makeCampaign([first()],invalid),/Expected ordered campaign ID/);
});

test('1000 synthetic positions support arbitrary group spans and indexed lookup',()=>{
  const series=[s('short',1,2),s('long',3,999),s('tail',1000,1020)];
  const scale=makeCampaign(series,Array.from({length:1000},(_,i)=>order(i+1)));
  assert.equal(scale.orders.length,1000);
  assert.deepEqual(scale.chapters.map(g=>g.orders.length),[2,997,1]);
  assert.equal(scale.get('IA-0999')?.indexInChapter,996);
  assert.equal(scale.get('IA-1000')?.chapterIndex,2);
  assert.equal(scale.get('IA-1001'),undefined);
});
