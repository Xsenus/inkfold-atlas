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
const proof=read('./fixtures/twenty-seventh-campaign.json');
const H=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const idFor=id=>'IA-'+String(id).padStart(4,'0');
const levelFor=id=>catalog.get(idFor(id)).level;
const decode=path=>path.split(' ').map(step=>{const [id,turn='0']=step.split(':');return {id,turn:Number(turn)};});

test('the exact 624 reviewed objects and manifest rows do not change',()=>{
 const first=levels.slice(0,648);
 assert.equal(H(first.slice(0,624)),'13a8f0c0bcf9cad973427cd2f3793ae1c6fa49677d964068de4256e23a775e74');
 assert.equal(H(manifest.slice(0,624)),'f856860ec6ab7533b3c87d438f8a6f95776a5dcbcd71beac8e5885fa92f75cb9');
 assert.deepEqual(first.slice(624).map(l=>l.id),proof.map((l,i)=>{assert.equal(l.id,idFor(i+625));return l.id;}));
 assert.equal(new Set(first.map(l=>canonical({...l,plates:[]}))).size,648);
 assert.deepEqual(catalog.chapters.slice(78,81).map(c=>[c.definition.id,c.orders.length]),[
  ['bell-casting',8],['rope-craft',8],['dig-catalogue',8],
 ]);
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[7,11,4,2]);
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
 [625,['j h l b'],['j h b']],
 [626,['p u g l'],['p u l','p g u l']],
 [627,['r a p s','l a p s:2'],['a p s:2 l','a p s r']],
 [628,['b a:2 c','b c a:2 r'],['b c a:2','b a c']],
 [629,['k b o r p'],['k b o p']],
 [630,['k s p g','k p q s g'],['k s o g']],
 [631,['p:2 a b r k t'],['a p:2 b r k t','p:2 a b k t']],
 [632,['p b q a f'],['p b a q f']],
 [633,['d e a b','e d b a'],['d a b','d a b e']],
 [634,['c:1 d a b','d a e b'],['c:1 a d b','d a b e']],
 [635,['e c a d'],['d c a e']],
 [636,['b c a e','a d b e'],['b c a d','c a d b']],
 [637,['a b c:2 d f','b c a e f','a b d e f'],['a b f c:2 d']],
 [638,['c b e f','a d e f'],['a e d f','c a e f']],
 [639,['e a f b g','e a f g b'],['a e f b g']],
 [640,['c f:2 a d e g','f:2 d c a e g'],['a c d f:2 e g']],
 [641,['p:2 b a','b p:2 r a'],['b p:2 a','b p:2 a r']],
 [642,['b c:2 a d','b c e a'],['b a c:2 d','b c:1 e a d']],
 [643,['a e c d f','b a e c f d'],['a e c d','b a c d f']],
 [644,['b d c e','b d e c'],['d b c e']],
 [645,['f c e d a','b d a e f'],['a b d e f']],
 [646,['a d e g f'],['a d e f','a e d g f']],
 [647,['a:2 d b f g','a d b f g'],['d a b f g']],
 [648,['a e g b:2 f h','b a e g f h'],['a e g b f h','a e g f b:2 h']],
];
test('full sequences and counterexamples exercise the decisions in all 24 orders',()=>{
 for(const [id,good,bad] of cases){
  const level=levelFor(id);
  const first=path=>{const ms=decode(path);return ms.findIndex((_,i)=>won(level,ms.slice(0,i+1)));};
  for(const path of good)assert.equal(first(path),decode(path).length-1,id+' '+path);
  for(const path of bad)assert.equal(first(path),-1,id+' '+path);
 }
});

test('matching path counts do not conceal differing recovery skills',()=>{
 const sheet=(id,path)=>replay(levelFor(id),decode(path));
 assert.equal(sheet(628,'b c a:2')[15],'K');
 assert.equal(sheet(628,'b c a:2 r')[15],'B');
 assert.equal(sheet(641,'b p:2 a')[24],'O');
 assert.equal(sheet(641,'b p:2 a r')[0],'B');
 assert.equal(sheet(641,'b p:2 r a')[0],'K');
 assert.equal(sheet(642,'c:1')[8],'B');
 assert.equal(levelFor(642).target.join('')[8],'.');
});

test('reviewed hints distinguish an essential mark, the untouched end and the shared repair',()=>{
 const sheet=(id,path)=>replay(levelFor(id),decode(path));
 const valid=(id,path)=>won(levelFor(id),decode(path));
 assert.ok(valid(631,'a p b k t'));
 assert.ok(valid(631,'p:2 a b r k t'));
 assert.equal(levelFor(631).target.join('')[12],'O');
 assert.equal(sheet(631,'a b r k t')[12],'.');
 assert.ok(!valid(631,'a b r k t'));
 assert.ok(valid(635,'e a c d'));
 assert.equal(sheet(635,'e a')[1],'B');
 assert.equal(sheet(635,'e a')[2],'O');
 assert.ok(valid(638,'a c e f'));
 assert.ok(valid(638,'a d e f'));
 assert.equal(sheet(638,'a e d f')[6],'K');
 assert.equal(levelFor(638).target.join('')[6],'B');
 assert.ok(!valid(638,'a e d f'));
});
