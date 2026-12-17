import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {profile} from '../scripts/decision-profile.mjs';
import {minimum} from './campaign-proof.mjs';

const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const proof=fixture('twenty-fourth-campaign'), anchor=fixture('anchor-552');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...a)=>a.map(m=>typeof m==='string'?mv(m):m);
const row=i=>profile(level(i),40_000,{sequences:true});
function canWin(i,...prefix){
  const l=level(i);
  function visit(moves){
    if(won(l,moves))return true;
    const used=new Set(moves.map(m=>m.id));
    return l.plates.some(p=>!used.has(p.id)&&p.turns.some(t=>visit([...moves,mv(p.id,t)])));
  }
  return visit(path(...prefix));
}

test('552 preserved anchors and the next three groups result in 576 unique fixed orders',()=>{
  const prefix=levels.slice(0,576);
  assert.equal(prefix.length,576);
  assert.deepEqual(prefix.slice(0,552).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(552).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(69,72).map(c=>[c.definition.id,c.orders.length]),[
    ['wind-kites',8],['chalk-gym',8],['lift-diagrams',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,576);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,576);
});
for(const p of proof)test(p.id+' independent shortest order, engine replay and false near miss',()=>{
  const l=catalog.get(p.id).level;
  assert.ok(won(l,p.recipe));
  assert.equal(referencePaint(l,p.recipe),l.target.join(''));
  assert.equal(won(l,p.nearMiss),false);
  assert.equal(replay(l,p.nearMiss).join(''),referencePaint(l,p.nearMiss));
  const tray=l.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(l,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(l),[p.minLayers,p.distinctMinimumRecipes]);
});

test('a downgrade to 552 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,552), current=levels.slice(0,576), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,553))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0554';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(554)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0553'],undefined);
  assert.notEqual(down.levelId,'IA-0554');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0554');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0554'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));

