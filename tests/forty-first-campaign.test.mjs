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
const proof=read('./fixtures/forty-first-campaign.json');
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
 [936,'12ef155087efafd3e5a6841e8127984feee3855c1c2595ef5e08862f34013f95','38bf31e17a3c19a0f62f6141ba26632f59a5febc604a048e061d19a47cd889ae'],
 [960,'9f81f5f34bbcdef3231d7c5e90abf980f68b8eb95f800bf02ab5ebb7a0503068','2c868845af7565130a97a53d598fab97abc53d900cc2bfc9e7944beb1a68ad86'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,984);
 assert.deepEqual(first.slice(960).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+961));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,984);
 for(const l of first.slice(960))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(120,123).map(c=>[c.definition.id,c.orders.length]),[
  ['map-seams',8],['hour-marks',8],['signal-proof',8],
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
 [961,["c a b","a d b","d a b","a c b e","c d a b"],["a c b","a b d","b c a","a b e c d"]],
 [962,["a b c","a:2 b d c","b a:2 c d","b d a:2 c","a b e c"],["b c a","b c a:2 d","a:2 b c","a c d"]],
 [963,["a d b c f","d b c f","a c e b f","a d c e b f","d f a e b c","a e b c f","d a c e b f"],["a b d c f","a d b f","a e f b","a b d e f c","a b e c f"]],
 [964,["c a:2 b","e a:2 b","a:2 b e","a d b e","d a b e","c d a b e","d c a:2 b"],["a:2 b c","a d e","a b e","a d c b","a e d b"]],
 [965,["c a b","d a e b","e d a b","d e f b","a c b f","c b f"],["a c b","b c a","d a b e","a b d f"]],
 [966,["e f a d","f e b c","e f c d","f a b e d c","f e a b c","b f c e d"],["e f a b","f e b a","d a e f","c b e f"]],
 [967,["a b c f e","c b:2 a:2 f e","a b d c e","a b c d e","b:2 c a:2 e f","a:2 b:2 c f e","a b c e f"],["a b:2 c f e","a:2 b c f e","c e a:2 b:2 f","a b c e d","f c a:2 b:2 e"]],
 [968,["a f c d","f a:1 b e","f d a:1 e","f e a d","f a b c d","f a:1 c b e"],["f d a e","f e a:1 d","f a:1 b c","f a c b"]],
 [969,["a d c b","d c a b","d a:1 c b","d c a:1 e b","c d f a b","c d a:1 f e b","c d a:1 e f b"],["d c a:1 b","c d a b","c a:1 d e b","d c a:1 f b","c d a:1 f b"]],
 [970,["a b c d f","a c b d f","b a c d f","b c a d f","b c d a:1 e f","a b d c e f","a:1 b c f d"],["b c d f a","a d b c f","b c d a:1 f","a b c d","a:1 b c d"]],
 [971,["a b c d e f","d e c a b f","c a d b e f","d c a e b f","c d a e b f"],["d a e c b f","a d b e c f","a b c e d f","a f b c d e","a b c d e"]],
 [972,["a:2 d e","e a:2 d","b c e d","d e c b","b e a:2 d","e a:2 c d"],["d a:2 e","a d e","b d e","a c d e"]],
 [973,["a c b d e f","a e c b d f","f a c e b d","b:2 c a:2 d e f","b:2 d c a:2 e f","d b:2 e c a:2 f"],["c a b d e f","a c d b e f","b:2 c f a:2 d e","a c b:2 d e f","a c b e d"]],
 [974,["a c b d","a b e d","c b f d","e d f b","e f d b","c f d b","c a d b"],["a b c d","d a b e","c b d f","f d b e"]],
 [975,["a b c e f","b a:2 e f c","b d a c f e","a b:2 d c e f","a:2 d b:2 f c e","d b:2 a:2 e c f"],["a b:2 c e f","a d c e f b:2","a c e f b","a:2 b c f"]],
 [976,["a b d c","d b a c e","a:1 b d c","d c a:1 b f","d c a:1 f b","b a d f c e"],["b a d c","d c a:1 b","b a:1 d c e","a:2 b d c e f","a b c d"]],
 [977,["a e b c d f","e a:2 b c d f","a b f e d c","a:2 b e d c f","a:2 e c b f d","e a:2 c b d f"],["e a b c d f","e c a:2 b d f","a e f b c d","a e b c f","d e a:2 b c f"]],
 [978,["b c a d","d b a c","b a:1 c d e f","b e f a:1 c d","a b c d e f","b e a:1 c f d"],["a b c d","b a:1 c d","b e a:1 c d","b c f a:1 e d"]],
 [979,["a b c d","a e b d","c a b d","a e f d","a b e f d","a c f d","a f e b d"],["a b d c","a b d e","a e f","a e d f","b a e d"]],
 [980,["a c b f e","a c f d e","c a:1 f e d","c a:1 b f e","a f e c d","a:1 f c d e"],["a c b e f","c a d f e","f a:1 c d e","a c f b e","a c b f"]],
 [981,["a b e d","a c d f","a b c f d","f a e d","a d e f","b a e d"],["a b c d","a d b e","a b d f","c a d f","a f d c"]],
 [982,["a b c d f","c b e a:2 f","c b f e a:2","b a c d f","a:2 b c d f","c b e a d f"],["c b e a f","c b a:2 e f","a b d c f","a b c d","c b f a:2"]],
 [983,["a b c","b a c","a:2 b c","b a:2 c d","b a:2 d c"],["b a:2 c","a c b","b c a","b a:2 d","c b a:2 d"]],
 [984,["a b c d","b a c d","a c b f","a e f b","a:2 c b f","a:2 e b d","a:2 b c d","b a e d"],["b a c f","b a:2 c d","a b c f","a:2 b d e","a b c"]],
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

test('0967 both straight or both turned signs cover the required rims',()=>{
 const l=levelFor(967);
 assert.ok(won(l,decode('a b c f e')));
 assert.ok(won(l,decode('c b:2 a:2 f e')));
 assert.equal(cell(967,'a b:2 c f e',3,5),'.');
 assert.equal(cell(967,'a:2 b c f e',3,1),'.');
});
test('0971 the same six forms can repair the earlier or the later stroke',()=>{
 const l=levelFor(971);
 assert.ok(won(l,decode('a b c d e f')));
 assert.ok(won(l,decode('d e c a b f')));
 assert.equal(cell(971,'d a e c b f',2,2),'B');
 assert.equal(l.target[1][1],'K');
});
test('0973 switched angles move the aftercare to the dark clasp',()=>{
 const l=levelFor(973);
 assert.ok(won(l,decode('a c b d e f')));
 assert.ok(won(l,decode('b:2 d c a:2 e f')));
 assert.equal(cell(973,'a c d b e f',4,4),'O');
 assert.equal(cell(973,'b:2 c f a:2 d e',4,5),'O');
 assert.equal(l.target[4][3],'K');
});
test('0977 applying the strip early is conditional on the half-turn',()=>{
 const l=levelFor(977);
 assert.ok(won(l,decode('a e b c d f')));
 assert.ok(won(l,decode('e a:2 b c d f')));
 assert.equal(cell(977,'e a b c d f',3,1),'B');
 assert.equal(cell(977,'e c a:2 b d f',3,5),'B');
});
test('0982 the early blue repair needs the turned dark form on the five-layer route',()=>{
 const l=levelFor(982);
 assert.ok(won(l,decode('c b e a:2 f')));
 assert.equal(cell(982,'c b e a f',1,4),'K');
 assert.equal(cell(982,'c b e a d f',1,4),'O');
 assert.ok(won(l,decode('c b e a d f')));
});
test('0984 an already printed backing allows only the straight blue sign',()=>{
 const l=levelFor(984);
 assert.ok(won(l,decode('b a c d')));
 assert.equal(cell(984,'b a:2 c d',2,1),'B');
 assert.equal(l.target[0][1],'O');
 assert.equal(cell(984,'b a c f',4,5),'B');
 assert.ok(won(l,decode('a:2 b c d')));
});

test('named near misses disagree on a measured target cell',()=>{
 const marks=[
  [961,"a c b",4,4,"B","K"],
  [962,"b c a",2,2,"O","K"],
  [963,"a b d c f",2,2,"B","O"],
  [964,"a:2 b c",5,1,"O","B"],
  [965,"a c b",2,2,"B","K"],
  [966,"e f a b",4,3,"K","O"],
  [967,"a b:2 c f e",5,4,".","B"],
  [968,"f d a e",2,3,"B","O"],
  [969,"d c a:1 b",4,2,"O","B"],
  [970,"b c d f a",1,3,"O","B"],
  [971,"d a e c b f",2,2,"B","K"],
  [972,"d a:2 e",5,5,"B","O"],
  [973,"c a b d e f",2,3,"O","B"],
  [974,"a b c d",3,4,"B","O"],
  [975,"a b:2 c e f",3,1,".","B"],
  [976,"b a d c",5,1,"K","O"],
  [977,"e a b c d f",3,1,"B","O"],
  [978,"a b c d",1,2,"B","O"],
  [979,"a b d c",4,3,"K","O"],
  [980,"a c b e f",5,1,"B","K"],
  [981,"a b c d",4,1,"O","B"],
  [982,"c b e a f",1,4,"K","O"],
  [983,"b a:2 c",5,2,"K","B"],
  [984,"b a c f",4,3,"K","O"],
 ];
 for(const [id,path,x,y,actual,wanted] of marks){
  assert.equal(cell(id,path,x,y),actual,id+' '+path);
  assert.equal(levelFor(id).target[y-1][x-1],wanted,id+' target');
 }
});

test('0963 an already printed lower mark permits the narrow pen, not an early upper mark',()=>{
 const l=levelFor(963);
 assert.ok(won(l,decode('a c e b f')));
 assert.equal(cell(963,'a b e c f',2,2),'B');
 assert.equal(l.target[1][1],'O');
 assert.ok(!won(l,decode('a b e c f')));
});
test('0964 a late wide orange angle defeats the turned circle; straight needs the small glare',()=>{
 const l=levelFor(964);
 assert.ok(won(l,decode('c a:2 b')));
 assert.ok(won(l,decode('a:2 b e')));
 assert.equal(cell(964,'a:2 b c',5,1),'O');
 assert.equal(l.target[0][4],'B');
 assert.equal(cell(964,'a b e',5,1),'.');
 assert.ok(won(l,decode('a d b e')));
});
test('0969 two early mistakes require distinct blue fixes before the dark support',()=>{
 const l=levelFor(969);
 assert.ok(won(l,decode('d c a b')));
 assert.equal(cell(969,'c d a:1 f b',4,2),'O');
 assert.equal(cell(969,'c a:1 d e b',5,2),'O');
 assert.equal(l.target[1][3],'B');
 assert.equal(l.target[1][4],'B');
 assert.ok(won(l,decode('c d a:1 e f b')));
 assert.ok(won(l,decode('c d a:1 f e b')));
});
