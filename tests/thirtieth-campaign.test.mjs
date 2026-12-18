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
const proof=read('./fixtures/thirtieth-campaign.json');
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const levelFor=id=>catalog.get(idFor(id)).level;
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

const anchors=[
 [624,'13a8f0c0bcf9cad973427cd2f3793ae1c6fa49677d964068de4256e23a775e74','f856860ec6ab7533b3c87d438f8a6f95776a5dcbcd71beac8e5885fa92f75cb9'],
 [648,'25e2b05107bb21a2714019343bc79c2a4af21897980faf33f3dbdf6db2d5e6b6','801ae929b7b636599c5a0dbe9254faf2c23aa95df8da99dc51d873d6592aa29b'],
 [672,'cf2c6f6483fb1c64071ae2677aa5174263ed8ee49db0280bea5f540018a004b4','3c089138419783cbab94e1a804aa2b0fe6ce0a2b10e91dd04015a8e6cd0dadc8'],
 [696,'818548317b658f2a474ca3b6bbeaae9457415b1f2caa5873b28668590985ac1e','c3f80c8ec500d600510ff396956073a8ebd86e90b6a1107efb2403fec8bdf215'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,720);
 assert.deepEqual(first.slice(696).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+697));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,720);
 assert.deepEqual(catalog.chapters.slice(87,90).map(c=>[c.definition.id,c.orders.length]),[
  ['observatory-prints',8],['confectionery-moulds',8],['weather-station-cards',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[7,10,6,1]);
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
 [697,["a e b","e c a","c e b"],["a c e","d e a"]],
 [698,["a c d f","c f d b","d c e f b"],["d c f b","c a d f"]],
 [699,["a d c","d c b"],["c a d","d b"]],
 [700,["a:2 b d c e","a:2 b c d e f"],["a:2 b c d e","a b d c e"]],
 [701,["b a c d","f a b e d"],["f a b d","c a b d"]],
 [702,["a c d f","c d f b"],["c a d f","b d c f"]],
 [703,["a b c f","b a d c f","b c a d e f"],["b a c f","b a e c f"]],
 [704,["a:3 c b:1 d e","c a:3 f b:1 d e"],["c a:3 b:1 d e","a:1 c b:1 d e"]],
 [705,["a b d","a f c","b f c"],["f a c","e b d"]],
 [706,["a b c d e","d b:2 e a f c","b a f c e d"],["b a c d e","d b:2 e a c"]],
 [707,["a c d","c d b","c a e d"],["c a d","d c b"]],
 [708,["a:2 b c d e","e c a:2 d b"],["a:2 d c b e","b c d e a:2"]],
 [709,["a d e","c b d e","b d e c"],["c d e","d a e"]],
 [710,["a c d e","c d b e"],["c a d e","c d e b"]],
 [711,["c a e f","d b f e","f d a e"],["f c a e","c e b f"]],
 [712,["a:1 b:2 d e f","f a:1 e b:2 d"],["b:2 a:1 d e f","a:1 d b:2 e f"]],
 [713,["a e f d","b e f d","a:2 c e f d"],["a:2 e f d","c d e f"]],
 [714,["a c b f","b a e f","a c d b f"],["a b c f","b e a f"]],
 [715,["a c d","a d c"],["a:2 c d","c a d"]],
 [716,["a d e f","b a d e f","a b c d e f"],["a b d e f","a b d c e f"]],
 [717,["b c e","f c e","c f d e"],["c b d e","c f e","f c"]],
 [718,["b c d f","c f b d","b c a e f"],["b c a f","b d c f"]],
 [719,["a c b d e","a b c d e f"],["a b c d e","a c b e"]],
 [720,["a:3 b:1 c:2 d e f","e a:3 f d b:1 c:2"],["c:2 a:3 b:1 d e f","a:3 b:2 c:2 d e f"]]
];
test('every explanation has a winning case and an explicit counterexample',()=>{
 assert.deepEqual(cases.map(([id])=>idFor(id)),proof.map(row=>row.id));
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const last=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(last(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(last(path),-1,id+' '+path);
 }
});

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('cutouts, narrow tools and late repairs make different errors recoverable',()=>{
 assert.equal(cell(697,'d e',4,1),'B');
 assert.equal(levelFor(697).target[0][3],'.');
 assert.equal(cell(698,'d c',1,5),'K');
 assert.equal(cell(698,'d c e',1,5),'B');
 assert.equal(cell(700,'a:2 b c d e',5,3),'O');
 assert.equal(cell(700,'a:2 b c d e f',5,3),'K');
 assert.equal(cell(705,'a f',4,1),'K');
 assert.equal(cell(705,'a f c',4,1),'B');
 assert.equal(cell(710,'c d e b',2,4),'O');
 assert.equal(cell(710,'c d b e',2,4),'K');
 assert.equal(cell(717,'c b d e',1,2),'K');
 assert.equal(cell(717,'c f d e',3,2),'B');
 assert.equal(cell(719,'a b c d e',3,5),'K');
 assert.equal(cell(719,'a b c d e f',3,5),'O');
});

// Pin the exact cells counted or described by the four independently reviewed clues.
test('the corrected clues distinguish one missing mark, local counts and two dark cells',()=>{
 const sheet=id=>levelFor(id).target;
 const count=(rows,ink)=>rows.join('').split(ink).length-1;
 assert.equal(cell(703,'b a c f',3,2),'K');
 assert.equal(cell(703,'b a d c f',3,2),'B');
 assert.equal(cell(703,'b a c f',1,3),'B');
 assert.equal(cell(703,'b a d c f',1,3),'B');
 assert.equal(count([sheet(710)[3]],'K'),3);
 assert.equal(count(sheet(710),'K'),5);
 assert.equal(sheet(716)[0][2],'B');
 assert.equal(count(sheet(716).slice(1),'B'),3);
 assert.equal(count(sheet(716),'B'),4);
 for(const [x,y] of [[2,2],[2,3],[1,4]]){
  assert.equal(cell(718,'d',x,y),'O');
  assert.equal(cell(718,'a',x,y),'O');
 }
 for(const y of [2,3]){
  assert.equal(cell(718,'b c d f',4,y),'K');
  assert.equal(cell(718,'b c a f',4,y),'O');
  assert.equal(cell(718,'b c a e f',4,y),'K');
 }
});
