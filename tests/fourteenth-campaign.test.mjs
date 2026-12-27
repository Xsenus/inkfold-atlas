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
const proof=fixture('fourteenth-campaign'), anchor=fixture('anchor-312');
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

test('312 preserved anchors and the next three groups result in 336 unique fixed orders',()=>{
  const prefix=levels.slice(0,336);
  assert.equal(prefix.length,336);
  assert.deepEqual(prefix.slice(0,312).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(312).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(39,42).map(c=>[c.definition.id,c.orders.length]),[
    ['cartographers-desk',8],['museum-labels',8],['roof-engravings',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,336);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,336);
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

test('a downgrade to 312 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,312), current=levels.slice(0,336), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,313))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0314';
  s.moves=solve(level(314)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0313'],undefined);
  assert.notEqual(down.levelId,'IA-0314');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0314');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0314'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));
const proves=(i,positives,negatives)=>{
  for(const s of positives)assert.equal(succeeds(i,s),true,s);
  for(const s of negatives)assert.equal(succeeds(i,s),false,s);
};

test('shorter rests are interleaved with full portraits without capping every order at one rhythm',()=>{
 assert.deepEqual([315,319,323].map(i=>proof[i-313].minLayers),[2,2,2]);
 assert.ok([314,318,320,328].every(i=>proof[i-313].minLayers>=4));
 assert.equal(proof[336-313].minLayers,6);
});
for(const [i,lesson,passes,misses] of [
  [313,"the orange edge deadline changes, but the original grid precedes either arrow angle",["wax draft arrow edge shine","wax draft edge arrow:2 shine"],["wax draft edge arrow shine","wax draft edge shine arrow:2"]],
  [314,"the matching scale and verification directions determine which broad plate can cover the two neighboring cells",["coast bend check:2 depth scale:2", "scale depth bend coast check", "bend coast depth scale:2 check"],["scale depth bend coast check:2", "coast bend depth check:2 scale:2", "coast bend scale:2 depth check"]],
  [315,"a rotated contour or two separate points fill the same missing spots",["a b:2","b:2 a","q a p"],["a b","a p","a q"]],
  [316,"the two angles of an already late arrow demand different rescue footprints",["arrow blue dark seal","arrow:2 blue dark seal","blue arrow patch dark seal","blue arrow:2 spot dark seal","blue arrow:2 dark spot seal"],["blue arrow spot dark seal","blue arrow dark patch seal","blue dark arrow:2 spot seal"]],
  [317,"turning the label requires a different path besides simply moving it later",["body name flash pin","name body cap flash pin","name:2 body cap flash pin"],["body name:2 cap flash pin","name:2 body flash cap pin"]],
  [318,"one rotating repair breaks a four-plate precedence cycle in opposite legal orders",["k b thin o end", "thin o k b end:2"],["k b thin o end:2", "thin o k b end", "k o b thin end", "thin o k b"]],
  [319,"the compass pin need not follow the valid needle",["needle pin","pin needle"],["needle:1 pin","needle:2 pin","needle pin tip"]],
  [320,"two mid-order legs exchange after one common prerequisite",["base route k left right cap","base k route right left cap"],["route base k left right cap","base k left route right cap"]],
  [321,"late holder needs the paired mount pose to replace its missing cell",["hold num join tag","num hold:2 tag join:2","hold num tag join:2"],["num hold tag join:2","num hold:2 tag join","num tag hold:2 join:2"]],
  [322,"a late black frame really needs the matching blue point orientation",["blue black orange tip","blue black:2 orange tip:2","black:2 blue orange tip"],["blue black orange tip:2","blue black:2 orange tip","blue orange black tip"]],
  [323,"one rotated digit can need both a dark fix and a separate blue mark",["b k","b:2 k other","k b:2 dot other","k b dot"],["k b:2 other","b:2 k"]],
  [324,"after the late label two corners can replace a broad rotated frame, but not its unrotated pose",["wide orange blue", "orange wide:2 blue", "orange hook foot blue", "hook orange foot blue"],["orange wide blue", "blue orange hook foot", "orange hook blue foot"]],
  [325,"the blue reserve restores the true overlap only in the intended angle",["o b dark end","b o fix dark end"],["b o fix:2 dark end","b o dark end"]],
  [326,"a lost dark mark can be rescued, a second different color cannot",["blue round red","blue red round","round blue fix red","round blue red fix:2"],["round red blue fix"]],
  [327,"the small orange trial can repair late blue but not late black",["b k o","k b o","trial b k o","k o b trial"],["b o k","o b k","b k trial","b o k trial","k o b trial:2"]],
  [328,"one shared lost cell can be recovered by either of two required clips still in inventory",["a b marker seal c", "b marker c seal a", "b marker seal c a"],["b c marker seal a", "b marker c a seal", "b a marker c seal"]],
  [329,"the upper sign can wait until after the dark edge only in its first pose",["base o k fix blue","base o fix:2 k blue"],["base o k fix:2 blue","base o k blue fix","base k o fix blue"]],
  [330,"one mixed wide-edge pose needs both narrow strips in independent later windows",["btrim otrim b o cap", "btrim otrim o:2 b:2 cap", "btrim otrim b:2 o cap", "b o:2 btrim otrim cap"],["btrim otrim o b cap", "btrim o:2 b cap otrim", "otrim o btrim b:2 cap", "btrim otrim b o:2 cap"]],
  [331,"the extra rail completes a partially rotated window, but cannot erase the spill of the default pose",["a wide:2 lit","a wide:1 rail lit","rail wide:1 a lit"],["a wide:1 lit","a wide rail lit","a lit wide:2"]],
  [332,"the rotated blue hinge may follow the orange mark but must precede the dark repair",["k b o end tip","k o b:2 end tip", "k b:2 o end tip"],["k o b end tip","k b o tip end","k o end b:2 tip"]],
  [333,"each letter is an alternative with its own rim angle, not a second rotation for one letter",["base rail letter rim", "base rail fold rim:2", "base letter rail fold rim:2"],["base rail letter rim:2", "base rail letter fold rim", "base rail fold rim"]],
  [334,"two supports must use paired angles, each of which changes the late cover that may follow them",["left blue right orange", "right:2 blue left:2 orange", "right left blue orange"],["left right:2 blue orange", "right:2 left blue orange", "left:2 orange right:2 blue", "right:2 blue orange left:2"]],
  [335,"one eave allows the right edge first, the other can recover after orange by spending a spare",["b o k","k b o","b:1 o k","o b:1 k spare"],["o b:1 k","k b:1 o","o b k spare","o k b:1 spare"]],
  [336,"the last hinge can fit between the dark edge and blue shine only at 180 degrees",["k b o last edge shine","k b o edge last:2 shine"],["k b o edge last shine","k b o edge shine last:2","last k b o edge shine"]]
])test('IA-'+String(i).padStart(4,'0')+' '+lesson,()=>proves(i,passes,misses));

test('the alternate repairs require their remaining color rather than merely stamping another plate',()=>{
 assert.equal(canWin(315,'b'),false);
 assert.equal(canWin(316,'blue','dark',mv('arrow',2)),false);
 assert.equal(canWin(326,'round','red','blue'),false);
 assert.equal(canWin(331,'wide'),false);
 assert.notEqual(projected(331).key,projected(101).key);
 assert.notEqual(projected(316).key,projected(294).key);
});

test('the seven redesigned orders differ in their resolving traces and failure modes',()=>{
 assert.deepEqual(row(314).plans.map(p=>p.sequences.length).sort((a,b)=>a-b),[3,6,28]);
 assert.equal(canWin(314,mv('check',2),'depth','coast','bend','scale'),false);
 assert.deepEqual(row(318).plans.map(p=>p.sequences.length),[1,1]);
 assert.equal(canWin(318,'k','o'),false);
 assert.equal(canWin(324,'orange','wide'),false);
 assert.equal(canWin(324,'orange','hook','foot'),true);
 assert.equal(row(328).plans[0].sequences.length,6);
 assert.deepEqual(row(330).plans.map(p=>p.sequences.length).sort((a,b)=>a-b),[8,13,17,20]);
 assert.equal(canWin(333,'base','rail','letter','fold'),false);
 assert.equal(canWin(334,'left',mv('right',2)),false);
 for(const [current,previous] of [[314,244],[318,38],[324,76],[328,133],[330,238],[333,298],[334,304]])
  assert.notEqual(projected(current).key,projected(previous).key,`${current} vs ${previous}`);
});

// Count all first wins, including optional plates inserted before completion.
// Equivalent physical poses of a plate are folded before enumeration.
function languageSizes(l){
 const counts=new Array(l.plates.length).fill(0);
 const target=l.target.join('');
 const tools=l.plates.map(p=>({id:p.id,turns:[...new Map(p.turns.map(t=>[referencePaint(l,[mv(p.id,t)]),t])).values()]}));
 function search(moves,unused){
  if(moves.length&&referencePaint(l,moves)===target){counts[moves.length-1]++;return;}
  for(const p of unused)for(const t of p.turns)search([...moves,mv(p.id,t)],unused.filter(q=>q.id!==p.id));
 }
 search([],tools);
 return counts;
}

test('redesigned complete languages differ from earlier near orders, even past their minima',()=>{
 for(const [current,previous,actual,earlier] of [
   [314,244,[0,0,0,0,37],[0,0,0,0,2]],
   [318,38,[0,0,0,0,2],[0,0,0,0,10]],
   [324,76,[0,0,3,24,36],[0,0,0,4]],
   [324,127,[0,0,3,24,36],[0,0,3]],
   [328,133,[0,0,0,0,6],[0,0,0,0,2]],
   [330,238,[0,0,0,0,58],[0,0,0,0,4]],
   [333,298,[0,0,0,2,4],[0,0,0,3]],
   [334,304,[0,0,0,6],[0,0,0,3]],
 ]){
  assert.deepEqual(languageSizes(level(current)),actual);
  assert.deepEqual(languageSizes(level(previous)),earlier);
 }
});
