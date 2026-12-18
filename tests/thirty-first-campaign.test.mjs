import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {canonical} from '../scripts/canonical.mjs';
import {minimum} from './campaign-proof.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const manifest=read('../docs/campaign-manifest.json');
const proof=read('./fixtures/thirty-first-campaign.json');
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const levelFor=id=>catalog.get(idFor(id)).level;
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

const anchors=[
 [624,'13a8f0c0bcf9cad973427cd2f3793ae1c6fa49677d964068de4256e23a775e74','f856860ec6ab7533b3c87d438f8a6f95776a5dcbcd71beac8e5885fa92f75cb9'],
 [648,'25e2b05107bb21a2714019343bc79c2a4af21897980faf33f3dbdf6db2d5e6b6','801ae929b7b636599c5a0dbe9254faf2c23aa95df8da99dc51d873d6592aa29b'],
 [672,'cf2c6f6483fb1c64071ae2677aa5174263ed8ee49db0280bea5f540018a004b4','3c089138419783cbab94e1a804aa2b0fe6ce0a2b10e91dd04015a8e6cd0dadc8'],
 [696,'818548317b658f2a474ca3b6bbeaae9457415b1f2caa5873b28668590985ac1e','c3f80c8ec500d600510ff396956073a8ebd86e90b6a1107efb2403fec8bdf215'],
 [720,'fed76eb17718e7dccfd3f30d027e175009c3aa1792013bf2d840ab5e7f1c153a','30bb7826caf7a84a3192759b978eaec9fbdf7260e31b031da3debbd0f9872894'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,744);
 assert.deepEqual(first.slice(720).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+721));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,744);
 assert.deepEqual(catalog.chapters.slice(90,93).map(c=>[c.definition.id,c.orders.length]),[
  ['seed-packets',8],['sluice-drawings',8],['printed-cinema',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[7,8,6,3]);
});
for(const entry of proof)test(entry.id+' strict minimum, winning replay and failed near miss',()=>{
 const level=catalog.get(entry.id).level;
 assert.deepEqual(minimum(level),[entry.minLayers,entry.distinctMinimumRecipes]);
 assert.equal(replay(level,entry.recipe).join(''),level.target.join(''));
 assert.equal(won(level,entry.nearMiss),false);
 const tray=level.plates.map(p=>({id:p.id,turn:p.turns[0]}));
 assert.ok(!tray.some((_,i)=>won(level,tray.slice(0,i+1))));
});

const cases=[
 [721,["a d e","b c d e","d c b e"],["d a e","a f d e"]],
 [722,["b a d e f","a d f c e"],["a b d e f","a c f d e"]],
 [723,["a c e f","d c e b","d c b a:2 e"],["c a e f","a:2 c e f"]],
 [724,["b a c","a:2 c b d","a b c d"],["a b c","a:2 b c","b a:1 c d"]],
 [725,["a c d e","c e d b","f c a d e","e c a d b"],["c d a e","a d e c"]],
 [726,["a c d e","c d e b"],["c d e a","d c e b"]],
 [727,["a c d","d c b"],["c a d","a c e d"]],
 [728,["a:2 b:3 c d e f","d a:2 c b:3 e f"],["a b:3 c d e f","a:2 b:3 c f d e"]],
 [729,["a c d","b c d","e d c","c b f d"],["c b d","d e c"]],
 [730,["b a:2 c d e","c b d e a:2"],["b a:2 d c e","b a:2 c e d"]],
 [731,["a b c d","b c f d","f e b c d"],["b c d f","a c b d"]],
 [732,["a d e","c e b d","b d c f e"],["d a e","b d e c"]],
 [733,["a c d e f","c b d e f","f e a d c"],["c a d e f","b c f d e","f e a c d"]],
 [734,["a c d","a d f","f d b"],["c a d","d a f"]],
 [735,["d b f e","a d b f e","c d b f e"],["d b e f","b d f e"]],
 [736,["a:1 b:2 c d e f","b:2 a:1 f c e d"],["a:2 b:2 c d e f","a:1 b:2 e c d f"]],
 [737,["b c d e","d e c b"],["a c d e","b c e d"]],
 [738,["a:2 c b d f","a:2 c b f d e"],["a:2 c b f d","a c b d f","f a:2 c b d e"]],
 [739,["a c d e","b f d e","c e d b"],["d a c e","b d e c"]],
 [740,["a b c d e","b c d e f","a:2 b c d e f"],["a:2 b c d e","b c a:2 d e f"]],
 [741,["a c d e","b f d e","a d e f"],["a d c e","a f e d"]],
 [742,["c a d","a:2 d c e","a c d e"],["a:2 c d","c f:1 a d"]],
 [743,["a b c d e","b c a f e d"],["b c a d e","b c a d e f"]],
 [744,["a:3 b:2 c d f e","f b:2 e a:3 d c"],["a:3 b:2 c d e f","b:2 c a:3 d f e"]]
];

test('verified clues have winning alternatives and an explicit failed path',()=>{
 assert.deepEqual(cases.map(([id])=>idFor(id)),proof.map(row=>row.id));
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const firstWin=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(firstWin(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(firstWin(path),-1,id+' '+path);
 }
});

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('moving a plate changes the repair deadline or leaves an irreversible mark',()=>{
 assert.equal(cell(724,'a:2 c b',1,1),'O');
 assert.equal(cell(724,'a:2 c b d',1,1),'B');
 assert.equal(cell(729,'c b d',3,3),'B');
 assert.equal(cell(729,'c b f d',3,3),'K');
 assert.equal(cell(733,'c a d e f',4,2),'B');
 assert.equal(cell(733,'c b d e f',4,2),'K');
 assert.equal(cell(738,'a:2 c b f d',4,4),'K');
 assert.equal(cell(738,'a:2 c b f d e',4,4),'O');
 assert.equal(cell(740,'a:2 b c d e',3,2),'.');
 assert.equal(cell(740,'a:2 b c d e f',3,2),'O');
 assert.equal(cell(742,'c f:1 a d',4,4),'O');
 assert.equal(levelFor(742).target[3][3],'.');
 assert.equal(cell(743,'b c a d e',5,2),'O');
 assert.equal(cell(743,'b c a f e d',5,2),'B');
});

test('the reviewed spill and rescue clues preserve their precise cells',()=>{
 const z=levelFor(729);
 const marks=path=>replay(z,decode(path)).flatMap((ink,idx)=>ink==='.'?[]:[[idx,ink]]);
 assert.deepEqual(marks('a'),[[3,'B'],[8,'B']]);
 assert.deepEqual(marks('b'),[[3,'B'],[8,'B'],[10,'B']]);
 assert.deepEqual(marks('e'),[[3,'B'],[8,'B'],[11,'B']]);
 assert.equal(cell(729,'c b d f',3,3),'K');
 assert.equal(cell(729,'c b d f',2,1),'K');
 assert.equal(cell(729,'c b f d',2,1),'O');
 assert.ok(!won(z,decode('c b d f')));
 assert.equal(levelFor(733).plates.find(p=>p.id==='d').title,'Кирпичная ранняя риска');
 assert.equal(levelFor(733).plates.find(p=>p.id==='c').title,'Тёмная рама');
 for(const x of [2,4]){
  assert.equal(cell(733,'f e a c d',x,3),'O');
  assert.equal(cell(733,'f e a d c',x,3),'K');
 }
});
