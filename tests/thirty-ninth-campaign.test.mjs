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
const proof=read('./fixtures/thirty-ninth-campaign.json');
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
 [888,'258fe80a60c2c7e7f9a1c39ebccb3fece39760ebf161d8b880f65bf9145f5225','ebae78f75da9972c7ee48120776639e9ab22c39ecf27b1ef3a9064debe79df52'],
 [912,'37cf951388e256360cfbcb7455747e33e74b17113a5497d864f3d754cc46c470','252f005f2c0e9e4494eb1aa8e8e148fa676f21ad59aad487cc0c64cfcb3ada09'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,936);
 assert.deepEqual(first.slice(912).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+913));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,936);
 for(const l of first.slice(912))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(114,117).map(c=>[c.definition.id,c.orders.length]),[
  ['quiet-windowpanes',8],['bridge-shadows',8],['atlas-stamps',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[6,10,5,3]);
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
 [913,["a b e","a:2 b:2 e","a b:2 e d","a:2 b e c","a:2 e c","a e d"],["a b:2 e","a:2 b e","a e b","a:2 e d"]],
 [914,["a b c d","a c d e","a d f e","a b:1 c d e","a b:1 d f e","a c b f d"],["a b:1 c d","a c d b f","a d b c","a d e"]],
 [915,["a b c","a d c","e b c","b e c","d e c","e c d","a c d"],["c a d","e c b","d a c","c e d"]],
 [916,["a b c d","b a d f","d e a f","e a c d","a e f d","d b a f"],["a d b f","e c a d","d e f a","a b d c"]],
 [917,["a b c d e","a c:2 d f e","a c d f e","a f c:2 e d"],["a c d b e","a b d c e","a c:2 e f d","a f d c:2 e"]],
 [918,["a c b d","a b c e d","a b c:2 d","d c b a e","c:2 b d a e"],["a b c d","d c:2 b a e","a b d c:2","a c d b"]],
 [919,["a b c d e f","a b e c:2 d f","c a b e d f","a e b c:2 d f"],["a b e c d f","a b d c:2 e f","a b c d f e","b a c d e f"]],
 [920,["a b e","b a:2 e","a c d","c a d","d a:2 e","a b c d","a c b e"],["a b c","a c b","b a e","e a:2 d"]],
 [921,["a b c d","a e c d","a c e f d","a d c e f"],["a c b d f","a c e d","a d b c","a b d f"]],
 [922,["a b c d e","a b d f e","a d c b e","a f d b e","f a d b e"],["a b d c e","a b d e f","a b c e d","b a f d e"]],
 [923,["a c b d","a b c:1 d","a d b c:1","a b c d e","d a b c e"],["a b c d","a b d c:3 e","b a c:1 d","b a c d e"]],
 [924,["a b c d","a c e d","a c b f d","b a c d","a c e f d"],["a c b d","a c b d f","a c d e","a b c"]],
 [925,["a b c d e f","a e b c:2 d:2 f","a c:2 b d e f","c:2 e a b d:2 f"],["a b c:2 d e f","a e b c d:2 f","a e b c:2 d f","a b c d f e"]],
 [926,["a b c d e","a b d f e","b d a f e","a c b d f e"],["a b d c e","a c b d e","a b d e f","b d a c e"]],
 [927,["c a:2 b","a:2 b e","b e d","c d b","c:2 d b e"],["a:2 c b","c a b","d c b","c:2 d b"]],
 [928,["a b c d","a c d e","a d c f e","a b d c f","a e d c f"],["a c b d","a d c e","a d f c e","b a c d"]],
 [929,["a b c d e","a b e c:2 d","e b c a d f","e b a c:2 d f","a c b d e"],["a b e c d","e b a c d f","e b c a d","a e b c:2 d"]],
 [930,["a b c d","a b d e","d a f e","a f c d","a d f e"],["a b d c","a d b e","a e f d","f a e d"]],
 [931,["a b c","b:2 a d c","b:2 a c d","b a d c","b a c d"],["b a c","a b:2 c d","b:2 d a c","a c b"]],
 [932,["a b d c","d b:2 a c e","a b:2 c d e","a b c d"],["a d b c","a d b:2 c e","d b:2 c a e","d b:2 a c"]],
 [933,["a b c d e","a b d f e","d b a f e","b a d f e"],["a b d c e","a b d e f","d b a c e","a d b f e"]],
 [934,["a b c d","a b:1 c d e","a c b f d","a c b:1 f d e","a b c e d"],["a c b d","a b:1 c d","a c b:1 d e","a b c f e"]],
 [935,["a b c d e f","a b f c d e","a b d c:1 e f","a b d:2 c:1 f e","a b c d:2 f e"],["a b d c e f","a b f c d:2 e","a b c:1 e d f","a b d c:1 f"]],
 [936,["a b c","a c d","a c b e","c a d e","a d c"],["a c b","c a d","a b e","c d a"]],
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

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
const perm=(s)=>s.length ? s.flatMap((x,i)=>perm(s.filter((_,j)=>j!==i)).map(y=>[x,...y])) : [[]];
test('0913 either missing corner is recoverable, but by different reserves which do not cover the middle',()=>{
 const l=levelFor(913);
 for(const [good,bad,x,y] of [['a b:2 e d','a b:2 e c',4,4],['a:2 b e c','a:2 b e d',1,1]]){
  assert.ok(won(l,decode(good)),good);
  assert.ok(!won(l,decode(bad)),bad);
  assert.equal(cell(913,bad,x,y),'.');
  assert.equal(cell(913,good,x,y),'B');
  for(const [x,y] of [[2,2],[3,3]])assert.equal(cell(913,good,x,y),'O');
 }
});
test('0923 the late 90-degree sign is safe, but 270 degrees stains white in all 120 complete orders',()=>{
 const l=levelFor(923);
 assert.ok(won(l,decode('a b c:1 d')));
 const full=perm(decode('a b c:3 d e'));
 assert.equal(full.length,120);
 for(const xs of full)assert.ok(xs.every((_,i)=>!won(l,xs.slice(0,i+1))));
 for(const [x,y] of [[1,2],[2,4]]){
  assert.equal(l.target[y-1][x-1],'.');
  assert.equal(cell(923,'a b d c:3 e',x,y),'O');
 }
 assert.equal(l.target[4][3],'K');
 assert.equal(cell(923,'a b d c:3 e',4,5),'O');
});
test('0925 earlier beam changes which angle can return the lower blue point',()=>{
 const l=levelFor(925);
 assert.equal(cell(925,'a b c:2 d e f',4,5),'O');
 assert.equal(cell(925,'a b c:2 d:2 e f',4,5),'B');
 assert.ok(won(l,decode('a b c:2 d:2 e f')));
 assert.ok(won(l,decode('a c:2 b d e f')));
});
test('0935 the ring and feather independent angles impose two different precedence checks',()=>{
 const l=levelFor(935);
 assert.ok(won(l,decode('a b d c:1 e f')));
 assert.equal(cell(935,'a b d c e f',2,4),'O');
 assert.ok(won(l,decode('a b f c d e')));
 assert.equal(cell(935,'a b f c d:2 e',1,3),'B');
 assert.ok(won(l,decode('a b c d:2 f e')));
});

test('named near misses disagree on a specifically checked cell',()=>{
 const marks=[
  [913,"a b:2 e",4,3,".","B"],
  [914,"a b:1 c d",5,3,".","B"],
  [915,"c a d",3,2,"K","O"],
  [916,"a d b f",2,2,"K","O"],
  [917,"a c d b e",2,2,"K","B"],
  [918,"a b c d",2,1,"K","B"],
  [919,"a b e c d f",4,3,"O","K"],
  [920,"a b c",1,1,"B","K"],
  [921,"a c b d f",4,4,"B","O"],
  [922,"a b d c e",2,2,"O","K"],
  [923,"a b c d",4,1,"O","B"],
  [924,"a c b d",2,2,"O","K"],
  [925,"a b c:2 d e f",4,5,"O","B"],
  [926,"a b d c e",4,4,"K","O"],
  [927,"a:2 c b",2,2,"O","K"],
  [928,"a c b d",4,2,"O","K"],
  [929,"a b e c d",2,2,"O","K"],
  [930,"a b d c",2,2,"B","O"],
  [931,"b a c",2,2,"O","B"],
  [932,"a d b c",3,2,"B","K"],
  [933,"a b d c e",2,2,"K","B"],
  [934,"a c b d",2,2,"O","B"],
  [935,"a b d c e f",2,4,"O","B"],
  [936,"a c b",3,3,"K","B"],

 ];
 for(const [id,path,x,y,actual,wanted] of marks){
  assert.equal(cell(id,path,x,y),actual,id+' '+path);
  assert.equal(levelFor(id).target[y-1][x-1],wanted,id+' target');
 }
});

test('0931 and 0933 distinguish the short route from a recovered early turn or tag',()=>{
 assert.ok(won(levelFor(931),decode('a b c')));
 assert.ok(!won(levelFor(931),decode('b a c')));
 assert.equal(cell(931,'b a c',2,2),'O');
 assert.equal(cell(931,'b a d c',2,2),'B');
 assert.ok(won(levelFor(931),decode('b a d c')));
 assert.ok(won(levelFor(933),decode('a b c d e')));
 assert.ok(!won(levelFor(933),decode('d b c a e')));
 assert.equal(cell(933,'d b c a e',2,3),'B');
 assert.equal(cell(933,'d b c a f e',2,3),'K');
 assert.equal(cell(933,'d b c e',2,2),'K');
 assert.equal(cell(933,'d b c a f e',2,2),'B');
 assert.ok(won(levelFor(933),decode('d b c a f e')));
});
