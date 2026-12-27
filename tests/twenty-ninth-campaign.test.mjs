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
const proof=read('./fixtures/twenty-ninth-campaign.json');
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const levelFor=id=>catalog.get(idFor(id)).level;
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

const anchors=[
 [624,'13a8f0c0bcf9cad973427cd2f3793ae1c6fa49677d964068de4256e23a775e74','f856860ec6ab7533b3c87d438f8a6f95776a5dcbcd71beac8e5885fa92f75cb9'],
 [648,'25e2b05107bb21a2714019343bc79c2a4af21897980faf33f3dbdf6db2d5e6b6','801ae929b7b636599c5a0dbe9254faf2c23aa95df8da99dc51d873d6592aa29b'],
 [672,'cf2c6f6483fb1c64071ae2677aa5174263ed8ee49db0280bea5f540018a004b4','3c089138419783cbab94e1a804aa2b0fe6ce0a2b10e91dd04015a8e6cd0dadc8'],
];
for(const [count,objects,rows] of anchors)test(`the exact ${count}-level checkpoint remains unchanged`,()=>{
 assert.equal(H(levels.slice(0,count)),objects);
 assert.equal(H(manifest.slice(0,count)),rows);
});

test('24 permanent IDs in three series with a measured difficulty mix',()=>{
 const first=levels.slice(0,696);
 assert.deepEqual(first.slice(672).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+673));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,696);
 assert.deepEqual(catalog.chapters.slice(84,87).map(c=>[c.definition.id,c.orders.length]),[
  ['mineral-catalogue',8],['paper-pavilions',8],['printing-codes',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[5,7,10,2]);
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
 [673,["a:2 c b d","c a b"],["c a:2 b d","a:2 b c"]],
 [674,["b a d c","c a b e d"],["b a c","c a b e"]],
 [675,["d e b c f","f e a d c"],["d a c e f"]],
 [676,["a:2 e c d b f","c a e b f"],["a:1 c d b e f","a:2 e c b f"]],
 [677,["a e d f","c d b e f"],["a e f d"]],
 [678,["b a d c e"],["b a c e","b a c d e"]],
 [679,["a c d e f","b a e d f"],["a b d e f"]],
 [680,["a b:2 c d e f","c b e a d f"],["c b:2 e a d f"]],
 [681,["a d e c","e c b d"],["d a e c","a d c e"]],
 [682,["c e b d","e a d c"],["c e a d","e c d b"]],
 [683,["a b d c"],["a b c d","a b c"]],
 [684,["a:2 b c d e f","e c a:2 d b f"],["a:2 b c e f","b a:2 e c d f","a:2 b e c d f"]],
 [685,["a c d f","f c b e d"],["f c b d","f c b d e"]],
 [686,["b e c d f","a:2 b e c d f"],["a:2 b c d f","b a c d f"]],
 [687,["f c e b d","f a d c e"],["f c a e d","f c e d b"]],
 [688,["b c d e f","a:2 b c d e f"],["b a:2 c d e f"]],
 [689,["c a:2 d b","b a:2 c"],["b c a:2 d","a:1 b c d"]],
 [690,["b c d e","c f e b d"],["b f d e","a b c d e"]],
 [691,["b a c d e f","a b c d e f"],["a b c e f"]],
 [692,["b d c","c a b","a:1 d b c"],["b a c","a:1 b c","c a:1 d b"]],
 [693,["c a:2 d b f","f c e a b"],["a:2 c d b f","c a:2 b d f"]],
 [694,["b a d c f"],["b a c d f","b a c f"]],
 [695,["c b d e f","f e a c d"],["c a d e f","c d b e f"]],
 [696,["e f b:1 a:1 c d","c e f b:3 a:3 d","e f b:1 a:3 c d","e f b:3 a:1 c d"],["c e f b:1 a:1 d","f e a:3 b:3 d c"]]
];
test('every explanation has a winning case and an explicit counterexample',()=>{
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const last=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(last(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(last(path),-1,id+' '+path);
 }
});

function* permutations(plates){
 if(!plates.length){yield [];return;}
 for(const [i,id] of plates.entries())
  for(const tail of permutations(plates.filter((_,j)=>j!==i)))yield [id,...tail];
}
test('white margins and joint-rotation opportunities are mechanical constraints',()=>{
 const sheet=(id,path)=>replay(levelFor(id),decode(path));
 assert.equal(sheet(676,'a:1')[24],'B');
 assert.equal(levelFor(676).target.join('')[24],'.');
 assert.equal(sheet(690,'a')[15],'B');
 assert.equal(levelFor(690).target.join('')[15],'.');
 const last=levelFor(696);
 const counts={};
 for(const blue of [1,3])for(const ochre of [1,3]){
  counts[[blue,ochre]]=0;
  for(const ids of permutations(last.plates.map(p=>p.id))){
   const steps=ids.map(id=>({id,turn:id==='a'?blue:id==='b'?ochre:0}));
   if(won(last,steps)){
    counts[[blue,ochre]]++;
    if(ids[0]==='c')assert.deepEqual([blue,ochre],[3,3]);
   }
  }
 }
 assert.deepEqual(counts,{'1,1':14,'1,3':10,'3,1':10,'3,3':18});
});

test('a roof repair and the individual frame deadlines match the reviewed clues',()=>{
 const sheet=(id,path)=>replay(levelFor(id),decode(path));
 const ok=(id,path)=>won(levelFor(id),decode(path));
 assert.equal(sheet(684,'a')[8],'O');
 assert.equal(sheet(684,'a:2')[18],'O');
 assert.equal(levelFor(684).target.join('')[8],'B');
 assert.equal(levelFor(684).target.join('')[18],'B');
 assert.equal(sheet(684,'e c')[13],'K');
 assert.equal(sheet(684,'e c a:2')[13],'O');
 assert.ok(ok(684,'e c a:2 d b f'));
 assert.ok(!ok(684,'a:2 b e c d f'));
 assert.ok(ok(696,'e f b:1 c a:3 d'));
 assert.ok(ok(696,'e f b:3 d a:1 c'));
 assert.ok(!ok(696,'e f c b:1 a:3 d'));
 assert.ok(!ok(696,'e f d b:3 a:1 c'));
 assert.equal(sheet(696,'d e f b:1 a:1 c')[16],'B');
 assert.equal(levelFor(696).target.join('')[16],'K');
 assert.ok(ok(696,'f d e b:1 a:1 c'));
});
