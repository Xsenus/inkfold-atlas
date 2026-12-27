import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint} from '../.test-build/solver.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {comparisons,profile} from '../scripts/decision-profile.mjs';
import {minimum} from './campaign-proof.mjs';
const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const anchor=fixture('anchor-96'), proofs=fixture('fifth-campaign');
const find=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const seq=(...names)=>names.map(id=>mv(id));

test('96 fixed anchors and nine revised series persist while the checked catalog extends to 120',()=>{
  const checkpoint=levels.slice(0,120);
  assert.equal(checkpoint.length,120);
  assert.deepEqual(checkpoint.slice(0,96).map(level=>({id:level.id,sha256:createHash('sha256').update(JSON.stringify(level)).digest('hex')})),anchor);
  assert.deepEqual(checkpoint.slice(96).map(l=>l.id),proofs.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(12,15).map(c=>[c.definition.id,c.orders.length]),[
    ['typecase-branches',8],['scales-and-locks',8],['batch-inspection',8]
  ]);
  assert.equal(new Set(campaignSignatures(checkpoint)).size,120);
  assert.equal(new Set(checkpoint.map(l=>canonical({...l,plates:[]}))).size,120);
});
for(const p of proofs)test(p.id+' authentic minimum and reproduceable negative',()=>{
  const level=catalog.get(p.id).level;
  assert.equal(referencePaint(level,p.recipe),level.target.join(''));
  assert.ok(won(level,p.recipe));
  assert.equal(won(level,p.nearMiss),false);
  assert.equal(replay(level,p.nearMiss).join(''),referencePaint(level,p.nearMiss));
  const tray=level.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(level,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(level),[p.minLayers,p.distinctMinimumRecipes]);
});

test('editorial profile flags the known historical mechanical neighbor without deciding its identity',()=>{
  const historical=fixture('revisions-57-72-v1').records[0].level;
  const old=profile(historical), original=profile(find(34)), amended=profile(find(57));
  assert.equal(old.status,'complete');
  assert.equal(old.key,original.key);
  assert.notEqual(amended.key,original.key);
  assert.notEqual(canonical(historical),canonical(find(34)));
  assert.deepEqual(comparisons([original,old,amended],57),[{id:'IA-0057',possible:['IA-0034'],total:1}]);
  assert.deepEqual(profile(find(115),1),{id:'IA-0115',status:'budget',visited:2});
});

test('IA-0098 proves two valid pair orderings with every preparation required for each finish',()=>{
  const p=profile(find(98));
  assert.equal(p.status,'complete');
  assert.equal(p.minimum,4);
  assert.equal(p.plans.length,1);
  assert.equal(p.orders,4);
  assert.deepEqual(p.plans[0].before,[['north','seal'],['north','weft'],['south','seal'],['south','weft']]);
  const l=find(98);
  assert.ok(won(l,seq('south','north','weft','seal')));
  assert.ok(won(l,seq('north','south','seal','weft')));
  assert.equal(won(l,seq('north','seal','south','weft')),false);
});

test('IA-0105 excludes the wrong angular family; IA-0111 couples two poses instead of permitting all combinations',()=>{
  const lock=find(105), mirror=find(111);
  assert.throws(()=>replay(lock,[mv('north',0)]),/illegal/);
  assert.throws(()=>referencePaint(lock,[mv('north',2)]),/invalid reference/);
  for(const [a,b] of [[0,0],[0,2],[2,0],[2,2]])assert.equal(won(mirror,[
    mv('pair-a',a),mv('pair-b',b),...seq('divider','check')
  ]),a===b);
  const graph=profile(mirror);
  assert.equal(graph.plans.length,2);
  assert.deepEqual(graph.cards.filter(x=>x.id.startsWith('pair')).map(x=>x.inMinimum),[[0,2],[0,2]]);
});

