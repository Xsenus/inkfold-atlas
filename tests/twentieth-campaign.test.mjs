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
const proof=fixture('twentieth-campaign'), anchor=fixture('anchor-456');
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

test('456 preserved anchors and the next three groups result in 480 unique fixed orders',()=>{
  const prefix=levels.slice(0,480);
  assert.equal(prefix.length,480);
  assert.deepEqual(prefix.slice(0,456).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(456).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(57,60).map(c=>[c.definition.id,c.orders.length]),[
    ['birds-in-print',8],['tea-table',8],['paper-masks',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,480);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,480);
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

test('a downgrade to 456 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,456), current=levels.slice(0,480), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,457))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0458';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(458)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0457'],undefined);
  assert.notEqual(down.levelId,'IA-0458');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0458');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0458'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));




test('different plate sets, not just permutations, can share the minimum',()=>{
 const groups=id=>{
  const order=row(id);
  assert.equal(order.status,'complete');
  return new Set(order.plans.map(p=>p.placements.map(v=>v.id).sort().join('|'))).size;
 };
 const hits=[...Array(24)].map((_,i)=>groups(i+457));
 assert.equal(hits.filter(n=>n>1).length,19);
 assert.deepEqual([458,460,462,467,468,475,477,478].map(groups),[3,3,3,3,2,6,2,4]);
 assert.deepEqual([458,460,467,470,475,478].map(i=>level(i).target.length),[4,4,4,4,4,4]);
 assert.deepEqual([460,478].map(i=>proof[i-457].minLayers),[3,3]);
});
const tested=[
  [457,["seed bird wing beak shadow","beak feather wing seed shadow","bird:2 seed feather wing beak shadow"],["beak bird wing seed shadow","seed wing feather beak shadow","seed bird:2 feather wing beak shadow"]],
  [458,["a b belly eye","belly c a eye","c eye b belly"],["belly a b eye","a eye c belly","belly eye a b"]],
  [459,["an wing foot dot","foot dot bn wing","base:1 an foot dot wing"],["foot an wing dot","foot dot wing bn","foot dot bn base wing"]],
  [460,["sort belly wing","breast split wing","belly split wing"],["breast sort wing","sort breast wing","wing belly split"]],
  [461,["a b bed bead bar","bed bead c bar b","c a bed bead bar"],["bed a b bead bar","bed bead bar c b","bed bar bead b c"]],
  [462,["p k w tail","w tail ks ps","ps k w tail"],["w k ps tail","ks p w tail","p ks w tail"]],
  [463,["brace dark wide fix","dark brace fix thin","hand brace dark fix thin"],["dark brace fix wide","brace thin dark fix","dark thin brace fix"]],
  [464,["join gable tile chim","b gable a tile chim","a b gable tile chim"],["gable join tile chim","gable b a tile chim","b gable tile a chim"]],
  [465,["saucer cup glaze steam","saucer right glaze left steam","right left saucer glaze steam"],["saucer glaze cup steam","saucer glaze right left steam","saucer right glaze steam left"]],
  [466,["wide spoon cup bow","spoon bow cup narrow","repair spoon bow cup narrow"],["spoon wide cup bow","narrow cup spoon bow","spoon bow repair cup wide"]],
  [467,["cup b a bed","bed c cup b","c cup a bed"],["bed cup c b","bed cup b a","bed cup a c"]],
  [468,["top mid bottom dish peel","mid dish top alt peel","alt mid dish top peel"],["top mid dish bottom peel","mid dish top peel alt","top dish mid alt peel"]],
  [469,["s clamp b fold","fold clamp s b","s a clamp dot fold"],["s b clamp fold","clamp s a dot fold","s a dot clamp fold"]],
  [470,["top light fog pot","pot light top fog","back light pot fog"],["pot back light fog","fog top light pot","back fog pot small"]],
  [471,["milk pot sugar cube lid","sugar cube pot short lid","sugar pot milk cube lid"],["sugar cube pot milk lid","sugar pot short lid cube","sugar cube pot lid short"]],
  [472,["table cup shade spoon dish","table shade spoon dish small","small table shade spoon dish"],["table shade spoon dish cup","table shade cup spoon dish","table small spoon shade dish"]],
  [473,["bed nose eye end","one bed nose two end","bed one two nose end"],["eye bed nose end","two bed one nose end","bed eye end two"]],
  [474,["guard b v r","r c guard v","b:2 guard c v r"],["r b guard v","guard b:2 c v r","r c v guard"]],
  [475,["t left right spot","spot right left short","right t split spot"],["left right t spot","short left spot","t left split:1 spot"]],
  [476,["ear belt clasp an b","clasp ear tail an b","belt:2 ear tail clasp an b"],["clasp ear belt an b","ear clasp an tail b","ear tail an clasp b"]],
  [477,["a b c k v","a b k p v","a b v c k"],["a b k c v","a b v p k","a b k v c"]],
  [478,["old trace eye","eye glaze new","new trace eye"],["trace eye old","new glaze eye","eye trace new"]],
  [479,["full ink t seal","left ink right seal t","left seal right t ink","left right ink t seal"],["ink full t seal","left ink seal right t","t full ink seal"]],
  [480,["dark big eye strap tag","dark eye narrow strap tag","narrow strap dark eye tag"],["dark eye big strap tag","dark narrow strap tag eye","dark eye strap narrow tag"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('two independent early choices can exhaust the available repairs',()=>{
 assert.equal(canWin(458,'belly'),true);
 assert.equal(canWin(458,'eye'),false);
 assert.equal(succeeds(460,'breast sort wing'),false);
 assert.equal(succeeds(460,'sort breast wing'),false);
 assert.equal(canWin(462,'ks','p','w','tail'),false);
 assert.equal(canWin(467,'bed'),true);
 assert.equal(canWin(467,'cup'),true);
 assert.equal(canWin(467,'bed','cup'),false);
 assert.equal(canWin(468,'mid','dish'),true);
 assert.equal(canWin(468,'top','mid','dish','peel'),false);
 assert.equal(canWin(477,'a','b','k'),true);
 assert.equal(canWin(477,'a','b','v'),true);
 assert.equal(canWin(477,'a','b','k','v'),false);
 assert.equal(canWin(479,'left','ink','right'),true);
 assert.equal(canWin(479,'left','ink','seal','right'),false);
});
test('longer repairs permit routes the short instructions deliberately exclude',()=>{
 for(const [id,solution,unrepaired] of [
  [460,'sort breast split wing','sort breast wing'],
  [460,'breast sort belly wing','breast sort wing'],
  [462,'p k w ks ps tail','p k w ks tail'],
  [462,'ks p k w tail','ks p w tail'],
  [463,'dark wide brace thin fix','dark wide brace fix'],
  [469,'a clamp s fold b','a clamp s fold']
 ]){
  assert.equal(succeeds(id,solution),true,solution);
  assert.equal(succeeds(id,unrepaired),false,unrepaired);
 }
 assert.ok(level(463).note.startsWith('Если печатаете только одну пару крыльев'));
 assert.ok(level(469).note.startsWith('Если печатаете только одну каплю'));
});
