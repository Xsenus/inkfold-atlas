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
const proof=read('./fixtures/thirty-seventh-campaign.json');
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
 [768,'19eebff9612a05dc9ed183b7952700c761484e02adc2166f40251709eb8e1ef2','45da86b68dfe99fe22703b79b6ab11ea8cede7c44613ab1f3aec57b83f3dc989'],
 [792,'d60cb7c7fa02ae962f61662e61dcdf03ecb51258d69009c95e72ba77fd4c211d','e17e805856aaa950a89a924a3795f3c0916eaaf72c32d1b9630f6f860ca40e35'],
 [816,'d9bbfedcf50bebb620d2cd1f0f54b96f2026b86607109effd55551c0f032fa17','0372b581ecd5f9eeced64b46a008d4f5e11fc40a3eaff8644b301bee0959a49d'],
 [840,'411d6dba161b9ff44a01e2d06d50f4ac0a0d6ca4cabd2237f5a8c1af59ec0f6f','3f8bcd91c603b18fd8d712388ae9282b4564370d92d0b775ce2e93ec2031fb82'],
 [864,'b8a2bf0baf7b3a83f1917210482c8eb2bb64f12f3a5123adec598d1942b7daff','fbfdae77843ea5ecddfa29eadd605c6fc10115c2599cc4d6fd73c7aa60d8455e'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,888);
 assert.deepEqual(first.slice(864).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+865));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,888);
 for(const l of first.slice(864))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(108,111).map(c=>[c.definition.id,c.orders.length]),[
  ['clock-dials',8],['tickets-and-stamps',8],['north-windows',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[6,9,6,3]);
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
 [865,["b a d","a:2 f d","f a d"],["b a c","a:2 d f","a:2 b d"]],
 [866,["c a e d","a:1 b c f","e a:1 c f"],["a c e d","c a:1 b f","a:1 b f c"]],
 [867,["b a c d e","b c a d f","a:2 b c d e"],["a:2 b c d f","b a:2 c d e","b c d a f"]],
 [868,["c a b","a:2 c:1 b","a c:1 b"],["a:2 c b","a c b","c:1 a:2 b"]],
 [869,["b a d c e f","a b:1 d c e f","a:2 b:1 d c e f","c b a d e f"],["a:2 b d c e f","b a:2 d c e f","b a d c f e"]],
 [870,["a b c d","a b e f","e a b d"],["a b e","e a b","a e f b"]],
 [871,["a d b c","d f a:2 c","a:1 e b c","a:1 f e c"],["a:2 d c b","f a d c","a:1 d b c"]],
 [872,["d c a b e","d f c a e","c d b a e"],["d f c e","a b c d e","d c a b"]],
 [873,["b c a","e c a","c d b"],["d e c","b a c","c d e"]],
 [874,["a c e d","c b f d","a c f d","c b e d"],["c f b d","a e c d","c a e d"]],
 [875,["b a d c f","d e c b a:2","b a:2 d c f"],["d e c b a","b a d c e","b a f d c"]],
 [876,["d f b c a e","a b f c d e","f b c d a e"],["d f a b c e","d b c a e f","f b d a e c"]],
 [877,["b e c","a d f","a f c"],["a b c","e b d","d a b"]],
 [878,["a f d e","f c b e","f b d e"],["f a d e","f b c e","a f c e"]],
 [879,["a b c d","a c:1 b f d","a b f c:1 d e"],["a b f c:1 d","a b d c","a c:1 f b d"]],
 [880,["d b c f a","c f d e a","d e c f a"],["d b c e a","d b f c a","c f e a d"]],
 [881,["a b c","d b a","e f:1 a","f:1 c b"],["a b e","b d f:1","a b f"]],
 [882,["a b c d","a e c d","a f e d"],["a b f d","a e f d","a d e c"]],
 [883,["b c f a d","c f a b e","c b f a e"],["c f a b d","a c f b d","c f a e b"]],
 [884,["a b c","a:2 b:2 c","a e b","a:2 d b:2","a b d f"],["a:2 b c","a b d","a:2 e b:2"]],
 [885,["d f b c a e","d b f c e a","f d b c a e"],["d b e c a f","f b c d a e","d f b a e c"]],
 [886,["a b c f","e a b d","b a d f"],["e a b c","a b d e","a c b f"]],
 [887,["e c a f","a:1 e b d","a b e d","a:1 f e d"],["e c a b","e c a:1 f","a:1 e d b"]],
 [888,["a b d c e","c b a d f","b c a d f"],["a b d c f","c a b d f","a b c d e"]],
];

