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
const proof=read('./fixtures/thirty-sixth-campaign.json');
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
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,864);
 assert.deepEqual(first.slice(840).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+841));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,864);
 assert.deepEqual(catalog.chapters.slice(105,108).map(c=>[c.definition.id,c.orders.length]),[
  ['seals-and-wax',8],['tile-panels',8],['river-lanterns',8],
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
 [841,["b c a e","a b d f e"],["b a c e","a b d e f"]],
 [842,["b d c a:2","a b c d e","b c d a:1 e","b c d e a f"],["b c d e a","b d c a:1","b d c a:3"]],
 [843,["a b d c e","a f b d c","f a b d c"],["a b d c f","a b f d c"]],
 [844,["a f b","a b c","d e c"],["a e f","a b f"]],
 [845,["a b c d","a e b d","a c f b d"],["a b e d","a c d f b"]],
 [846,["a c d e b f","a b c d e f","e d c a b f"],["a b d c f e","a b e d c f"]],
 [847,["a b c e","a b c f","a b d f"],["a b d e","a d b e"]],
 [848,["b c e a d","c b f a d","b c e f a d"],["b c e d a","b d c f a"]],
 [849,["a e c","b e c","d a e c"],["a b e","e c a"]],
 [850,["d a c b","c a:1 d e","c d a:3 e","a:2 d f c b"],["d a:2 c b","c d a:1 e","c a:1 d b"]],
 [851,["a d c b e","a c d b f","c d a e f"],["a d c b","c d a e","a c d f"]],
 [852,["a b c e","a b f e","a d f e","c a d e"],["a d e f","a c e d"]],
 [853,["a b e","a:2 c d","b a:2 e","f d e"],["b a e","c a:2 d","a b c"]],
 [854,["c d a b f e","c a b:2 d f e","c d f b a:2 e"],["c d a b:2 f e","c d f b a e","c d a b e f"]],
 [855,["a b c d","a c e d","a f b d","a f e d"],["a b f d","a e f d"]],
 [856,["a e b c d","a b c f d","f a b c d"],["a b e c d","a b c d f"]],
 [857,["c b a","c d e","f d e","f e a"],["c a b","f e d"]],
 [858,["a b d c","e b d c","a b f d c"],["a b c d","a b d f"]],
 [859,["e b a d c","b a f d c","f d b a c"],["b a e d c","b a d f c"]],
 [860,["c a e","b d f","a b d","b a e"],["a b","b a","c e a"]],
 [861,["a c e d b f","b c a:2 e d f","c e d a:3 b f","a:1 b c e d f"],["c e d a b f","b c a:1 e d f","a c e d f b"]],
 [862,["a d e","a:2 d e","a b f","c e f"],["a b d","a d b","a:1 f e","a:3 f e"]],
 [863,["a c e b","a d e b","a f d b"],["a c f b","a d f b"]],
 [864,["a e b c d","a b c f d","a e b f d"],["a b e c d","a e b d f"]],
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


test('0851 needs two repair colors, and offers every pair at its minimum',()=>{
 const l=levelFor(851);
 for(const repair of ['b','e','f']){
  const chosen=decode('a c d '+repair);
  let ends=0;
  function enumerate(seq,rest){
   assert.equal(won(l,seq),false,repair);
   if(!rest.length){ends++;return;}
   for(const m of rest)enumerate([...seq,m],rest.filter(item=>item!==m));
  }
  enumerate([],chosen);
  assert.equal(ends,24);
 }
 for(const route of ['a d c b e','a c d b f','c d a e f'])assert.equal(won(l,decode(route)),true,route);
});

test('in 0842 the white lower cell stays impossible after the fourth turn',()=>{
 const level=levelFor(842);
 const bad=decode('a:3');
 const [x,y]=[3,4];
 const n=level.target.length;
 assert.equal(level.target[y-1][x-1],'.');
 for(const p of level.plates.filter(p=>p.id!=='a'))assert.equal(p.mask[y-1][x-1],'.');
 const expectedSpurs=[[2,3],[3,2],[4,3],[3,4]];
 for(const [turn,[sx,sy]] of expectedSpurs.entries()){
  const board=replay(level,[{id:'a',turn}]);
  assert.equal(board.filter(x=>x!=='.').length,2);
  assert.equal(board[(3-1)*n+3-1],'O');
  assert.equal(board[(sy-1)*n+sx-1],'O');
 }
 assert.equal(replay(level,bad)[(y-1)*n+x-1],'O');
});

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('exact crossing residues validate the repair hints before and after correction',()=>{
 const checks=[
  [841,'b a c e','b c a e',2,1,'B','O'],
  [842,'b c d e a','b c d e a f',2,3,'O','B'],
  [844,'a e f','a f b',2,2,'K','B'],
  [847,'a b d e','a b d f',4,3,'K','O'],
  [849,'a','a e',2,2,'B','O'],
  [849,'a','a e',3,3,'.','O'],
  [849,'b','b e',2,2,'.','O'],
  [849,'b','b e',3,3,'B','O'],
  [850,'d a:2 c b','a:2 d f c b',3,5,'B','K'],
  [851,'a d c b','a d c b e',4,4,'B','K'],
  [853,'b a e','a b e',1,2,'B','K'],
  [854,'c d a b:2 f e','c a b:2 d f e',4,2,'K','O'],
  [857,'c a b','c b a',3,2,'O','B'],
  [858,'a b c d','a b d c',2,2,'O','K'],
  [860,'a b','a b d',3,2,'B','O'],
  [861,'c e d a b f','c e d a:3 b f',4,2,'K','B'],
  [862,'a b d','a d e',2,2,'O','B'],
  [863,'a c f b','a f d b',4,2,'K','O'],
  [864,'a b e c d','a e b c d',3,2,'B','K'],
 ];
 for(const [id,bad,good,x,y,before,after] of checks){
  assert.equal(cell(id,bad,x,y),before,id+' '+bad);
  assert.equal(cell(id,good,x,y),after,id+' '+good);
 }
});
