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
const proof=read('./fixtures/fortieth-campaign.json');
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
 [912,'3e8282d7fcc88963c11fe6ca0b5e4def0b2f195cd5cd6393aa354155ec8e0943','b095bb7ccc0a95fbc7fe3d25567a1d102655721da3b02c82d32d4fce284700bd'],
 [936,'c6f531d76c5a8e13899e7421ea69d7dc5d937baf0638dd7e35b9d79a7e08ff03','434d68009c4a007a34642ded16c884874559d06285b4a54da931d4afd5f700ea'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,960);
 assert.deepEqual(first.slice(936).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+937));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,960);
 for(const l of first.slice(936))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(117,120).map(c=>[c.definition.id,c.orders.length]),[
  ['cloth-light',8],['far-edges',8],['master-workbench',8],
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
 [937,["a b c","b a:1 c","a:1 b c","b a d c","b a c d"],["b a c","a c b","a:1 c b","b c d"]],
 [938,["a b c d","a d e f","a c d f","a b c:1 e d","a c:1 f d e","a f c d"],["a d c f","a b d c:1 e","a b c:1 d","a c b d"]],
 [939,["a b c d e","a b e f d","a e b f d","e a b f d","a b c e d"],["a b e c d","a b e d f","a c b d e","a d b f e"]],
 [940,["a b c d","a c d e","a e c d","a c b f d","b c a f d"],["a c b d","a c d b f","a d c e","a b d c f"]],
 [941,["b a c d","c b:2 a d","a b c d e","a c b:2 d e"],["b c d","a b c d","c b a d","a b:2 c d"]],
 [942,["a b c d e f","a b d e f c:1","a b d c:1 e f","a b d f e c:1"],["a b d c e f","a b d f e c","a b c d f e","a b d c:1 f"]],
 [943,["a b c","a d c","a c d","a c:2 d e","a b c:2 d e"],["a c b","a c:2 d","a d c:2 e","d a c"]],
 [944,["a b c d e","a b c:2 d e","d c:2 a f e","a f c d e","a c:2 f d e"],["d c a f e","d c:2 a b e","d c:2 f a e","a b e c d"]],
 [945,["a b c d","a d e f","a c d f","a b d e","a d f e"],["a b d c","c f a d","a d b e","a d e b"]],
 [946,["a c b d e","b c a d e","a c:2 b d e","a c f e d","a c:2 f e d"],["b c:2 a d e","a b c d e","a c f d","a c e f d"]],
 [947,["a b c","a d c","c a d","b:2 a d c","c b:2 a d e"],["c a b","a b:2 d c","c b:2 a d","b:2 a c"]],
 [948,["a c e d","a d c e","a c b f d","a c b:1 d f","a b c d e"],["a c b d","a c b:1 d","a b c d","a e d c"]],
 [949,["a b c d e f","a b e d c:1 f","a b e d:2 c:1 f","a b c d:2 f e","a b d c e f"],["a b e d c f","a b e d:2 c f","a b c:1 f d:2 e","a b c d e"]],
 [950,["a b c d","a b d e","c:2 a b d e","b c:2 a d e f","a c b d"],["a b c:2 d e","a d b e","a b c","b c:2 d e f"]],
 [951,["a b c d e","d c a b e","a b c:1 d e f","a b d e f","a c d b e"],["d c:1 a b e f","a d c b e","a b c:1 d e","a b f e d"]],
 [952,["a b c d","d b a c","a b:2 d c","a e d c","e d a c"],["d b:2 a c","a d b c","a b d","c d b a","d a c"]],
 [953,["a b c","d b c","b d c","a e c","d e c","a c e f","d c e f"],["a c b f","a c e","e a c","c e d f"]],
 [954,["a b c d e f","a b e d c f","a b c:2 d:2 e f","a b c d:2 e f","a b c:2 d e f"],["a b e d:2 c:2 f","a b e d:2 c f","a b e d c:2 f","a b c d f","a b c d e"]],
 [955,["a b c d","b a c d","e a c d","a e c d f","e a c f d"],["a e c d","a b d c","a c d e f","c b a d"]],
 [956,["a b c","a c d","c a d","c:2 a d e","c:2 a b e"],["a c b","a c:2 d e","c:2 a d","c b a"]],
 [957,["a b c d","a c:1 b e d","a b c:1 f e d","b c a e d","a c b d e"],["a b c:1 e d","a c:1 b d","a c b d","a b c f"]],
 [958,["a b c d e","a:2 b c:2 d e","d a c:2 b e","a c b e f","a:2 c:2 b f e","d a:2 c:2 b f e"],["d a:2 c:2 b e","d a c b e","a b c:2 f e","a b c d"]],
 [959,["a b d c","a b:2 d c","a d c b:2 e","a d c b f","a b c d e f"],["a d c b:2 f","a d c b e","a b c d e","a c b d"]],
 [960,["a b c","a c d","c d e","b c e","e c d","e b c"],["a c b","c a d","b c a","a b d"]],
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
test('0937 an early wide blue strip needs its small repair only after the unturned stamp',()=>{
 const l=levelFor(937);
 assert.ok(won(l,decode('b a:1 c')));
 assert.ok(!won(l,decode('b a c')));
 assert.equal(cell(937,'b a c',1,2),'K');
 assert.equal(cell(937,'b a c d',1,2),'B');
 assert.ok(won(l,decode('b a c d')));
});
test('0951 the early blue fill can recover a late unturned needle but not the turned one',()=>{
 const l=levelFor(951);
 assert.ok(won(l,decode('d c a b e')));
 assert.ok(!won(l,decode('d c:1 a b e f')));
 assert.equal(cell(951,'d c:1 a b e f',4,2),'O');
 assert.equal(cell(951,'d c:1 a b e f',4,5),'O');
 assert.ok(won(l,decode('a b c:1 d e f')));
});
test('0954 with an early seal the unturned pair restores the seam; a late turned fan loses blue',()=>{
 const l=levelFor(954);
 assert.ok(won(l,decode('a b e d c f')));
 assert.equal(cell(954,'a b e d:2 c:2 f',3,4),'O');
 assert.equal(cell(954,'a b e d:2 c f',4,2),'B');
 assert.ok(won(l,decode('a b c:2 d:2 e f')));
});
test('0958 a lower staple can lead one angle pair without the extra small staple',()=>{
 const l=levelFor(958);
 assert.ok(won(l,decode('d a c:2 b e')));
 assert.equal(cell(958,'d a c b e',2,3),'B');
 assert.equal(cell(958,'d a:2 c:2 b e',2,3),'O');
 assert.equal(cell(958,'d a:2 c:2 b f e',2,3),'K');
 assert.ok(won(l,decode('d a:2 c:2 b f e')));
});
test('0959 a 180-degree late mark and an unturned one need different blue repairs',()=>{
 const l=levelFor(959);
 assert.ok(won(l,decode('a d c b:2 e')));
 assert.ok(won(l,decode('a d c b f')));
 assert.ok(!won(l,decode('a d c b:2 f')));
 assert.ok(!won(l,decode('a d c b e')));
 assert.equal(cell(959,'a d c b:2 f',4,4),'K');
 assert.equal(cell(959,'a d c b e',2,2),'K');
});

test('named near misses disagree on a measured target cell',()=>{
 const marks=[
  [937,"b a c",1,2,"K","B"],
  [938,"a d c f",4,3,"B","K"],
  [939,"a b e c d",4,1,"B","O"],
  [940,"a c b d",2,2,"B","K"],
  [941,"b c d",1,1,"O","K"],
  [942,"a b d c e f",2,2,"O","K"],
  [943,"a c b",4,1,"O","B"],
  [944,"d c a f e",4,2,"O","B"],
  [945,"a b d c",2,2,"B","K"],
  [946,"b c:2 a d e",3,4,"B","K"],
  [947,"c a b",4,1,"K","B"],
  [948,"a c b d",1,2,"B","O"],
  [949,"a b e d c f",5,2,"O","B"],
  [950,"a b c:2 d e",1,1,"K","O"],
  [951,"d c:1 a b e f",4,2,"O","B"],
  [952,"d b:2 a c",4,2,"O","B"],
  [953,"a c b f",2,2,"K","B"],
  [954,"a b e d:2 c:2 f",3,4,"O","B"],
  [955,"a e c d",4,5,"K","O"],
  [956,"a c b",2,2,"K","B"],
  [957,"a b c:1 e d",4,2,"B","O"],
  [958,"d a:2 c:2 b e",2,3,"O","K"],
  [959,"a d c b:2 f",4,4,"K","B"],
  [960,"a c b",1,1,"O","B"],

 ];
 for(const [id,path,x,y,actual,wanted] of marks){
  assert.equal(cell(id,path,x,y),actual,id+' '+path);
  assert.equal(levelFor(id).target[y-1][x-1],wanted,id+' target');
 }
});

test('three hints separate the strokes that genuinely repair the named edge cells',()=>{
 assert.equal(cell(940,'d c b',4,3),'B');
 assert.equal(cell(940,'a c d b f',4,3),'B');
 assert.equal(cell(940,'d c b a f',4,3),'O');
 assert.ok(won(levelFor(940),decode('d c b a f')));
 assert.equal(cell(954,'a b d:2 c:2 e f',3,4),'O');
 assert.ok(!won(levelFor(954),decode('a b d:2 c:2 e f')));
 assert.equal(cell(954,'a b c:2 d:2 e f',3,4),'B');
 assert.ok(won(levelFor(954),decode('a b c:2 d:2 e f')));
 assert.equal(cell(958,'d a c:2 b',1,3),'B');
 assert.equal(cell(958,'d a c:2 b e',1,3),'O');
 assert.ok(won(levelFor(958),decode('d a c:2 b e')));
});
