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
const proof=fixture('seventeenth-campaign'), anchor=fixture('anchor-384');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...a)=>a.map(m=>typeof m==='string'?mv(m):m);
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

test('384 preserved anchors and the next three groups result in 408 unique fixed orders',()=>{
  const prefix=levels.slice(0,408);
  assert.equal(prefix.length,408);
  assert.deepEqual(prefix.slice(0,384).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(384).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(48,51).map(c=>[c.definition.id,c.orders.length]),[
    ['clock-workbench',8],['street-market',8],['stained-glass',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,408);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,408);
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

test('a downgrade to 384 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,384), current=levels.slice(0,408), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,385))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0386';
  s.moves=solve(level(386)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0385'],undefined);
  assert.notEqual(down.levelId,'IA-0386');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0386');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0386'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));

test('short pauses on clocks and price cards keep longer glazing orders distinct',()=>{
 assert.deepEqual([387,395,398,403].map(i=>proof[i-385].minLayers),[2,2,3,3]);
 assert.ok([386,394,397].every(i=>proof[i-385].minLayers>=4));
 assert.equal(proof[408-385].minLayers,6);
});
const tested=[
  [385,["bed dial line cap mark","bed line cap mark repair","bed dial:2 line cap mark repair"],["bed line dial cap mark","bed dial:2 line cap mark","bed cap line mark repair"]],
  [386,["spring rod axle foot side","spring:2 rod axle foot side","reserve spring:2 axle foot side"],["axle spring:2 rod foot side","spring:2 axle reserve foot side","foot rod axle side spring"]],
  [387,["line blue","blue line low","high line low"],["blue line","blue line low:2","line:2 blue"]],
  [388,["head body bar spot seal","seal spot head bar body","head:2 body bar spot seal reserve"],["head:2 body bar spot seal","spot head:2 body bar seal reserve","body head bar spot seal"]],
  [389,["wheel pin stripe sign","sign pin stripe wheel","knot:2 wheel pin stripe sign"],["stripe pin wheel sign","wheel knot:2 pin stripe sign","pin knot:2 wheel stripe sign"]],
  [390,["ring blue o left tip","tip o ring blue left","blue:2 ring o left tip"],["ring blue:2 o left tip","blue:2 ring tip left o","ring left o blue tip"]],
  [391,["hook wire shell case cap patch","wire cap hook shell patch case","hook wire:2 shell case cap patch"],["hook shell wire:2 case cap patch","hook wire shell case patch cap","hook wire:2 shell case patch cap"]],
  [392,["body face label left right wire","body face:2 label left right wire","right face:2 left body label wire"],["right body face label left wire","body left face:2 label right wire","body face wire label left right"]],
  [393,["board num rim kind lock","board num kind:1 rim lock","kind:1 board rim lock num"],["board num rim kind:1 lock","num board kind rim lock","board num lock kind:1 rim"]],
  [394,["back label cord mark slot","label back slot cord mark","patch:2 back label cord mark slot"],["back patch:2 label cord mark slot","back cord label mark slot","back label cord patch:2 mark slot"]],
  [395,["a h","x h","h x","h a y"],["h a","h a y:1","a:2 h x"]],
  [396,["wood blue lead black print","lead:2 wood blue black print","black blue lead wood print"],["wood lead:2 blue black print","lead:2 wood print blue black","blue wood print lead:2 black"]],
  [397,["ground cloth side point small blue","cloth:2 ground side point small blue","blue small cloth:2 ground side point"],["ground cloth:2 side point small blue","cloth blue small ground side point","ground side cloth point small blue"]],
  [398,["left right pin","right left dot pin","short right pin","right short dot:2 pin"],["right left pin","right short dot pin","right left dot:2 pin","right left short dot pin"]],
  [399,["base row red shade blue","row:2 base red shade blue","blue row:2 red shade base"],["base row:2 red shade blue","row:2 base shade red blue","base red row shade blue"]],
  [400,["lid label stamp edge pin","lid rope:1 label stamp edge pin","rope:2 lid label stamp edge pin"],["lid rope:2 label stamp edge pin","lid label stamp pin rope:1 edge","lid pin label stamp edge"]],
  [401,["frame left right bridge glow","frame left bridge glow spare","frame right:2 left bridge glow spare"],["frame left bridge right glow","spare frame left bridge glow","frame right:2 left bridge glow"]],
  [402,["outer o top thin center","top:1 outer o thin center","outer thin top:1 center o"],["outer o thin center top:1","thin top:1 outer o center","o outer top thin center"]],
  [403,["a b c","b c r","r b c"],["b a c","c b r","a c b"]],
  [404,["base blue edge red white","edge blue base red white","blue:2 edge base red white spare"],["blue:2 edge base red white","edge blue:2 base red white spare","base edge red blue white"]],
  [405,["left right wing point close","close right wing left point","left wing:1 right point close spare"],["left right wing:1 point close spare","left wing:1 right point close","left right point:2 wing close"]],
  [406,["ring base a b c","ring:2 base a b c","ring lens:1 base a b c"],["base ring:2 a b c","ring c base a b","ring a c base b"]],
  [407,["lever slot hook pin dark","lever:1 slot hook pin dark","lever slot hook:2 pin dark reserve"],["slot lever:1 hook pin dark","lever slot hook:2 pin dark","hook lever slot pin dark"]],
  [408,["frame top red spot blade tail","top:1 frame red spot blade tail","top:2 frame red spot blade tail"],["tail frame top red spot blade","frame top:1 red spot blade tail","top:2 frame spot red blade tail"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const a=code(s);assert.equal(a.some((_,j)=>won(level(i),a.slice(0,j+1))),false,s);}
});

test('different feasible repairs depend on which plates remain unused',()=>{
 assert.equal(canWin(386,'axle',mv('spring',2)),false);
 assert.equal(canWin(388,mv('head',2),'body','bar','spot','seal'),true);
 assert.equal(canWin(398,'right','left','pin'),true);
 assert.equal(canWin(398,'right','short','pin'),true);
 assert.equal(canWin(398,'right','left','short'),false);
 assert.equal(canWin(399,'base',mv('row',2)),false);
 assert.equal(canWin(402,'o',mv('top',1)),false);
 assert.equal(canWin(408,'frame',mv('top',2)),false);
 assert.notEqual(projected(390).key,projected(79).key);
 assert.notEqual(projected(402).key,projected(113).key);
});

test('IA-0401 tells the player which plate the four edges replace',()=>{
 const l=level(401);
 assert.match(l.brief,/Кирпичную малую фаску/);
 assert.match(l.note,/«Кирпичная малая фаска» идёт после тёмного обрамления и до тёмной середины/);
 assert.ok(succeeds(401,'frame right bridge glow left')); // The blue large facet can be last.
 assert.ok(succeeds(401,'frame left bridge glow spare'));
 assert.equal(succeeds(401,'frame left bridge right glow'),false);
});

test('IA-0387 names the same spare as the plate tray',()=>{
 const l=level(387), spare=l.plates.find(p=>p.id==='high');
 assert.equal(spare.title,'Вторая синяя точка');
 assert.ok(l.note.includes(spare.title));
 assert.ok(succeeds(387,'high line low'));
});
test('IA-0390, IA-0405 and IA-0407 explain the changed order when a repair is used',()=>{
 const cases=[
  [390,'tip ring o left blue','right','Без правого штифта'],
  [405,'wing left point close right','spare','Без малой фрамуги'],
  [407,'dark hook pin lever slot','reserve','Без этой правки']
 ];
 for(const [i,early,repair,copy] of cases){
  assert.equal(succeeds(i,early),false,i);
  assert.ok(succeeds(i,early+' '+repair),i);
  assert.ok(level(i).note.includes(copy),i);
 }
});
