import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {canonical} from '../scripts/canonical.mjs';
import {minimum} from './campaign-proof.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const head=read('../docs/campaign-manifest.json');
const proof=read('./fixtures/twenty-sixth-campaign.json');
const order=id=>catalog.get(id).level;
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

test('the exact 600 parent orders remain identical behind the next 24 fixed IDs',()=>{
 const first=levels.slice(0,624);
 assert.equal(H(first.slice(0,600)),'af9c4a9df21089693564a03e568c9900e0093dab3b7bbe233b3028306617e65a');
 assert.equal(H(head.slice(0,600)),'6d2a7080d6cbd81bee6a30119c159d22f670347d8bb554faf7383a93a7f17277');
 const staged=first.slice(600);
 assert.deepEqual(staged.map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+601));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,624);
 assert.deepEqual(catalog.chapters.slice(75,78).map(c=>[c.definition.id,c.orders.length]),[
  ['shoemakers-bench',8],['chess-impressions',8],['magnified-marks',8]
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[6,9,6,3]);
});

for(const entry of proof)test(entry.id+' strict minimum, winning replay and failed near miss',()=>{
 const level=order(entry.id);
 assert.deepEqual(minimum(level),[entry.minLayers,entry.distinctMinimumRecipes]);
 assert.equal(replay(level,entry.recipe).join(''),level.target.join(''));
 assert.equal(won(level,entry.nearMiss),false);
 const tray=level.plates.map(p=>({id:p.id,turn:p.turns[0]}));
 assert.ok(!tray.some((_,i)=>won(level,tray.slice(0,i+1))));
});

const scenarios=[
 [601,["a b c d e"],["a b c"]],
 [602,["a e c d f"],["a e c d","a c e d f"]],
 [603,["b:2 a c d e"],["b:2 a c d","a b:2 c d e"]],
 [604,["a c f d e"],["a c b d e"]],
 [605,["a b d","b c e","b d e"],["a b c","c a b","b c a"]],
 [606,["b e c d"],["b a c d"]],
 [607,["d a f e c"],["d a b e c"]],
 [608,["a c d e b f"],["a c d f e b"]],
 [609,["b e c","d:2 b e c"],["d:2 b c"]],
 [610,["b e c d"],["b a c d","b c e d"]],
 [611,["b a f c d"],["b a c d","e:1 a b f c d"]],
 [612,["a c f d e"],["a c b d e"]],
 [613,["a b c d","b c:2 e a"],["a b c","b a c:2 e"]],
 [614,["e b c f d"],["b e c f d"]],
 [615,["a f e c d"],["a e f c d"]],
 [616,["b a:2 d c e f"],["b a c d e f"]],
 [617,["c d b","b c a e"],["b c a","b c d e"]],
 [618,["b d e c"],["b d a c"]],
 [619,["a b d c"],["a b:2 c d"]],
 [620,["b c f d e"],["b c a d e"]],
 [621,["c a:2 d b","a:2 c e b"],["c a:2 b","a:2 c b","a:1 c b d e"]],
 [622,["b d e c"],["d b a c"]],
 [623,["b c a f d e"],["b c a d e"]],
 [624,["b a d e f c"],["b d e f a c"]],
];
test('authored alternative sequences win for the first time; counterexamples do not',()=>{
 for(const [id,good,bad] of scenarios){
  const level=order(idFor(id));
  const first=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(first(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(first(path),-1,id+' '+path);
 }
 const sheet=(id,path)=>replay(order(idFor(id)),decode(path));
 assert.equal(sheet(621,'a:1')[2],'O');
 assert.equal(order('IA-0621').target.join('')[2],'.');
 assert.equal(sheet(621,'c a:2')[8],'O');
 assert.equal(sheet(621,'c a:2 d')[8],'K');
 assert.equal(sheet(621,'a:2 c')[7],'K');
 assert.equal(sheet(621,'a:2 c e')[7],'O');
});

test('reviewed qualifiers account for six alternative routes and distinguish unusable late strokes',()=>{
 const check=(i,yes,no)=>{
  const level=order(idFor(i));
  for(const p of yes)assert.ok(won(level,decode(p)),i+' '+p);
  for(const p of no)assert.ok(!won(level,decode(p)),i+' '+p);
 };
 check(603,['b f a e c d','b a c d e'],['b f a c d','b a c d']);
 check(605,['c a b d','a b c e'],['c a b','a b c']);
 check(609,['d:2 b e c','d:2 e b c','d:2 a c b'],['d:2 b c']);
 check(612,['a c f d e'],['a c b d e','a c b f d e']);
 check(615,['b a c f e d'],['b a c e d']);
 check(621,['a c e b','a:2 c e b','c a:2 d b'],['a c b','a:2 c b']);
});
