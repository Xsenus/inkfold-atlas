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
const proof=read('./fixtures/thirty-fifth-campaign.json');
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
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,840);
 assert.deepEqual(first.slice(816).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+817));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,840);
 assert.deepEqual(catalog.chapters.slice(102,105).map(c=>[c.definition.id,c.orders.length]),[
  ['shell-impressions',8],['paper-fans',8],['garden-tools',8],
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
 [817,["a b e","a:2 b e","c a f"],["c a b","b e a:2"]],
 [818,["a b c d","a c d f","a d e f"],["a b d c","a d e b"]],
 [819,["a d b c","a:2 d b c","a d f e"],["d b a c","a d b f"]],
 [820,["a b e d c","a c f b d","a e c f b d"],["a b d c e","a b d f c","a c f d b"]],
 [821,["a b c","a:2 b c","d e c","f a b"],["f a:2 b","b a c"]],
 [822,["a b c d","a f c b","e f c b"],["a b d c","a f b c"]],
 [823,["a d b e c","a:2 d b:2 e f c"],["a d b:2 e c","a d b:2 e c f"]],
 [824,["c b a e d f","c a:2 b:2 e d f","c a b:2 e d f","c b:2 a e d f"],["c a b e d f","c a:2 b e d f","c b a:2 e d f"]],
 [825,["a b c","d a c","e b c","b f a c"],["c d a","b e c"]],
 [826,["a b c d","a b d e","a b f e","a d c b f e"],["a b c f","a b f c","a d c b e","a d c b e f"]],
 [827,["a b d c","a b c d f","a b e d f"],["a b e d","a b c d"]],
 [828,["a b c d e","a d f b c"],["a b d f c","a b c e d"]],
 [829,["a b c","a:2 b c","a c f","a:2 d c"],["c a:2 b","b a c"]],
 [830,["a b c d","a c e d","a e f c d"],["a b d c","a b c f"]],
 [831,["a b c d e","a:2 b:2 f d e"],["a c b d e","a b f e d"]],
 [832,["a b c d e f","a c b:2 d e f"],["a c b d e f","a b d c e f"]],
 [833,["a c b","e a f","c d b","c b a f"],["a e c","a b c","c b a","c b f a"]],
 [834,["a b c d","a e d f","a c d f"],["a e b d","a b d c"]],
 [835,["a b c d","a c e f","a b c f"],["a c e d","a e c d"]],
 [836,["a b c d e","a b c e f","a b c d f e","a b d c f e"],["a b c e d","a b d c e","a b d c e","a b d f c e"]],
 [837,["a b c","e f d","f b c","b a c d"],["f e d","a c b","b a c"]],
 [838,["a b c d","a c f d","e c f d"],["a c b d","a c d f"]],
 [839,["a b c d e","a b c e f"],["a b c e d","a b f e c"]],
 [840,["a b c d e f","b a:2 c d e f"],["b a c d e f","a:2 b d e c f"]],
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

test('the colliding half-turn and straight plates cannot be repaired in any later order',()=>{
 const level=levelFor(824);
 const moves=level.plates.map(({id})=>({id,turn:id==='a'?2:0}));
 let visited=0;
 function walk(prefix,remaining){
  assert.equal(won(level,prefix),false);
  if(!remaining.length){visited++;return;}
  for(const m of remaining)walk([...prefix,m],remaining.filter(x=>x!==m));
 }
 walk([],moves);
 assert.equal(visited,720);
});

const cell=(id,path,x,y)=>replay(levelFor(id),decode(path))[(y-1)*levelFor(id).target.length+x-1];
test('selected repair and pose conflicts leave the documented residue',()=>{
 const checks=[
  [817,"b e a:2","a:2 b e",3,4,"B","O"],
  [819,"a d b f","a d f e",3,5,"B","K"],
  [820,"a b d f c","a c f b d",3,2,"K","B"],
  [820,"a b d f c","a c f b d",4,5,"K","O"],
  [820,"a b d c e","a b e d c",2,4,"K","O"],
  [822,"a f b c","a f c b",5,5,"K","B"],
  [824,"c a:2 b e d f","c a:2 b:2 e d f",5,2,"B","O"],
  [824,"c b a:2 e d f","c b a e d f",4,5,"O","B"],
  [827,"a b e d","a b e d f",2,4,"O","B"],
  [826,"a d c b e","a d c b f e",1,3,"K","B"],
  [826,"a d c b e","a d c b f e",2,3,"O","B"],
  [836,"a b d c e","a b d c f e",3,5,"K","O"],
  [837,"b a c","b a c d",4,1,"K","B"],
  [837,"b a c","b a c d",1,4,"K","B"],
  [833,"c b a","c b a f",3,3,"B","K"],
  [826,"a d c b e f","a d c b f e",2,4,"B","K"],
  [829,"c a:2 b","a:2 b c",2,2,"B","K"],
  [832,"a c b d e f","a c b:2 d e f",5,2,"O","K"],
  [834,"a e b d","a e d f",2,4,"B","O"],
  [837,"f e d","e f d",1,1,"O","K"],
  [839,"a b c e d","a b c e f",2,4,"K","B"],
  [840,"b a c d e f","b a:2 c d e f",3,2,"B","O"],
 ];
 for(const [id,bad,good,x,y,before,after] of checks){
  assert.equal(cell(id,bad,x,y),before,id+' '+bad);
  assert.equal(cell(id,good,x,y),after,id+' '+good);
 }
});
