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
const proof=fixture('twenty-first-campaign'), anchor=fixture('anchor-480');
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

test('480 preserved anchors and the next three groups result in 504 unique fixed orders',()=>{
  const prefix=levels.slice(0,504);
  assert.equal(prefix.length,504);
  assert.deepEqual(prefix.slice(0,480).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(480).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(60,63).map(c=>[c.definition.id,c.orders.length]),[
    ['river-crossing',8],['weavers-patterns',8],['photographers-negatives',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,504);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,504);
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

test('a downgrade to 480 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,480), current=levels.slice(0,504), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,481))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0482';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(482)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0481'],undefined);
  assert.notEqual(down.levelId,'IA-0482');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0482');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0482'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));





test('the chapter mixes compact breaks and decisions about spending the available tools',()=>{
 const groups=id=>{
  const order=row(id);
  assert.equal(order.status,'complete');
  return new Set(order.plans.map(p=>p.placements.map(v=>v.id).sort().join('|'))).size;
 };
 assert.deepEqual([482,486,494,502].map(i=>proof[i-481].minLayers),[3,3,3,3]);
 assert.equal(proof.filter(p=>p.minLayers===4).length,7);
 assert.equal(proof.filter(p=>p.minLayers===5).length,13);
 assert.deepEqual([482,486,490,494,498,502].map(i=>level(i).target.length),[4,4,4,4,4,4]);
 assert.deepEqual([481,485,486,488,489,492,494,498,502].map(groups),[1,2,2,2,1,1,2,2,2]);
});
const tested=[
  [481,["stone reed sand ring","crack ring plug sand reed","stone sand plug:2 ring reed"],["crack ring sand reed","crack ring sand plug reed"]],
  [482,["k a o","a k b o","k a edge o"],["a k o","a k b:2 o"]],
  [483,["sand water cap stone","sand step water pool stone cap"],["water sand stone cap","sand cap water stone"]],
  [484,["a gate b patch stake","a gate patch lake stake","b patch gate a stake"],["a gate patch b stake","a gate:3 b patch stake"]],
  [485,["walk wide float sand shim","walk float sand thin shim"],["walk float sand wide shim","walk float sand thin shim:2"]],
  [486,["a c b","b flat c","b a fix c"],["b a c","c flat b"]],
  [487,["w x bank k spare","w k bank spare t"],["w bank x k spare","bank w t k spare"]],
  [488,["b k o ch tip","k thin o ch tip"],["k b o ch tip","k thin o tip ch"]],
  [489,["loom b sh c","loom a b sh tap","c:2 loom a b sh tap"],["loom b c sh","loom a b tap sh"]],
  [490,["start loop pin top","pin loop top start"],["start pin top loop","start loop:2 pin top"]],
  [491,["base broad hook red spare","base hook small red spare","broad small:3 base hook red spare"],["base hook broad red spare","base hook small:3 red spare"]],
  [492,["weft needle back bar","needle weft res back bar"],["needle weft back bar","needle weft back res bar"]],
  [493,["b a lo c fix","a b tip lo c fix"],["a b lo tip fix","a b lo c tip fix"]],
  [494,["wide fin mark","fin mark narrow","fin wide stub mark"],["fin wide mark","mark fin narrow"]],
  [495,["a c d b e","c d t b e"],["c d a b e","c d b t e"]],
  [496,["base rip mark repair tag","repair tag a base mark"],["base mark repair rip tag","base rip mark tag repair"]],
  [497,["side b spark plate light","trim b light side spark","side trim:1 b spark plate light"],["b trim:1 spark plate light side","side trim:1 b spark light"]],
  [498,["o k shadow res","o fix:2 k shadow res","fix o k shadow"],["o k fix:2 shadow res","o fix:2 k shadow"]],
  [499,["stair a end b cap","cut:2 stair a end b cap"],["stair a cut:2 end b cap","stair b a cap end"]],
  [500,["strip wash web pin glint","strip web pin wet glint"],["strip web pin wash glint","strip web wet glint pin"]],
  [501,["zero scratch k shadow","glaze:2 spot scratch k shadow"],["spot glaze:2 scratch k shadow","spot k scratch shadow"]],
  [502,["frame glow shadow","shadow frame n","k:2 frame glow shadow"],["frame shadow glow","n frame shadow"]],
  [503,["dark slip paper res k","slip thin paper res k","thin:2 dark slip paper res k"],["slip thin:2 dark paper res k","thin:2 slip paper res k"]],
  [504,["a bed b seal film","patch a bed b seal film"],["a b bed seal film","a bed film b seal"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good){
  const moves=code(s);
  assert.equal(moves.findIndex((_,j)=>won(level(i),moves.slice(0,j+1))),moves.length-1,s);
 }
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('early contact sometimes changes the required inventory, not the sequence alone',()=>{
 assert.equal(canWin(481,'crack','ring','sand'),false);
 assert.equal(canWin(481,'crack','ring','plug','sand'),true);
 assert.equal(canWin(482,'a','k'),true);
 assert.equal(canWin(482,'a','k','o',mv('b',2)),false);
 assert.equal(canWin(485,'walk','float','sand'),true);
 assert.equal(canWin(485,'walk','float','sand','wide'),false);
 assert.equal(canWin(488,'k','thin'),true);
 assert.equal(canWin(488,'k','b'),false);
 assert.equal(canWin(492,'needle','weft'),true);
 assert.equal(canWin(492,'needle','weft','back'),false);
 assert.equal(canWin(498,mv('fix',2),'k','o'),true);
 assert.equal(canWin(498,'k',mv('fix',2),'o'),false);
});
test('conditional advice preserves an early knot, the second glint and two alternate spare uses',()=>{
 for(const [id,recipe,wrong,phrase] of [
  [489,'loom tap a b sh c','loom tap a b sh','только широкий уток'],
  [495,'c d t b e','c d b t e','синего поперечного узла и тёмной продольной нити'],
  [497,'side b spark plate light','side b spark light plate','«Кирпичный второй отблеск» может появиться раньше'],
  [498,'o fix:2 k shadow res','o fix:2 k shadow','«Кирпичную запасную искру» в 0°'],
  [498,'o fix:2 k shadow res','o k fix:2 shadow res','тёмную скрепку после неё'],
 ]){
  assert.equal(succeeds(id,recipe),true,recipe);
  const moves=code(wrong);
  assert.equal(moves.some((_,j)=>won(level(id),moves.slice(0,j+1))),false,wrong);
  assert.ok(level(id).note.includes(phrase),phrase);
 }
});
