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
const proof=read('./fixtures/thirty-eighth-campaign.json');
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
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,912);
 assert.deepEqual(first.slice(888).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+889));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,912);
 for(const l of first.slice(888))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(111,114).map(c=>[c.definition.id,c.orders.length]),[
  ['canal-gates',8],['market-labels',8],['wet-garden',8],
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
 [889,["a b d","a:2 b:2 d","a c d","b:2 a c d"],["a b:2 d","a:2 b c d","a c","a d c"]],
 [890,["b a c d","a b c d e","a b e c d","b a e c d"],["a b c d","b e c d","b a d c","b c a d"]],
 [891,["b c a d","b c d a","b c d e","a:1 b c d e","b c e d"],["b c a:1 d e","b a:1 c d e","b c d","b d c e"]],
 [892,["a b d e","b a e d","a d e c","e c d a"],["a d e b","a d b e","a e b d","a d e"]],
 [893,["a c b d e","a c d f e","b a c d f e","c a f d e"],["a c d b e","a c d e f","b a c d e","c a b e d"]],
 [894,["d a c f b e","c f a:2 d b e","a c f d e b","c a:2 d f e b"],["c f d a b e","d c f a:2 b e","a c f b d e","c a:2 d b e f"]],
 [895,["c b a","a c d","c d a","b e a","e a d","d e a"],["b c a","a c b","d a e","a d c"]],
 [896,["c b a e f","a c d e f","b a c d e f","c d a f e"],["b a c e f","c a b e f","a c e d f","a c d f"]],
 [897,["a b c","b c:1 a:2","b:1 c a","b:1 c:1 a:3"],["a:3 b c","b c:1 a","b:1 c a:2","b:1 c:1 a"]],
 [898,["a b c d","a e d f","f d a e","a b d f","a c d e"],["b a c d","a b d c","a d b f","f a b d"]],
 [899,["a c b d e","a b d f e","d b a f e","b a f d e"],["a b c d e","a d b f e","a c b e d","b a f e d"]],
 [900,["a f c b d e","a b c:1 d e f","a b d c:1 f e","c a b d f e"],["a b c d e f","a b d f c:1 e","a b d e f c:1","a c b d e"]],
 [901,["a b c d","b e c d","e b c d","b a f c d"],["a b d c","b a c d","b a c f d","a b c"]],
 [902,["b a f c d","f b:2 a d c","b a f e c","b:2 a e f c"],["b a f c e","a b f c d","a b:2 d f c","b a f d"]],
 [903,["a b d e","b c d e","a:2 c b d e","b a:2 c f d e","c b e d"],["b a f c d e","b a:2 c d e","a b e","b a:2 c d e f"]],
 [904,["b a c","a b:1 c","a c b:1 d","c b a d"],["a b c","a c b:1","a b:2 c d","b c d"]],
 [905,["b a c","b:2 c a","a b c d","a b:2 e c","a b:2 c e"],["a b c e","a b:2 d c","a c b d","a b"]],
 [906,["a b c d","a b e d","a b f e d","a c b f e d","b a f e d"],["a b f e","a b e f","a c b d","a b f c"]],
 [907,["a d b c","d b a:3 c","d b a:1 c e","d b c a:3 f","d b c a:1 f e"],["d b c a f","d b a:1 c","d b c a:1 f","d b c a f e"]],
 [908,["a b c e","a b c d f e","a d b c e","a b d f c e"],["a b c d e","a b c d e f","a b e c","a b c d f"]],
 [909,["a e f c b","a:2 e f d b","b a:2 e f c","d b a:2 e f c","f e a:2 c b"],["b a e f c","b a:2 e f d","a:2 e f b d","b a:2 e c f","b a:2 e c"]],
 [910,["e a b c d f","c a b:2 e d f","e a:2 b:2 c d f","c a:2 b e d f","a b c d e f"],["e c a b d f","e c a b:2 d f","e c a:2 b d f","e c a:2 b:2 d f","a b c f d e","a b c d e"]],
 [911,["a b c d","a e c d","a c b f d","a c d e f"],["a c d b f","a c d e","a c b d","a d b c"]],
 [912,["a b c","d a c","b a c","a e d f","a d c f"],["a e d","a c b","a d c","a e b f"]],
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
test('0889 can repair the missing lower rim but not the missing upper one',()=>{
 const l=levelFor(889);
 assert.equal(won(l,decode('b:2 a c d')),true);
 assert.equal(cell(889,'a b:2 d',5,5),'.');
 assert.equal(cell(889,'b:2 a c d',5,5),'K');
 assert.equal(perm(decode('a:2 b c d')).filter(p=>won(l,p)).length,0);
});
test('0897 safe geometry leaves missing cells rather than stains in its wrong default poses',()=>{
 const l=levelFor(897);
 assert.deepEqual(minimum(l),[3,48]);
 assert.equal(cell(897,'a:3 b c',3,2),'.');
 assert.equal(cell(897,'a:2 b c',3,2),'K');
 const paper=l.target.join('');
 const turnsFor=id=>l.plates.find(p=>p.id===id).turns;
 for(const turns of turnsFor('a'))for(const wing of turnsFor('b'))for(const bottom of turnsFor('c')){
  const r=replay(l,decode(`a:${turns} b:${wing} c:${bottom}`));
  assert.ok(r.every((ink,i)=>paper[i]!=='.'||ink==='.'),'white cells stay white');
 }
});
test('0910 swaps the repair for either early blue plate; neither angle repairs both',()=>{
 const l=levelFor(910);
 for(const angle of [0,2]){
  const other=angle===0?2:0;
  assert.ok(won(l,decode(`e a:${angle} b:${angle} c d f`)));
  assert.ok(won(l,decode(`c a:${angle} b:${other} e d f`)));
  for(const turn of [0,2]){
   const early=perm(decode(`e c a:${angle} b:${turn} d f`)).filter(p=>
    p.findIndex(m=>m.id==='c')<p.findIndex(m=>m.id==='a')&&p.findIndex(m=>m.id==='e')<p.findIndex(m=>m.id==='a'));
   assert.equal(early.length,240);
   assert.ok(early.every(p=>!won(l,p)),`angles ${angle}/${turn}`);
  }
 }
});

test('named near misses disagree on an independently checked cell',()=>{
 const marks=[
  [889,"a b:2 d",4,5,".","K"],
  [890,"a b c d",2,2,"K","O"],
  [891,"b c a:1 d e",3,1,"B","O"],
  [892,"a d e b",4,1,"B","O"],
  [893,"a c d b e",2,2,"B","K"],
  [894,"c f d a b e",4,2,"O","K"],
  [895,"b c a",1,1,"B","K"],
  [896,"b a c e f",4,1,"K","O"],
  [897,"a:3 b c",3,2,".","K"],
  [898,"b a c d",4,1,"K","O"],
  [899,"a b c d e",3,4,"O","K"],
  [900,"a b c d e f",2,4,"O","B"],
  [901,"a b d c",2,1,"B","K"],
  [902,"b a f c e",4,2,"O","B"],
  [903,"b a f c d e",1,1,"O","K"],
  [904,"a b c",3,3,"O","K"],
  [905,"a b c e",2,2,"K","O"],
  [906,"a b f e",2,3,"O","K"],
  [907,"d b c a f",2,2,"O","K"],
  [908,"a b c d e",4,2,"B","K"],
  [909,"b a e f c",2,2,"O","B"],
  [910,"e c a b d f",2,4,"O","B"],
  [911,"a c d b f",4,1,"K","O"],
  [912,"a e d",3,3,"K","B"],

 ];
 for(const [id,path,x,y,actual,wanted] of marks){
  assert.equal(cell(id,path,x,y),actual,id+' '+path);
  assert.equal(levelFor(id).target[y-1][x-1],wanted,id+' target');
 }
});

test('0899 the narrow strip spares the lever foot and blue button cell but still requires the latch',()=>{
 for(const x of [3,4]){
  assert.equal(cell(899,'b',x,2),'K');
  assert.equal(cell(899,'b f',x,2),'O');
  assert.equal(cell(899,'b f e',x,2),'K');
 }
 assert.equal(cell(899,'b f',3,4),'K');
 assert.equal(cell(899,'b c',3,4),'O');
 assert.equal(cell(899,'a b d f',2,2),'B');
 assert.equal(cell(899,'a b d c',2,2),'O');
 assert.ok(won(levelFor(899),decode('d b a f e')));
 assert.ok(!won(levelFor(899),decode('a d b f e')));
});
