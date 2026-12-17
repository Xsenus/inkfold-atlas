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
import {decisiveProfile} from '../scripts/decisive-profile.mjs';
import {minimum} from './campaign-proof.mjs';

const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const proof=fixture('thirteenth-campaign'), anchor=fixture('anchor-288');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...a)=>a.map(m=>typeof m==='string'?mv(m):m);
const win=(i,...a)=>won(level(i),path(...a));
const row=i=>profile(level(i),40_000,{sequences:true});
const projected=i=>decisiveProfile(level(i),row(i));
function canWin(i,...prefix){
  const l=level(i);
  function visit(moves){
    if(won(l,moves))return true;
    const used=new Set(moves.map(m=>m.id));
    return l.plates.some(p=>!used.has(p.id)&&p.turns.some(t=>visit([...moves,mv(p.id,t)])));
  }
  return visit(path(...prefix));
}

test('288 preserved anchors and the next three groups result in 312 unique fixed orders',()=>{
  const prefix=levels.slice(0,312);
  assert.equal(prefix.length,312);
  assert.deepEqual(prefix.slice(0,288).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(288).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(36,39).map(c=>[c.definition.id,c.orders.length]),[
    ['letterpress-post',8],['four-part-boxes',8],['shopfront-signs',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,312);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,312);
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

test('a downgrade to 288 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,288), current=levels.slice(0,312), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,289))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0290';
  s.moves=solve(level(290)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0289'],undefined);
  assert.notEqual(down.levelId,'IA-0290');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0290');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0290'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));
const proves=(i,positives,negatives)=>{
  for(const s of positives)assert.equal(succeeds(i,s),true,s);
  for(const s of negatives)assert.equal(succeeds(i,s),false,s);
};

test('all eight packing-table orders use four plates, with short rests',()=>{
  assert.ok(levels.slice(296,304).every(l=>l.plates.length===4&&l.target.length===4));
  assert.deepEqual(proof.slice(8,16).map(p=>p.minLayers),[4,4,2,4,4,4,2,4]);
  assert.ok(new Set(proof.slice(8,16).map(p=>p.distinctMinimumRecipes)).size>=4);
});
for(const [i,lesson,passes,misses] of [
  [289,"an early blue seal needs a late reserve before the border",["flap seal mark edge","seal flap pin mark edge"],["seal flap mark pin edge","seal flap pin:2 mark edge","seal flap mark edge"]],
  [290,"the standing plate moves the deadline from an orange print to a dark edge",["top post low footer","low top post footer","top post:2 low footer"],["top low post:2 footer","top post:2 footer low"]],
  [291,"a small spare cannot replace the full correct ink after a late mistake",["line right","wrong line right","line wrong right"],["line wrong cover","line right wrong cover"]],
  [292,"a wrong turn leaves a color error no available tool can repair",["track line dot corner earth"],["track:1 line dot corner earth","track line dot:2 corner earth","dot track line corner earth"]],
  [293,"the same repair restores both faults under either color order",["b o cap side","o b cap side","cap b o restore side","cap o b restore side"],["cap b o restore:2 side","cap b o side"]],
  [294,"wide inks form a cycle resolved by choosing a narrow print or repairing a lost color",["b-wide o-wide k-thin","o-wide k-wide b-thin","k-wide b-wide o-thin","b-wide o-wide k-wide b-thin"],["b-wide o-wide k-wide","b-wide o-wide k-wide k-thin"]],
  [295,"the second valid turn needs one more late cover",["handle rim bottom tag foot","bottom handle rim tag foot","handle:2 rim bottom tag foot"],["bottom handle:2 rim tag foot","rim handle:2 bottom tag foot"]],
  [296,"the last angle can restore a late row or stamp but not both",["k b row stamp end code","k b stamp end row code","k b row end stamp code:2"],["b k row stamp end code","k b stamp end row code:2","k b row end stamp code","k b end row stamp code:2"]],
  [298,"the dark turn changes whether the flap can remain already laid",["seal dark flap patch","seal flap dark:2 patch","seal dark:2 flap patch"],["seal flap dark patch","seal flap patch dark:2","dark seal flap patch"]],
  [301,"one turn forces a strict chain while the other can follow two covers",["turn o fix b","o fix turn b","turn:2 o fix b"],["o turn:2 fix b","turn:2 o b fix","o fix turn:2 b"]],
  [302,"the paired angles match but change which blue pen needs a dark predecessor",["base flag o line","flag:2 o base line:2","base line:2 flag:2 o"],["base flag o line:2","base flag:2 o line","line:2 base flag:2 o","flag base o line"]],
  [303,"repairing the incomplete trial needs both later actions",["n k","k n","trial k spot","trial spot k"],["k trial spot","trial k spot:2"]],
  [305,"standard and narrow rails choose different final deadlines",["b dark o stand","b o fix stand","b stand dark o"],["b stand fix o","b o dark stand","b fix o"]],
  [307,"the four lights admit three distinct two-piece covers, but an exterior print cannot be erased",["leg:1 row","key other","key row"],["leg row","key:2 row","leg:1 other"]],
  [310,"late optional proof needs the blue paint unspent",["b k","k b","o b k","k o dot b","k o b dot"],["b o k dot","k b o dot","k o b dot:2"]],
  [312,"the final blue trace is free but both earlier color prerequisites remain",["a k b o mark end","a k o b end mark","a end k b o mark"],["a b k o mark end","a k b mark o end"]]
])test('IA-'+String(i).padStart(4,'0')+' '+lesson,()=>proves(i,passes,misses));

test('selected wrong prefixes are irreparable even with every unspent plate',()=>{
  assert.equal(canWin(291,'line','right','wrong'),false);
  assert.equal(canWin(292,mv('track',1)),false);
  assert.equal(canWin(303,'k','trial'),false);
  assert.equal(canWin(310,'b','o'),false);
  assert.equal(canWin(310,'k','b','o'),false);
});

test('a single reserved shape cannot restore both late IA-0296 errors or substitute for a spent stencil',()=>{
  assert.equal(canWin(296,'k','b','end','row','stamp'),false);
  assert.notEqual(projected(296).key,projected(97).key);
});

test('paired flags have genuinely different constraints from paired letters or equal-role opposites',()=>{
  assert.notEqual(projected(302).key,projected(111).key);
  assert.notEqual(projected(302).key,projected(286).key);
});

test('IA-0297 the 180-degree label can follow the clip but still needs two fresh blue stamps',()=>{
  proves(297,['o k b end','k o:2 b end','o:2 k b end'],
    ['k o b end','k b o:2 end','k end o:2 b']);
});
test('IA-0309 the extra dark mark selects differently between the available covers',()=>{
  proves(309,['o k b end','o end k b','o b k:2 end'],
    ['o b k end','o end b k:2','k:2 o b end']);
});

test('IA-0294 two versus one missing colors after all three wide overlaps',()=>{
  const spent=['b-wide','o-wide','k-wide'];
  const l=level(294), want=l.target.join('');
  const repairs={B:'b-thin',O:'o-thin',K:'k-thin'};
  const counts=[];
  for(const a of spent)for(const b of spent.filter(id=>id!==a)){
    const c=spent.find(id=>id!==a&&id!==b);
    const early=code([a,b,c].join(' '));
    assert.equal(won(l,early),false);
    const missing=[...new Set(replay(l,early).flatMap((paint,i)=>paint!==want[i]?[want[i]]:[]))];
    counts.push(missing.length);
    assert.ok(won(l,[...early,...missing.map(ink=>mv(repairs[ink]))]));
    for(const ink of missing)assert.equal(won(l,[...early,...missing.filter(x=>x!==ink).map(x=>mv(repairs[x]))]),false);
  }
  assert.deepEqual(counts.sort(),[1,1,1,2,2,2]);
});

test('IA-0304 the 180 degree arc must precede the base, unlike 0 degrees',()=>{
  proves(304,['base red blue end','red base blue end','red:2 base blue end'],
    ['base red:2 blue end','red:2 blue base end','base red end blue']);
  assert.notEqual(projected(304).key,projected(19).key);
});

test('IA-0307 an exterior tile has no available repair; the six solutions are three sets and two orders',()=>{
  assert.equal(proof[307-289].distinctMinimumRecipes,6);
  assert.equal(canWin(307,'leg'),false);
  assert.equal(canWin(307,mv('key',2)),false);
  assert.notEqual(projected(307).key,projected(173).key);
});
