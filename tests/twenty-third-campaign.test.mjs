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
const proof=fixture('twenty-third-campaign'), anchor=fixture('anchor-528');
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

test('528 preserved anchors and the next three groups result in 552 unique fixed orders',()=>{
  const prefix=levels.slice(0,552);
  assert.equal(prefix.length,552);
  assert.deepEqual(prefix.slice(0,528).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(528).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(66,69).map(c=>[c.definition.id,c.orders.length]),[
    ['rain-umbrellas',8],['folded-paper',8],['kiosk-windows',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,552);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,552);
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

test('a downgrade to 528 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,528), current=levels.slice(0,552), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,529))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0530';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(530)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0529'],undefined);
  assert.notEqual(down.levelId,'IA-0530');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0530');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0530'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));







test('six compact breaks, ten mid-length paths and eight longer reconstructions have verified minima',()=>{
 assert.deepEqual([3,4,5].map(n=>proof.filter(p=>p.minLayers===n).length),[6,10,8]);
 assert.deepEqual([529,533,537,541,545,549].map(i=>proof[i-529].minLayers),[3,3,3,3,3,3]);
 assert.deepEqual([529,533,537,541,545,549].map(i=>level(i).target.length),[4,3,4,3,4,4]);
 for(const i of [530,533,534,536,538,543,545,546,548,549,550,551,552]){
  const order=row(i);
  assert.equal(order.status,'complete');
  assert.ok(new Set(order.plans.map(p=>p.placements.map(v=>v.id).sort().join('|'))).size>1,i);
 }
});
const tested=[
  [529,["can b k","b can bead k","bead:2 can b k"],["b can k","b can bead:2 k","can k b"]],
  [530,["wide o rain cap","o thin rain cap","dot:1 o thin rain cap"],["o wide rain cap","thin rain o cap","o thin cap rain"]],
  [531,["a b d c","a c b alt d","seal:2 a b d c"],["a c b d","a d c b","a b c seal:2 d"]],
  [532,["a b c d e","a c b f d e","b a c e d"],["a c b d e","a c b d f e","a b d e c"]],
  [533,["a b c","b c d","d:2 a b c"],["b c d:2","b a c","a c b"]],
  [534,["a d c b","b n d c","e:2 a d c b"],["b a c d","b c n d","a b n d"]],
  [535,["a b c d e","b c a d f e","a b c f:2 d e"],["b c a d e","b c a d f:2 e","a b e c d"]],
  [536,["a b c d e","b c f d e","f d b e c"],["b c a d e","b c d e f","b c d e"]],
  [537,["b a c","a b:2 c","a b d c","c b:2 e a"],["a b c","c b:2 a","a c b d e","a c b:2 d e"]],
  [538,["a b c d","b c e d","e b d c"],["b c a d","b c d e","b d a c f"]],
  [539,["b d a c","a d b f c","a b d f c"],["b d c a","a d b c f","a d b c"]],
  [540,["b e a d c","a c b f d e","a b c d e"],["a c b d e","a c b e d","b a c d f"]],
  [541,["base o b","base o:2 b n","o:2 base n b"],["base o:1 n b","base o:2 b","b base o"]],
  [542,["a b c d","b c a f d","b a e c d"],["b c a d","b c a d f","a b d c"]],
  [543,["a b c d e","a c d e f","f a d c e"],["a c e d f","a b e c d","a c d e b"]],
  [544,["b a d c e","a c b f d e","a b c d e"],["a c b d e","a c b d e f","a b e d c"]],
  [545,["a c b","b d c","d e:2 c b"],["b a c","b c d","d b"]],
  [546,["a b c d","b c e d","f e c d b"],["b c a d","b c d e","b a d c"]],
  [547,["a b c d","a d c b","a c f b d"],["b a c d","a f c e d","a c:2 d b"]],
  [548,["a b c d","b e c d","a c b f d"],["a c b d","a b d c","e b d c"]],
  [549,["a b c","b d c","d e b c"],["b a c","c b d","b c d"]],
  [550,["b d a c","b c d e","e f b c d"],["b d c a","c b a d","b c d a"]],
  [551,["curtain counter gate ledge tab","curtain counter gate tab spare","counter curtain gate spare tab"],["curtain counter gate tab ledge","curtain counter tab gate spare","curtain counter gate tab"]],
  [552,["a b c d e","b e c a d","b e f a d"],["a b e c d","a b d f e","b c e d a"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good){
  const moves=code(s);
  assert.equal(moves.findIndex((_,j)=>won(level(i),moves.slice(0,j+1))),moves.length-1,s);
 }
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('each correction depends on a real unspent plate and can be lost independently of the shortest solution',()=>{
 assert.equal(canWin(529,'b','can'),true);
 assert.equal(canWin(529,'b','can',mv('bead',2)),false);
 assert.equal(canWin(535,'b','c','a'),true);
 assert.equal(canWin(535,'b','c',mv('f',2),'a'),false);
 assert.equal(canWin(537,'a','b'),true);
 assert.equal(canWin(537,'c',mv('b',2)),true);
 assert.equal(canWin(537,'a','c','b'),false);
 assert.equal(canWin(537,'a','c',mv('b',2)),false);
 assert.equal(canWin(539,'a','d','b'),true);
 assert.equal(canWin(539,'a','d','b','c'),false);
 assert.equal(canWin(541,'base',mv('o',2)),true);
 assert.equal(canWin(541,'base',mv('o',1)),false);
 assert.equal(canWin(552,'a','b','e','c'),false);
 assert.equal(canWin(552,'b','e','c'),true);
});
test('the two paper folds paint different cells and the quill has a true late recovery',()=>{
 const l=level(537);
 const at=(moves,i)=>replay(l,code(moves))[i];
 assert.equal(at('a b',5),'K');
 assert.equal(at('a b d',5),'B');
 assert.equal(at('c b:2',10),'K');
 assert.equal(at('c b:2 e',10),'O');
 const quill=level(539);
 assert.deepEqual([1,8,13].map(i=>replay(quill,code('a d b'))[i]),['O','O','O']);
 assert.deepEqual([1,8,13].map(i=>replay(quill,code('a d b f'))[i]),['B','B','B']);
 assert.equal(replay(quill,code('a d b f'))[17],'B');
 assert.equal(replay(quill,code('a d b f c'))[17],'K');
});
test('the short-route hints leave the alternate forms, legal fix and free orders available',()=>{
 for(const [id,recipe] of [
  [530,'wide o rain cap'],[530,'o thin rain cap'],
  [545,'b a e:2 c'],
  [547,'a d c b'],[547,'a b d c'],[547,'e f a d c b'],
  [550,'b c d e']
 ]){
  const moves=code(recipe);
  assert.equal(moves.findIndex((_,j)=>won(level(id),moves.slice(0,j+1))),moves.length-1,recipe);
 }
 for(const [id,recipe] of [
  [545,'b a c'],[545,'b a e c'],
  [547,'a b d f c'],[550,'b d c a']
 ]){
  const moves=code(recipe);
  assert.equal(moves.some((_,j)=>won(level(id),moves.slice(0,j+1))),false,recipe);
 }
 assert.ok(level(530).note.includes('Любое выбранное ребро'));
 assert.ok(level(545).note.includes('В пути из трёх ходов'));
 assert.ok(level(547).note.includes('широкий ценник'));
 assert.ok(level(550).brief.includes('возьмите короткую дверцу'));
});
