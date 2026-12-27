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
const proof=read('./fixtures/twenty-fifth-campaign.json');
const order=id=>catalog.get(id).level;
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

test('the exact 576 parent orders remain identical behind the next 24 fixed IDs',()=>{
 const first=levels.slice(0,600);
 assert.equal(H(first.slice(0,576)),'c8e9c2c9f14cd76b1d9ead2802c78d1c20cd4b818c77229a752470b392b970db');
 assert.equal(H(head.slice(0,576)),'a936dcea085d39e97e916c390b884cfe07b502178d4a832159770456d5031e71');
 const staged=first.slice(576);
 assert.deepEqual(staged.map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+577));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,600);
 assert.deepEqual(catalog.chapters.slice(72,75).map(c=>[c.definition.id,c.orders.length]),[
  ['snow-prints',8],['light-laboratory',8],['herbarium-sheets',8]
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
 [577,["b c d e","a c b"],["b c a"]],
 [579,["b a:2 e d c","b e d c"],["b a:2 d c"]],
 [580,["b a d c f e","b a c e d"],["b a d c e"]],
 [581,["c d b e"],["c b d e"]],
 [582,["e b a d","c b a d"],["b a e d"]],
 [583,["b e a c d f"],["b e a c d","b e a c d f:2"]],
 [585,["b a c","d c b"],["b d c"]],
 [586,["a:2 e d f c","b a c d"],["a:2 e d c","e a:2 d f c"]],
 [587,["f a c d e","e:2 a b c d"],["e:1 f a c d"]],
 [588,["a c f d e"],["a c b d e","a c d f e"]],
 [590,["b e c d"],["b a c d","b c d e"]],
 [591,["b a c d f e"],["b a c d e"]],
 [592,["b a c d e f","a b:2 c d e f"],["a b c d e f","a d b:2 c e f"]],
 [593,["b d e c"],["b d c e"]],
 [594,["a c b f d","a c e d"],["a c b d"]],
 [597,["b d c"],["b a c"]],
 [598,["e a f c d","a c e d"],["e a c d","e a f:2 c d"]],
 [600,["a d b c f e"],["a d b c f:2 e"]],
];
test('first-winning alternatives and rejected prefixes match the printed clues',()=>{
 for(const [id,good,bad] of scenarios){
  const level=order(idFor(id));
  const first=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(first(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(first(path),-1,id+' '+path);
 }
 const sheet=(id,path)=>replay(order(idFor(id)),decode(path));
 assert.equal(sheet(583,'b e a c d')[15],'K');
 assert.equal(sheet(583,'b e a c d f')[15],'O');
 assert.equal(order('IA-0587').target.join('')[13],'.');
 assert.equal(sheet(587,'e:1')[13],'B');
 assert.equal(order('IA-0600').target.join('')[19],'.');
 assert.equal(sheet(600,'f:2')[19],'K');
});

test('the five reviewed hints describe the alternative orders without excluding valid finishes',()=>{
 const check=(id,yes,no)=>{
  const level=order(idFor(id));
  for(const p of yes)assert.ok(won(level,decode(p)),id+' '+p);
  for(const p of no)assert.ok(!won(level,decode(p)),id+' '+p);
 };
 check(586,['a b f c d','a:2 b f c d','a:2 e f c d'],['a:2 b c d']);
 check(587,['b f a c d e','b a c d e'],['b a c d']);
 check(594,['b a c e d'],['b a c d']);
 check(598,['b a c e d','b a f c d'],['b a c d']);
 check(600,['a d b c f e','a b c f d e'],['a b c f e d']);
});