test('six compact breaks, ten mid-length paths and eight more involved reconstructions have verified minima',()=>{
 assert.deepEqual([3,4,5,6].map(n=>proof.filter(p=>p.minLayers===n).length),[6,10,6,2]);
 assert.deepEqual([553,557,561,565,569,573].map(i=>proof[i-553].minLayers),[3,3,3,3,3,3]);
 assert.deepEqual([553,557,561,565,569,573].map(i=>level(i).target.length),[4,3,4,3,4,3]);
 for(const i of [553,555,557,558,561,562,566,567,569,570,571,572,573,574,575]){
  const order=row(i);
  assert.equal(order.status,'complete');
  assert.ok(new Set(order.plans.map(p=>p.placements.map(v=>v.id).sort().join('|'))).size>1,i);
 }
 for(const i of [560,576]){
  const l=level(i);
  assert.equal(l.plates.length,6);
  assert.equal(proof[i-553].minLayers,l.plates.length);
 }
});
const tested=[
  [553,["a b c","c e b","b c a d","e b a c"], ["b c a","b c a d:2","b c e"]],
  [554,["a b c d","f a e c d","a e c f d"],["a e c d f","a c b d","e a c f d"]],
  [555,["b a c d","e b c d","f:2 a b c d"],["b e c d","a b d c","a b c f:2 d"]],
  [556,["d b a c e","a c b f d e","c a b f d e"], ["a c b d e","a c b d e f","c a b d e"]],
  [557,["a n b","b g a","g n b"],["b n a","a n:2 b","a b"]],
  [558,["a b c d","b c e d","a c b f d"],["a c b d","a c b d f","b c d e"]],
  [559,["a b d c e","a c b f d e"],["a c b d e","a c b d e f","b a c d e"]],
  [560,["a b c d e f","b c d a f e"],["a c b d e f","a b c d e","a f b c d e"]],
  [561,["a d c","b a c","a b e c"],["a b c","d c a","a c d"]],
  [562,["b a d c","b c e d f","e d c b"],["b c e d","b c a d","d e c b"]],
  [563,["b a c d","a c b f d","e:2 b a c d"],["a c b d","a b d c","a b c e:2 d"]],
  [564,["b a c e d","f b a c e d"],["b a d c e","b a c f e","b c a d e"]],
  [565,["a b c","a c b","c a e b","b a d c"],["b c a d e","b c a e d","b a d:2 c","c a e:2 b"]],
  [566,["a b c d","a f c d","b d e c","f e d c"],["c b d e","b d c e","f c d a"]],
  [567,["b a c e d","a b e f d","b a f e d"],["a b e c d","a b d f e","a f b d e"]],
  [568,["b a d c e","b c a f d e"],["b c a d e","b c a d e f","b a c e d"]],
  [569,["a b c","d c b","e d c","a e d c"],["a e c","e a c","c d e"]],
  [570,["a b c d","d b e a","a b d e f"],["d b c a","a b d e","b e a"]],
  [571,["a b c d","b c d e","f:2 b d a c"],["b c d a","c b d e","b d e f:2"]],
  [572,["a b c d","a c d e","a d b c f"], ["a d b c","a c d b f","b a d c"]],
  [573,["a b c","c d:2 b","b d c"],["b c d","b d:2 c","c b d:2"]],
  [574,["a b c d","b c e d f","e d b c"],["b c e d","b c d a","b c a d f"]],
  [575,["a b c d e","a c d f e","b d a e c"],["a c d b e","a b c e d","b e d a c"]],
  [576,["a b c d e f","b a c e f d"],["a b c d e","a b f c d e","a c b d e f"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good){
  const moves=code(s);
  assert.equal(moves.findIndex((_,j)=>won(level(i),moves.slice(0,j+1))),moves.length-1,s);
 }
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('the rescue is available only while the plate of the right colour remains unused',()=>{
 assert.equal(canWin(553,'b','c','a'),true);
 assert.equal(canWin(553,'b','c','a',mv('d',2)),false);
 assert.equal(canWin(557,'b'),true);
 assert.equal(canWin(557,'b','n'),false);
 assert.equal(canWin(557,mv('n',2)),false);
 assert.equal(canWin(561,'a','b'),true);
 assert.equal(canWin(561,'a','c','b'),false);
 assert.equal(canWin(565,'c','a'),true);
 assert.equal(canWin(565,'b','a'),true);
 assert.equal(canWin(565,'b','c','a'),false);
 assert.equal(canWin(569,'a','e'),true);
 assert.equal(canWin(569,'a','e','c'),false);
 assert.equal(canWin(569,'c'),false);
 assert.equal(canWin(570,'a','b','d','e'),true);
 assert.equal(canWin(570,'a','b','d','e',mv('f',2)),false);
 assert.equal(canWin(575,'a','c','d'),true);
 assert.equal(canWin(575,'a','c','d','b'),false);
});
test('same-looking mistakes differ by the actual affected cells and permits both final-layer orders',()=>{
 const at=(id,moves,i)=>replay(level(id),code(moves))[i];
 assert.equal(at(553,'b c a',0),'O');
 assert.equal(at(553,'b c a d',0),'K');
 assert.equal(at(553,'b c a d:2',15),'K');
 assert.equal(level(553).target.join('')[15],'.');
 assert.equal(at(557,'n:2',7),'O');
 assert.equal(level(557).target.join('')[7],'.');
 assert.deepEqual([11,17].map(i=>at(570,'d b c a',i)),['B','B']);
 assert.deepEqual([11,17].map(i=>at(570,'d b e a',i)),['O','O']);
 assert.equal(at(570,'a b d e',9),'B');
 assert.equal(at(570,'a b d e f',9),'K');
 assert.equal(at(565,'b c a d e',0),'O');
 assert.equal(at(565,'b c a e d',3),'B');
 assert.equal(at(569,'a e c',3),'O');
 assert.equal(at(569,'e a c',9),'K');
 assert.ok(succeeds(569,'a e d c'));
 assert.ok(succeeds(563,'a c b d f'));
 assert.equal(succeeds(563,'a c b d'),false);
 assert.deepEqual([4,16].map(i=>at(572,'a d b c',i)),['K','K']);
 assert.deepEqual([4,16].map(i=>at(572,'a d b c f',i)),['O','O']);
 assert.equal(at(572,'a c d b f',0),'K');
 assert.equal(level(572).target.join('')[0],'B');
 assert.ok(succeeds(573,'b c d:2 e'));
 assert.equal(succeeds(573,'b c d:2'),false);
 assert.ok(succeeds(576,'a b c d e f'));
 assert.ok(succeeds(576,'a b c e f d'));
});

test('IA-0562 and IA-0569 also allow the repaired routes described by the hints',()=>{
 assert.ok(succeeds(562,'b c e f d'));
 assert.ok(succeeds(562,'b c e d f'));
 assert.equal(succeeds(562,'b c e d'),false);
 assert.equal(replay(level(562),code('b c e d'))[4],'O');
 assert.equal(level(562).target.join('')[4],'B');
 assert.ok(succeeds(569,'e d c'));
 assert.ok(succeeds(569,'e a b c'));
 assert.ok(succeeds(569,'e a c b'));
 assert.equal(replay(level(569),code('a e b c'))[3],'O');
 assert.equal(level(569).target.join('')[3],'K');
 assert.equal(replay(level(569),code('e a c'))[9],'K');
 assert.equal(level(569).target.join('')[9],'O');
});