test('verified clues have different winning routes and explicit failed paths',()=>{
 assert.deepEqual(cases.map(([id])=>idFor(id)),proof.map(row=>row.id));
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const firstWin=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(firstWin(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(firstWin(path),-1,id+' '+path);
 }
});



function assertNoOrder(level,selected){
 let ended=0;
 function visit(path,pending){
  assert.equal(won(level,path),false,level.id+' '+JSON.stringify(path));
  if(!pending.length){ended++;return;}
  for(const m of pending)visit([...path,m],pending.filter(x=>x!==m));
 }
 visit([],decode(selected));
 assert.equal(ended,720);
}
test('0869 cannot fix the mixed half-turn and unturned pair at any later layer',()=>{
 assertNoOrder(levelFor(869),'a:2 b c d e f');
});
test('0884 cannot cover both rims with unlike angle choices, even with both spare colors',()=>{
 for(const route of ['a b:2 c d e f','a:2 b c d e f'])assertNoOrder(levelFor(884),route);
});
test('0881 keeps white clear with the turned spare and rejects its default mark',()=>{
 const l=levelFor(881);
 const b=replay(l,decode('b c f'));
 const clean=replay(l,decode('b c f:1'));
 for(const [x,y] of [[5,2],[1,5]]){
  assert.equal(l.target[y-1][x-1],'.');
  const index=(y-1)*l.target.length+x-1;
  assert.equal(b[index],'B');
  assert.equal(clean[index],'.');
 }
 assert.equal(won(l,decode('f:1 c b')),true);
 assert.equal(won(l,decode('a e f:1')),true);
 assert.deepEqual(minimum(l),[3,42]);
});
const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('targeted near misses leave exactly the documented residue on the checked cells',()=>{
 const checks=[
  [865,'b a c','b a d',4,3,'K','B'],
  [866,'a c e d','c a e d',5,3,'B','K'],
  [867,'a:2 b c d f','a:2 b c d e',3,4,'O','K'],
  [868,'a:2 c b','a:2 c:1 b',2,2,'K','O'],
  [869,'a:2 b d c e f','a:2 b:1 d c e f',2,2,'K','O'],
  [870,'a b e','a b e f',2,2,'O','K'],
  [871,'a:2 d c b','d f a:2 c',3,5,'B','O'],
  [872,'d f c e','d f c a e',1,1,'B','K'],
  [875,'d e c b a','d e c b a:2',3,2,'O','B'],
  [879,'a b f c:1 d','a b f c:1 d e',4,2,'B','K'],
  [880,'d b c e a','d b c f a',2,3,'K','O'],
  [882,'a b f d','a f e d',3,2,'K','B'],
  [883,'c f a b d','c f a b e',4,3,'K','O'],
  [884,'a:2 b c','a:2 b:2 c',1,1,'.','B'],
  [887,'e c a b','e c a f',3,2,'B','K'],
  [888,'a b d c f','a b d c e',2,2,'B','K'],
 ];
 for(const [id,bad,good,x,y,before,after] of checks){
  assert.equal(cell(id,bad,x,y),before,id+' '+bad);
  assert.equal(cell(id,good,x,y),after,id+' '+good);
 }
});
test('0876 matches the visible ink labels and only the right stamp restores the lower center',()=>{
 const l=levelFor(876);
 assert.equal(l.plates.find(p=>p.id==='b').title,'Синее левое клеймо');
 assert.equal(l.plates.find(p=>p.id==='c').title,'Кирпичная верхняя метка');
 assert.equal(won(l,decode('b f c a d e')),true);
 assert.equal(won(l,decode('b f c a d')),false);
 assert.equal(won(l,decode('b f a d e c')),false);
 assert.equal(cell(876,'b f a d e c',4,2),'O');
 assert.equal(cell(876,'b f c a d e',4,2),'K');
 assert.equal(cell(876,'b f c a d',3,3),'B');
 assert.equal(cell(876,'b f c a d e',3,3),'O');
});