test('IA-0115 short combined route has a forced cover; smaller letters allow a longer order without that dependency',()=>{
  const l=find(115), a=seq('field','combined','cap','serial'), b=seq('field','cap','half-one','half-two','serial');
  assert.ok(won(l,a));
  assert.ok(won(l,b));
  assert.equal(won(l,seq('field','cap','combined','serial')),false);
  assert.equal(won(l,seq('field','cap','half-one','serial')),false);
  const p=profile(l);
  assert.equal(p.minimum,4);
  assert.deepEqual(p.plans[0].before,[['combined','cap']]);
  assert.deepEqual(p.cards.filter(x=>x.inMinimum.length===0).map(x=>x.id).sort(),['half-one','half-two']);
});

test('IA-0118 optional trial can be hidden by different later plates depending on its turn',()=>{
  const l=find(118), primary=seq('frame','touch','shade','mark');
  assert.ok(won(l,primary));
  assert.ok(won(l,[mv('test',0),...primary]));
  assert.ok(won(l,[mv('test',2),...primary]));
  assert.ok(won(l,[...primary.slice(0,2),mv('test',0),...primary.slice(2)]));
  assert.equal(won(l,[...primary.slice(0,2),mv('test',2),...primary.slice(2)]),false);
  assert.equal(won(l,[...primary,mv('test',0)]),false);
});

test('IA-0120 fails to reach a match when the three orientation rules are flattened',()=>{
  const p=profile(find(120));
  assert.equal(p.status,'complete');
  assert.equal(p.minimum,6);
  assert.ok(p.orders>1);
  assert.deepEqual(p.cards.filter(x=>x.id==='band').map(x=>x.inMinimum),[[2]]);
  assert.deepEqual(p.cards.filter(x=>x.id==='shade').map(x=>x.inMinimum),[[1]]);
});

test('IA-0101 attaches the same turning plate to a different required successor',()=>{
  const l=find(101), a=mv('end-ink'), b=mv('end-ink',2), base=mv('bridge'), left=mv('binder'), right=mv('stripe'), label=mv('note');
  assert.ok(won(l,[base,right,a,left,label]));
  assert.ok(won(l,[base,left,b,right,label]));
  assert.equal(won(l,[base,left,a,right,label]),false);
  assert.equal(won(l,[base,right,b,left,label]),false);
  const plans=profile(l).plans;
  assert.equal(plans.length,2);
  assert.deepEqual(plans.map(p=>p.before).sort(),[[['end-ink','binder']],[['end-ink','stripe']]]);
});

test('IA-0102 has two exchangeable late actions after the shared crossing',()=>{
  const l=find(102);
  assert.ok(won(l,seq('slant','track','third','seal','margin')));
  assert.ok(won(l,seq('slant','track','third','margin','seal')));
  assert.equal(won(l,seq('slant','track','margin','third','seal')),false);
});

test('IA-0105 fixes one tool in a nonzero pose and cannot use zero even as a trial',()=>{
  const l=find(105);
  assert.deepEqual(l.plates.find(p=>p.id==='south').turns,[2]);
  assert.throws(()=>replay(l,[mv('south')]),/illegal/);
  assert.throws(()=>referencePaint(l,[mv('south',3)]),/invalid reference/);
  assert.equal(profile(l).cards.find(x=>x.id==='south').inMinimum[0],2);
});

test('IA-0113 requires both colors at the kink instead of selecting one duplicate switch',()=>{
  const l=find(113);
  assert.ok(won(l,seq('body','right','other','cap','letter')));
  assert.equal(won(l,seq('body','right','cap','letter')),false);
  assert.equal(won(l,seq('body','other','right','cap','letter')),false);
});

test('archived IA-0116 v1 had two covering branches (historical regression)',()=>{
  const l=fixture('revision-116-v1').level, edge=mv('edge'), tail=mv('tail'), f0=mv('fork'), f2=mv('fork',2);
  assert.ok(won(l,[f0,edge,tail]));
  assert.ok(won(l,[edge,f2,tail]));
  assert.equal(won(l,[edge,f0,tail]),false);
  assert.equal(won(l,[tail,f2,edge]),false);
  const p=profile(l);
  assert.equal(p.minimum,3);
  assert.equal(p.orders,6);
});
