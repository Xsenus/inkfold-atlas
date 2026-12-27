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
const proof=read('./fixtures/thirty-fourth-campaign.json');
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
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,816);
 assert.deepEqual(first.slice(792).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+793));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,816);
 assert.deepEqual(catalog.chapters.slice(99,102).map(c=>[c.definition.id,c.orders.length]),[
  ['wax-cylinders',8],['honeycomb-prints',8],['wood-inlay',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[6,10,6,2]);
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
 [793,["c a b","e a b","d c b","a:2 c b"],["c a:2 b","a:2 e b"]],
 [794,["a c b e","a d c f","b a d c f"],["a c b f","a c d f"]],
 [795,["c a f d","e c b d","b c f d"],["a c e d","c f a d"]],
 [796,["a b d e c","a d b f c"],["a b d f c","a d b c f"]],
 [797,["b a c","a e c","e f d","b c:2 f d","a c b d"],["b c:2 d","c:2 f d","a c b"]],
 [798,["a b c d","a c f e","f a c b d"],["a c f b","a c e f"]],
 [799,["e a b d c","f a:2 d c b","e d b a:2 c"],["b a d f c","f d c a:2 b"]],
 [800,["a b c d e f","c b:2 a d e f","d a:2 c e b:2 f"],["a:2 c b d e f","d a:2 c e f b:2"]],
 [801,["b a d","a e d","b c f","c:2 b f"],["b c:2 f","b f c"]],
 [802,["b c e d","c d e f","f e c d"],["a c e d","b c d e"]],
 [803,["a c d f","f d a c","b e c f"],["e b c f","b c e f"]],
 [804,["a b d c e","a b c f e","a f b c e"],["a b c d e","a b d e c"]],
 [805,["a b c","c a:2 b","d e c"],["c a b","a:2 c d"]],
 [806,["b d c e","a d f e","a d c e","c b d f e"],["d a f e","a c d e","c b d e"]],
 [807,["b d c e","d a f e","a d c e"],["d b c e","d a e"]],
 [808,["a b d c e","b a:2 f e c","d b e a:2 c"],["b a c f e","c a:2 b d e"]],
 [809,["c a b","a:2 c b","a:2 d b","a e c"],["c a:2 b","a:2 b d"]],
 [810,["c d b f","f d c b","c a e f"],["a c e f","c a d f"]],
 [811,["a b c d","d c a f","b a c f d"],["b a c d","a b d c"]],
 [812,["a b c e d","b a c e d","a:2 c f b d"],["b c a:2 e d","b a e d c"]],
 [813,["a c f","e b d","f a d"],["c a f","b e d"]],
 [814,["a b c d","c a b f d","b c d e"],["c a b d","c a b d f"]],
 [815,["a b d e c","e d a c b","b d f e c"],["a b d c e","e b d f c"]],
 [816,["a b c d e f","c e a b:1 d f"],["a b:3 c d e f","a c b d e f"]],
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
test('visible repair and angle constraints leave the documented residue',()=>{
 const checks=[
  [806,"c b d e","c b d f e",4,4,"O","B"],
  [797,"a c b","a c b d",2,2,"O","B"],
  [793,"c a:2 b","a:2 c b",4,3,"B","O"],
  [794,"a c b f","a c b e",4,4,"O","B"],
  [796,"a b d f c","a d b f c",3,4,"K","O"],
  [797,"b c:2 d","b c:2 f d",1,3,".","K"],
  [800,"a:2 c b d e f","d a:2 c e b:2 f",1,3,"O","K"],
  [801,"b c:2 f","c:2 b f",2,3,"K","O"],
  [802,"a c e d","b c e d",5,5,"B","."],
  [804,"a b c d e","a b c f e",4,5,"O","B"],
  [807,"d a e","d a f e",5,1,"O","B"],
  [809,"c a:2 b","a:2 c b",2,4,"B","K"],
  [810,"c a d f","c a e f",2,4,"B","K"],
  [812,"b c a:2 e d","b a c e d",3,4,"B","K"],
  [814,"c a b d","c a b f d",2,2,"K","O"],
  [814,"c a b d","c a b f d",3,3,"B","O"],
  [815,"a b d c e","a b d e c",3,4,"O","K"],
  [815,"a b d c e","a b d e c",3,5,"O","K"],
  [816,"a b:3 c d e f","c e a b:1 d f",2,3,"B","O"],
 ];
 for(const [id,bad,good,x,y,before,after] of checks){
  assert.equal(cell(id,bad,x,y),before,id+' '+bad);
  assert.equal(cell(id,good,x,y),after,id+' '+good);
 }
});
