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
const proof=read('./fixtures/forty-second-campaign.json');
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
 [984,'ee07b7d8b865f7cf094d0d99ba0dcc5e969b0c21b21c429306449c74510b3e32','b6bacd24104d95530d6b10b4491c8ba02b6c45e104cd5c2f6374bd958c20100b'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('16 permanent IDs in two closing series with a measured difficulty mix',()=>{
 assert.equal(levels.length,1000);
 const first=levels;
 assert.deepEqual(first.slice(984).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+985));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,1000);
 for(const l of first.slice(984))assert.ok(l.title.split(/\s+/).every(w=>[...w].length<=10),l.id+' compact title word bound');
 assert.deepEqual(catalog.chapters.slice(123,125).map(c=>[c.definition.id,c.orders.length]),[
  ['before-print',8],['final-imprint',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[4,7,3,2]);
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
 [985,["c a b","d a b","d:2 b a","a d:2 b","c e a","a c e f","e d a","a b d f"],["a b c","a b d","a b d:2","a c b","c a e","a e d:2 f"]],
 [986,["a b c d","a c e d","c a f e d","b a c e d","a b c e d","c a b f e d"],["a c b d","a b d c","c a e d f","c a f b d","c a f e"]],
 [987,["a c d b","c a:1 d b","a d c e","d a:1 f c b","c a:1 d e b","a:1 d c e b"],["c a d b","d a:1 c b","a:3 c d b f","a:1 c d e","d a:1 c f b"]],
 [988,["a b c e f","a b e d f","c a f b e","d a b e f","a c b f e","a c d b e f"],["a b e f d","a b e c f","b a c e f","a c f e b","a b c f"]],
 [989,["a b c","b a:2 c","c a b","b a c e","c a:2 d b","b c a d e","a:2 c b"],["b a c","c a:2 b","b a c d","c a:2 b e"]],
 [990,["a b d c","d c a b","d a:1 c b","d c a:1 b e","b a f d c","b a:1 f d c","d c a e b"],["d c a:1 b","b a d c","d c b a f","a d c f b"]],
 [991,["a b d e c","a:2 b d e c","a c b d e f","c b d a:2 e f","b d a e c","b d e a c"],["a b d c e","c b d e a f","a c b d f e","a d b e c","a c b d e"]],
 [992,["a b d c","a c b e","a d f c","a:2 b d c","a:2 d c f","d a:2 c f","a e c f"],["a d b c","a:2 b e c","a b c d","f d a c","a d c b"]],
 [993,["b a c","a b c","b:2 d a c","d b:2 a c","b d a c","d a b c"],["a c b","b:2 a c","a b:2 d c","b:2 a c d"]],
 [994,["c a e d","e c a f","a e c b f","a e c d b f","c a e b d f","a c e b d f"],["a e c b","c a e f","e c a d","c a e","a e c"]],
 [995,["a d e b c","d e a c b","a:1 d:3 e b c","b a:1 d:3 e f c","a e b d f c","d:3 a:1 e c b"],["a d:3 e b c","a:1 d e b c","b a:1 d:3 e c","a d b e c","b a:1 d:3 e c f"]],
 [996,["d a c b:2","d a:2 c b:2","b c d a f","a:2 b c d e f","a b c d e f","a:2 d e c b:2"],["b c a:2 d e f","d a c b","b c d a:2 f","b c d a","a:2 b c d f"]],
 [997,["a e d","d a e","e a:2 d","a:2 d e","b d c e","c e b d","c b e d"],["e a d","d a:2 e","b d e c","c e d b","a c d"]],
 [998,["a b d f e c","a b:2 d f e c","a:2 b d f e c","f a:2 e c b:2 d","f a:2 b d e c","b a:2 d f e c"],["f e c b:2 d a:2","f e a:2 c b:2 d","f a e c b:2 d","a d b:2 f e c","a b d f c e"]],
 [999,["a b c d","a b d e","a:2 b c d","b d a f e","d b a f e","b a f c d","e a b d"],["a b d c","d b a:2 f e","e a:2 b d","b d a e","a:2 d b e"]],
 [1000,["a e c f b d","b f d e c a","f b d e c a","a f e c b d","b e f d c a","f e c a b d"],["a e c f d b","b f d e a c","d e c f b a","a c e f b d","b d f e c a","a e c b d f"]],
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

test('0986 the late blue sheet needs a new dark corner, then the short field and blue edge',()=>{
 const l=levelFor(986);
 assert.ok(won(l,decode('a b c d')));
 assert.ok(won(l,decode('c a f e d')));
 assert.equal(cell(986,'c a e d f',5,1),'K');
 assert.equal(l.target[0][4],'O');
});
test('0987 the three-quarter turn irreversibly inks two white cells',()=>{
 const l=levelFor(987);
 assert.ok(won(l,decode('c a:1 d b')));
 for(const [x,y] of [[4,3],[4,4]]){
  assert.equal(l.target[y-1][x-1],'.');
  assert.equal(cell(987,'a:3',x,y),'O');
  for(const p of l.plates.filter(p=>p.id!=='a'))
   for(const turn of p.turns)assert.equal(cell(987,`${p.id}:${turn}`,x,y),'.');
 }
});
test('0994 three large plates form a real cycle and the dark repair alone cannot close it',()=>{
 const l=levelFor(994);
 assert.ok(won(l,decode('c a e d')));
 assert.ok(won(l,decode('e c a f')));
 assert.equal(cell(994,'a e c b',5,1),'K');
 assert.ok(won(l,decode('a e c b f')));
});
test('0996 the early orange angle consumes different reserves depending on the dark angle',()=>{
 const l=levelFor(996);
 assert.ok(won(l,decode('d a c b:2')));
 assert.ok(won(l,decode('d a:2 c b:2')));
 assert.ok(won(l,decode('b c d a f')));
 assert.ok(won(l,decode('a:2 b c d e f')));
 assert.equal(cell(996,'b c d a:2 f',5,4),'K');
 assert.equal(l.target[3][4],'B');
});
test('0998 same and mixed angle pairs allow four legitimate compositions',()=>{
 const l=levelFor(998);
 for(const w of ['a b d f e c','a b:2 d f e c','a:2 b d f e c','f a:2 e c b:2 d'])
  assert.ok(won(l,decode(w)));
 assert.equal(cell(998,'f a e c b:2 d',1,5),'K');
 assert.equal(l.target[4][0],'B');
 assert.equal(cell(998,'f e a:2 c b:2 d',5,1),'K');
});
test('1000 is one permanent 5x5 cover with two legitimate starts and no following order',()=>{
 const l=levelFor(1000);
 assert.deepEqual(l.target,['.KKK.','KOOBK','KOBOK','KOBOK','.KBB.']);
 assert.equal(catalog.orders.at(-1).level.id,'IA-1000');
 assert.equal(catalog.get('IA-1001'),undefined);
 assert.ok(won(l,decode('a e c f b d')));
 assert.ok(won(l,decode('b f d e c a')));
 assert.equal(cell(1000,'a e c f d b',2,2),'K');
 assert.equal(cell(1000,'b f d e a c',3,1),'O');
});

test('named near misses disagree on a measured target cell',()=>{
 const marks=[
  [985,"a b c",2,2,"B","O"],
  [986,"a c b d",2,2,"O","K"],
  [987,"c a d b",2,4,"O","K"],
  [988,"a b e f d",5,1,"O","B"],
  [989,"b a c",2,2,"O","B"],
  [990,"d c a:1 b",4,1,"K","B"],
  [991,"a b d c e",5,2,"K","B"],
  [992,"a d b c",4,4,"O","B"],
  [993,"a c b",2,2,"B","O"],
  [994,"a e c b",5,1,"K","B"],
  [995,"a d:3 e b c",3,1,".","B"],
  [996,"b c a:2 d e f",5,4,"K","B"],
  [997,"e a d",4,1,"B","K"],
  [998,"f e c b:2 d a:2",5,1,"K","O"],
  [999,"a b d c",4,1,"O","B"],
  [1000,"a e c f d b",2,2,"K","O"],
 ];
 for(const [id,path,x,y,actual,wanted] of marks){
  assert.equal(cell(id,path,x,y),actual,id+' '+path);
  assert.equal(levelFor(id).target[y-1][x-1],wanted,id+' target');
 }
});
