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
const proof=read('./fixtures/thirty-third-campaign.json');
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
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,792);
 assert.deepEqual(first.slice(768).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+769));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,792);
 assert.deepEqual(catalog.chapters.slice(96,99).map(c=>[c.definition.id,c.orders.length]),[
  ['glass-vessels',8],['luggage-tags',8],['domino-score-sheets',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[7,9,5,3]);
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
 [769,["e a d","a e d f","e c b d"],["a e d","e d a"]],
 [770,["a b c e","e d c b","b d c e"],["b c a e","b e c d"]],
 [771,["a b c e","b c d e","e d c b","b c a f e"],["b c e a","b c e d","b c a e"]],
 [772,["a:2 b e c d","a:2 b c d e f","f e a:2 b c d"],["a:2 b c d e","a:2 b:2 e c d f"]],
 [773,["b c d","d e c","c d e f"],["e a c d f","c d e"]],
 [774,["a c d e f","d f c e b","a d f c e"],["c d a e f","a c f d e"]],
 [775,["a c d e","b d e f","a d e f","c e a f d","f e a c d"],["b d e c","c d e a","c e a d"]],
 [776,["a:1 b:2 c d e f","d a:1 c b:2 f e"],["a:3 b:2 c d e f","a:1 b:2 c f d e"]],
 [777,["a d e","c b e d","e a d"],["e b c d","d a e"]],
 [778,["a c e d","b e d f","f e d a"],["a e c d","b d e f"]],
 [779,["a b c d","a c d f","b d a c"],["c a d f","d a b c"]],
 [780,["a:2 b:1 c d e","b:1 c a:2 d e f","b:1 a:2 d c e"],["b:1 c a:2 d e","a:2 b c d e f"]],
 [781,["a d e","d f e","c e b d"],["d a e","e f d"]],
 [782,["a:2 b c d e","f d a:2 e b c"],["a:2 c b d e","a b c d e"]],
 [783,["a c d e","f b d e"],["c d e b","a d e c"]],
 [784,["a:2 b c d e f","d e b a:2 f c"],["a:2 b c e d f","a:2 b:2 c d e f"]],
 [785,["a b c","a e c","d e c","d c e f"],["d c b f","d c e"]],
 [786,["a c d","c d a f e","b c d"],["c d a e f","c b d"]],
 [787,["a c d e","e d c a","b c d e","e b d c a"],["b e c d","e b d c"]],
 [788,["a:2 c d e f","b:1 f a:2 e c d"],["a c d e f","b:1 c d e f a:2"]],
 [789,["a d e","f d e","c e b d"],["e f d","d b c e"]],
 [790,["a b c e","e d a c"],["a c b e","a e b c"]],
 [791,["b c d e","b e a c d","b a:2 e c d"],["b e a:2 c d","b d c e"]],
 [792,["a:1 b:2 c d e f","b a:1 c d e f","d a:1 c b:2 f e"],["a:1 b c d e f","a:1 c d e b:2 f"]]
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
test('repair order, compact paths and competing angles target different cells',()=>{
 assert.equal(cell(769,'a e d',3,2),'K');
 assert.equal(cell(769,'a e d f',3,2),'B');
 assert.equal(cell(770,'b e c d',3,2),'B');
 assert.equal(cell(770,'b d c e',3,2),'O');
 assert.equal(cell(771,'b c a e',3,2),'K');
 assert.equal(cell(771,'b c a f e',3,2),'B');
 assert.equal(cell(772,'a:2 b c d e',2,4),'B');
 assert.equal(cell(772,'a:2 b c d e f',2,4),'K');
 assert.equal(cell(773,'c d e',2,3),'B');
 assert.equal(cell(773,'c d e f',2,3),'K');
 assert.equal(cell(775,'c e a d',1,4),'K');
 assert.equal(cell(775,'c e a f d',1,4),'B');
 assert.equal(cell(775,'f e a c d',1,4),'B');
 assert.equal(cell(780,'b:1 c a:2 d e',3,1),'B');
 assert.equal(cell(780,'b:1 c a:2 d e f',3,1),'K');
 assert.equal(cell(781,'e f d',4,3),'O');
 assert.equal(cell(781,'d f e',4,3),'K');
 assert.equal(cell(785,'d c b f',3,3),'O');
 assert.equal(cell(785,'d c e f',4,3),'K');
 assert.equal(cell(786,'c d a e f',1,2),'O');
 assert.equal(cell(786,'c d a f e',1,2),'K');
 assert.equal(cell(787,'e b d c',2,3),'B');
 assert.equal(cell(787,'e b d c a',2,3),'O');
 assert.equal(cell(791,'b e a:2 c d',3,1),'K');
 assert.equal(cell(791,'b a:2 e c d',3,1),'B');
 assert.equal(cell(791,'b e a c d',3,1),'B');
 assert.equal(cell(792,'a:1 b c d e f',4,3),'O');
 assert.equal(cell(792,'b a:1 c d e f',4,3),'B');
});
