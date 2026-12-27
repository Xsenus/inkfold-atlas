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
const proof=read('./fixtures/thirty-second-campaign.json');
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
 [744,'9002fcfe6f9243bb9577f5ba812d1174b27e5b0abbc0fb78186d8aa36ac00622','159071ed6bf80bf8c5bd1397884d2294a22e2fdb31af38aff59b11a8ead60fc0'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,768);
 assert.deepEqual(first.slice(744).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+745));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,768);
 assert.deepEqual(catalog.chapters.slice(93,96).map(c=>[c.definition.id,c.orders.length]),[
  ['regatta-flags',8],['carving-blocks',8],['cave-maps',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[8,7,6,3]);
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
 [745,["c e d","a b d c"],["c d e","f c e d"]],
 [746,["a b c d e","f d c b e","f d b a:2 e c"],["b a c d e","a:2 b c d e"]],
 [747,["a b d c","b d c e","a b c d f"],["a b c d","a d c f b"]],
 [748,["a:1 b:2 c d e f","e d a:1 b:2 c f"],["a:3 b:2 c d e f","a:1 b:2 f c d e"]],
 [749,["a b c e","b a c e","a b c f e"],["c a b e","a b e c"]],
 [750,["a:2 b c d e","a:2 c d b e","f a:2 c d b e"],["a b c d e","a:2 c e d b"]],
 [751,["b a d","d c a","a b d e"],["a b d","c d"]],
 [752,["b:1 c d e f","b:1 c a:2 f d e"],["b c d e f","b:1 c d f a:2 e"]],
 [753,["a d e","c b d e"],["d a e","b d e"]],
 [754,["a c d e","c e d b"],["c a d e","d c b e"]],
 [755,["a c d","c d b","c d a e f"],["c d a","c d a f"]],
 [756,["c a:2 b:2 d f","a:2 c b:2 d e f"],["a:2 c b:2 d f","a:2 c b d e f"]],
 [757,["b d e","b c d e"],["a d e","d b c e"]],
 [758,["a c d e","d b f e","a d e f"],["d a c e","a d c e"]],
 [759,["a b c d e","f d b c e"],["b c a d e","f b e c d"]],
 [760,["a:2 b:1 c d e f","d c e b:1 a:2 f"],["a b:1 c d e f","a:2 b:1 c d f e"]],
 [761,["a c d","a e c","d c b","f e c"],["c a d","c e b"]],
 [762,["a c d e","e c d b"],["a d c e","e a c d"]],
 [763,["a d e","a e d","c d b e"],["d a e","d c b e"]],
 [764,["a:2 c b:1 d f","a:2 b:1 c d e f","a:2 b:3 c d e f"],["a:2 b:1 c d f","a:2 b:3 c d f"]],
 [765,["a c d e","e c d a","c e d b"],["a d c e","b e c d"]],
 [766,["c b d","c a d f","c d e f"],["b c d","c a d"]],
 [767,["a:2 c d e","c e a:2 d f b","e d a:2 c b"],["c e a:2 d b","c e a:2 d f"]],
 [768,["b a:1 c d e f","a:1 b:2 c d e f","e d b:2 a:1 f c"],["a:1 b c d e f","f b:2 a:1 c d e"]]
];

test('verified clues have winning alternatives and explicit failed paths',()=>{
 assert.deepEqual(cases.map(([id])=>idFor(id)),proof.map(row=>row.id));
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const firstWin=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(firstWin(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(firstWin(path),-1,id+' '+path);
 }
});

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('the actual damaged cells distinguish alternate deadlines and alternate angles',()=>{
 assert.equal(cell(747,'a b c d',3,2),'K');
 assert.equal(cell(747,'a b c d f',3,2),'B');
 assert.equal(cell(749,'a b e c',2,3),'K');
 assert.equal(cell(749,'a b c e',2,3),'O');
 assert.equal(cell(752,'b:1 c d f a:2 e',4,3),'B');
 assert.equal(cell(752,'b:1 c a:2 f d e',4,3),'O');
 assert.equal(cell(756,'a:2 c b:2 d f',2,3),'O');
 assert.equal(cell(756,'a:2 c b:2 d e f',2,3),'B');
 assert.equal(cell(759,'b c a d e',2,3),'O');
 assert.equal(cell(759,'f d b c e',2,3),'K');
 assert.equal(cell(764,'a:2 b:1 c d f',5,4),'O');
 assert.equal(cell(764,'a:2 b:1 c d e f',5,4),'K');
 assert.equal(cell(764,'a:2 b:3 c e f',4,4),'K');
 assert.equal(cell(764,'a:2 b:3 c d e f',4,4),'B');
 assert.equal(cell(766,'c a d',2,2),'K');
 assert.equal(cell(766,'c a d f',2,2),'B');
 assert.equal(cell(767,'c e a:2 d f',2,2),'B');
 assert.equal(cell(767,'c e a:2 d b',4,3),'B');
 assert.equal(cell(767,'c e a:2 d f b',2,2),'O');
 assert.equal(cell(767,'c e a:2 d f b',4,3),'K');
 assert.equal(cell(768,'a:1 b c d e f',3,2),'O');
 assert.equal(cell(768,'b a:1 c d e f',3,2),'B');
});

test('flag marks and the late half-turn have different repair obligations',()=>{
 const flag=levelFor(745);
 assert.ok(won(flag,decode('c e d')));
 assert.ok(won(flag,decode('a b d c')));
 for(const [x,y] of [[2,2],[3,3]]){
  assert.equal(cell(745,'c d e',x,y),'B');
  assert.equal(cell(745,'c e d',x,y),'O');
 }
 for(const route of ['a d b c','b d a c']){
  assert.ok(!won(flag,decode(route)));
  assert.equal(cell(745,route,2,2),'B');
  assert.equal(cell(745,route,3,3),'O');
 }
 const cave=levelFor(768);
 assert.ok(won(cave,decode('a:1 b:2 c d e f')));
 assert.ok(won(cave,decode('e d b:2 a:1 f c')));
 assert.ok(!won(cave,decode('a:1 e b:2 c d f')));
 assert.equal(cell(768,'a:1 e b:2 c d f',1,3),'O');
 assert.equal(cell(768,'a:1 b:2 c d e f',1,3),'B');
 assert.equal(cell(768,'e d b:2 a:1 f c',1,3),'B');
});
