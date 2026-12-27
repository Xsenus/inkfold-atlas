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
const proof=read('./fixtures/twenty-eighth-campaign.json');
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const levelFor=id=>catalog.get(idFor(id)).level;
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

test('the first 648 exact objects and manifest rows are unchanged',()=>{
 const first=levels.slice(0,672);
 assert.equal(H(first.slice(0,648)),'25e2b05107bb21a2714019343bc79c2a4af21897980faf33f3dbdf6db2d5e6b6');
 assert.equal(H(manifest.slice(0,648)),'801ae929b7b636599c5a0dbe9254faf2c23aa95df8da99dc51d873d6592aa29b');
 assert.deepEqual(first.slice(648).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+649));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,672);
 assert.deepEqual(catalog.chapters.slice(81,84).map(c=>[c.definition.id,c.orders.length]),[
  ['lamplighter',8],['courtyard-games',8],['toy-repair',8],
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
 [649,["a b:2 c","a c b:2 d"],["a c b:2","a c b d"]],
 [650,["b a d c"],["b a c","b a c d"]],
 [651,["a:2 c d b","a e c b"],["c a:2 d b","a:2 c b d"]],
 [652,["a d b e","c e:2 a b"],["c a e:2 b","c e:2 b"]],
 [653,["c d b","a b c"],["b d c","c a b"]],
 [654,["e b f c","f b d e"],["a d f","f b e d"]],
 [655,["a:2 b e c d f","a:2 b c d e f"],["a:2 b c d f","a:2 b c d f e"]],
 [656,["c a b f e d","f e d c a b:2","c a f e d:2 b:2"],["c a b f e d:2","c a f e b:2 d:2"]],
 [657,["c e b d","a e d"],["b c d","e b c d"]],
 [658,["a d b e","b e a c","d e b a c"],["b a d e","d b a e"]],
 [659,["a:2 b c d f","f e d b c"],["b a:2 c d f","a:2 b c f"]],
 [660,["a c e f","d b e f","d e b f"],["d a e f","a d e f","d e f b"]],
 [661,["f e a d b","a c d e f"],["a d c e f","f a c d e"]],
 [662,["d a c e f","a c d f"],["d a c f","d a c f e"]],
 [663,["f b a:2 d c","f d c b a"],["d a:2 c f b","a c d b f"]],
 [664,["b d c e f","a:2 f e b d c"],["b a:2 d c e f","d b c e f"]],
 [665,["e b c d","e a d"],["e b d","e b d c"]],
 [666,["b c a","a d b","e a b"],["a e b","b e a"]],
 [667,["a:2 c d e b","d c a b"],["a:2 c d b","c a:2 d e b"]],
 [668,["f c e b d","f a e d"],["f c e d b","f e c b d"]],
 [669,["c a:2 e b d","a:2 b c d"],["c a:2 b d","c a:2 b d e"]],
 [670,["a d b f c e","d f a e"],["a d f b c e","a d b c f e"]],
 [671,["b a f d e","f a d c e"],["a b d e f","f a d e c"]],
 [672,["e c f b a d","c f b:2 e a d"],["e c f b:2 a d","c f b:2 e a"]]
];
test('first matches and counterexamples are verified for all 24 authored decisions',()=>{
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const first=path=>{const ms=decode(path);return ms.findIndex((c,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(first(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(first(path),-1,id+' '+path);
 }
});

function* permutations(items){
 if(!items.length){yield [];return;}
 for(const [i,item] of items.entries())
  for(const suffix of permutations(items.filter((_,j)=>j!==i)))yield [item,...suffix];
}

test('joint angles and late-repair guards are checked over every candidate order',()=>{
 const lantern=levelFor(656), counts={};
 for(const lamp of [0,2])for(const shade of [0,2]){
  counts[[lamp,shade]]=0;
  for(const order of permutations(lantern.plates.map(p=>p.id))){
   const ms=order.map(id=>({id,turn:id==='b'?lamp:id==='d'?shade:0}));
   if(won(lantern,ms))counts[[lamp,shade]]++;
  }
 }
 assert.deepEqual(counts,{'0,0':10,'0,2':0,'2,0':20,'2,2':10});
 const cube=levelFor(670);
 const repairs=[...permutations(['d','f','b','c','e'])].map(order=>['a',...order])
   .filter(order=>won(cube,order.map(id=>({id,turn:0}))));
 assert.ok(repairs.length>0);
 assert.ok(repairs.every(steps=>steps.indexOf('d')<steps.indexOf('b') &&
   steps.indexOf('b')<steps.indexOf('f') && steps.indexOf('f')<steps.indexOf('c')));
});

test('the four reviewed clues name the proper plate and conceal the correct fault',()=>{
 const valid=(id,path)=>won(levelFor(id),decode(path));
 const sheet=(id,path)=>replay(levelFor(id),decode(path));
 assert.ok(valid(660,'d e b f'));
 assert.ok(!valid(660,'d e f b'));
 assert.equal(sheet(660,'d e f b')[21],'B');
 assert.equal(levelFor(660).target.join('')[21],'K');
 assert.equal(levelFor(660).plates.find(p=>p.id==='f').title,'Тёмный нижний угол');
 assert.ok(valid(664,'a:2 f e b d c'));
 assert.ok(!valid(664,'b a:2 d c e f'));
 assert.equal(sheet(664,'a:2')[16],'O');
 assert.equal(sheet(664,'a:2')[13],'O');
 assert.ok(valid(666,'e a b'));
 assert.ok(valid(666,'e b a'));
 assert.ok(!valid(666,'a e b'));
 assert.ok(!valid(666,'b e a'));
 assert.ok(valid(672,'c f b:2 e a d'));
 assert.equal(sheet(672,'b:2')[16],'B');
 assert.equal(sheet(672,'b:2')[13],'B');
 assert.equal(sheet(672,'b:2 e')[16],'O');
 assert.equal(sheet(672,'b:2 e')[13],'O');
});
