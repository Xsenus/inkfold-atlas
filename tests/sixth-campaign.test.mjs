import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {won,replay} from '../.test-build/core.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {profile} from '../scripts/decision-profile.mjs';
import {decisiveProfile} from '../scripts/decisive-profile.mjs';
import {minimum} from './campaign-proof.mjs';

const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const anchor=fixture('anchor-120'), proofs=fixture('sixth-campaign');
const find=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mk=(id,turn=0)=>({id,turn});
const run=(id,...moves)=>won(find(id),moves.map(m=>typeof m==='string'?mk(m):m));
const editorial=l=>profile(l,40_000,{sequences:true});
const projected=l=>decisiveProfile(l,editorial(l));

test('120 content anchors and the next 24 fixed orders preserve IDs, series and distinct targets',()=>{
  const prefix=levels.slice(0,144);
  assert.equal(prefix.length,144);
  assert.deepEqual(prefix.slice(0,120).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(120).map(l=>l.id),proofs.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(15,18).map(c=>[c.definition.id,c.orders.length]),[
    ['shelf-print',8],['labels-in-motion',8],['restoration-circuit',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,144);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,144);
});

for(const p of proofs)test(p.id+' fixed shortest recipe, real replay and false alternative',()=>{
  const level=catalog.get(p.id).level;
  assert.equal(referencePaint(level,p.recipe),level.target.join(''));
  assert.ok(won(level,p.recipe));
  assert.equal(won(level,p.nearMiss),false);
  assert.equal(replay(level,p.nearMiss).join(''),referencePaint(level,p.nearMiss));
  const tray=level.plates.map(t=>mk(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(level,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(level),[p.minLayers,p.distinctMinimumRecipes]);
});

test('projected exact order detects a historical copy with two unrelated plates added; it keeps coupled choices',()=>{
  const base=find(101), historical=fixture('revision-116-v1').level;
  assert.notEqual(editorial(base).key,editorial(historical).key);
  assert.notEqual(canonical(base),canonical(historical));
  assert.equal(projected(base).key,projected(historical).key);
  assert.deepEqual(projected(base).removed,['bridge','note']);
  assert.deepEqual(projected(historical).removed,[]);
  assert.notEqual(projected(base).key,projected(find(116)).key);
  assert.notEqual(projected(find(126)).key,projected(find(111)).key);
  assert.notEqual(projected(find(134)).key,projected(find(98)).key);
  assert.notEqual(projected(find(134)).key,projected(find(136)).key);
  assert.notEqual(projected(find(140)).key,projected(find(130)).key);
});

test('disjunctive shared cell IA-0121 survives projection even without a fixed precedence pair',()=>{
  const row=editorial(find(121));
  assert.equal(row.orders,4);
  assert.deepEqual(row.plans[0].before,[]);
  assert.deepEqual(projected(find(121)).removed,[]);
  assert.ok(projected(find(121)).key);
  assert.ok(run(121,'pad','spine','number'));
  assert.ok(run(121,'number','spine','pad'));
  assert.ok(run(121,'spine','pad','number'));
  assert.equal(run(121,'pad','number','spine'),false);
});

test('the substitution in IA-0123 is not IA-0077: one route needs both covers, the other needs one',()=>{
  assert.notEqual(projected(find(123)).key,projected(find(77)).key);
  assert.ok(run(123,'north','label','black'));
  assert.ok(run(123,'south','label','black'));
  assert.ok(run(123,'black','north','label'));
  assert.equal(run(123,'black','south','label'),false);
  assert.equal(run(123,'label','south','black'),false);
});

test('IA-0129 has exactly three distinct cover branches and forbids the fourth rotation',()=>{
  const l=find(129), rows=editorial(l);
  assert.equal(rows.plans.length,3);
  assert.deepEqual(rows.plans.flatMap(p=>p.before).sort(),[['tag','left'],['tag','north'],['tag','right']]);
  assert.throws(()=>replay(l,[mk('tag',2)]),/illegal/);
  for(const [turn,cover] of [[0,'north'],[1,'right'],[3,'left']]){
    const other=['north','right','left'].filter(c=>c!==cover);
    assert.ok(run(129,...other,mk('tag',turn),cover));
    assert.equal(run(129,cover,mk('tag',turn),...other),false);
  }
});

test('optional trials have different recovery domains: one cover, no cover or two covers',()=>{
  assert.ok(run(132,'type','shield'));
  assert.ok(run(132,'type','test-good','shield'));
  assert.equal(run(132,'type','shield','test-good'),false);
  assert.equal(run(132,'type','test-bad','shield'),false);
  assert.ok(run(137,'upper','lower','connect'));
  assert.ok(run(137,'trial','lower','upper','connect'));
  assert.equal(run(137,'upper','trial','lower','connect'),false);
  assert.equal(run(137,'lower','trial','upper','connect'),false);
});

test('IA-0135 short stencil allows an early finishing edge, split route must repair both different tips',()=>{
  assert.ok(run(135,'edge-a','edge-b','full'));
  assert.ok(run(135,'top','edge-a','lower','edge-b'));
  assert.ok(run(135,'lower','edge-b','top','edge-a'));
  assert.equal(run(135,'edge-a','top','lower','edge-b'),false);
  assert.equal(run(135,'top','edge-a','edge-b','lower'),false);
  assert.equal(run(135,mk('full',1),'edge-a','edge-b'),false);
});

test('IA-0141 couples paired poses AND two finishing tools; swapping left and right poses is valid',()=>{
  for(const [left,right] of [[0,0],[0,2],[2,0],[2,2]]){
    assert.equal(run(141,mk('b-a',left),mk('b-b',right),'floor','gate'),left!==right);
  }
  assert.ok(run(141,mk('b-a',0),mk('b-b',2),'gate','floor'));
  assert.equal(run(141,'floor',mk('b-a',0),mk('b-b',2),'gate'),false);
  assert.equal(run(141,'gate',mk('b-a',0),mk('b-b',2),'floor'),false);
});

test('IA-0144 shortest routes have three or one prerequisite at the same move count',()=>{
  assert.ok(run(144,'joined','back','edge','tag'));
  assert.ok(run(144,'edge','back','wide','tag'));
  assert.equal(run(144,'edge','back','joined','tag'),false);
  assert.equal(run(144,'tag','wide','back','edge'),false);
  assert.equal(run(144,'thin','tag','back','edge'),false);
});

test('IA-0124 has a last-writer disjunction, rather than the fixed IA-0058 diamond',()=>{
  assert.notEqual(projected(find(124)).key,projected(find(58)).key);
  assert.ok(run(124,'leaf','hinge-l','zip','hinge-r','patch'));
  assert.ok(run(124,'leaf','patch','hinge-r','hinge-l','zip'));
  assert.equal(run(124,'leaf','patch','hinge-l','zip','hinge-r'),false);
});

test('IA-0125 covers three physical poses but the fourth leaves an irreversible white-field mark',()=>{
  for(const turn of [0,1,2]){
    assert.ok(run(125,mk('wedge',turn),'dark'));
    assert.equal(run(125,'dark',mk('wedge',turn)),false);
  }
  assert.equal(run(125,mk('wedge',3),'dark'),false);
  assert.notEqual(projected(find(125)).key,projected(find(28)).key);
});

test('IA-0143 repairs a wrong prefix with an alternate recipe and rejects the turned replacement',()=>{
  const wrong=[mk('a',2),'z','cap'];
  assert.equal(run(143,...wrong),false);
  assert.ok(run(143,...wrong,'extra'));
  assert.equal(run(143,...wrong,mk('extra',1)),false);
});

test('a 120-order catalog cannot award order 121, yet two writes do not lose the new receipt or partial replay',()=>{
  const old=levels.slice(0,120), newer=levels.slice(0,144);
  const s=fresh(newer), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const row of newer.slice(0,121))s.album[row.id]=solve(row).solution;
  s.levelId='IA-0122';
  s.moves=solve(find(122)).solution.slice(0,2);
  assert.ok(saveSession(storage,newer,s));
  const downgraded=loadSession(storage,old);
  assert.equal(downgraded.s.album['IA-0121'],undefined);
  assert.notEqual(downgraded.s.levelId,'IA-0122');
  assert.match(downgraded.warning,/сохранены отдельно/);
  downgraded.s.muted=true;
  assert.ok(saveSession(storage,old,downgraded.s));
  downgraded.s.patterns=true;
  assert.ok(saveSession(storage,old,downgraded.s));
  for(const key of SLOTS){
    const held=JSON.parse(files.get(key)).data.held;
    assert.deepEqual(held.find(x=>x.id==='IA-0121').value,{revision:1,moves:s.album['IA-0121']});
    assert.deepEqual(held.find(x=>x.id==='IA-0122').value,{revision:1,moves:s.moves});
    const up=loadSession({getItem:k=>k===key?files.get(key):null},newer).s;
    assert.deepEqual(up.album,s.album);
    assert.ok(up.held.some(x=>x.id==='IA-0122'));
  }
});
