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
const proof=fixture('sixteenth-campaign'), anchor=fixture('anchor-360');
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

test('360 preserved anchors and the next three groups result in 384 unique fixed orders',()=>{
  const prefix=levels.slice(0,384);
  assert.equal(prefix.length,384);
  assert.deepEqual(prefix.slice(0,360).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(360).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(45,48).map(c=>[c.definition.id,c.orders.length]),[
    ['ceramic-workshop',8],['mill-diagrams',8],['paper-theatre',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,384);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,384);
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

test('a downgrade to 360 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,360), current=levels.slice(0,384), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,361))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0362';
  s.moves=solve(level(362)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0361'],undefined);
  assert.notEqual(down.levelId,'IA-0362');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0362');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0362'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));

test('two-stroke pauses at entries 363, 370 and 379 follow longer work',()=>{
 assert.deepEqual([363,370,379].map(i=>proof[i-361].minLayers),[2,2,2]);
 assert.ok([362,369,378].every(i=>proof[i-361].minLayers>=3));
 assert.equal(proof[384-361].minLayers,6);
});
const tested=[
  [361,["base orange blue knife trim","knife trim orange base blue","orange base knife blue trim"],["base blue orange knife trim","base orange trim knife blue","base orange blue knife:2 trim"]],
  [362,["label blue clay join","label clay blue join left","label clay:2 blue join left right"],["label clay:2 blue join left","label clay:2 blue join right","label clay:2 left right blue join"]],
  [363,["basin glaze","rim basin spot","basin spot rim"],["glaze basin","spot basin rim","basin:2 glaze"]],
  [364,["blur o b k op","blur o b op k","b blur o op bp:2 k"],["b blur o op bp k","b blur o op k bp:2","blur o b:2 op k"]],
  [365,["base o b s f","fix base b s f","o:2 fix base b s f"],["o:2 base b s f","fix:1 base b s f","o:2 fix:1 base b s f"]],
  [366,["centre edge spot rest back","centre spot edge rest back","centre edge spot:2 rest back tip"],["centre edge spot:2 rest back","centre edge rest spot:2 back tip","centre edge spot:2 back rest tip"]],
  [367,["a b c d f","a c d e f","f a e c d"],["a c b d f","a c d e:2 f","b a c d f"]],
  [368,["rack tag sample edge scratch seal","sample rack tag edge seal scratch","rack sample tag edge seal scratch"],["tag rack sample edge scratch seal","rack sample edge tag scratch seal","rack tag sample edge:2 scratch seal"]],
  [369,["w slip mark top pin","mark top w slip pin","w slip:2 mark top pin snow"],["w slip:2 mark top pin","w mark slip:2 top pin snow","w slip:2 top mark pin"]],
  [370,["wheel grain","grain p","grain wheel q"],["grain wheel","grain wheel q:2","grain wheel:2 q"]],
  [371,["grain screen drift patch rim","screen patch grain drift rim","screen:2 grain drift patch rim repair"],["screen:2 grain drift patch rim","grain screen:2 drift patch rim repair","patch screen grain drift rim"]],
  [372,["base head body fill late","base body head fill repair","body late:2 base head fill repair"],["base head body fill repair","base head body fill late:2","base body late:2 head fill repair"]],
  [373,["bend top ink paper fill","bend paper top fill ink","top bend ink paper fill"],["bend fill top paper ink","ink top bend paper fill","paper bend top ink fill"]],
  [374,["shade wave gauge wing spot","wave:1 shade gauge wing spot fix","wave:2 shade gauge wing spot fix"],["shade wave:1 gauge wing spot fix","shade wave:2 gauge wing spot fix","wave:1 shade gauge wing spot"]],
  [375,["base valve upper lower dark","lower upper dark valve base","base valve:1 upper lower dark token"],["base valve:1 upper lower dark","base upper lower dark valve:1 token","base valve:2 upper lower dark token"]],
  [376,["w1 w2 fluid cover p q","q w2 w1 p cover fluid","w1 p w2 cover q fluid"],["w1 fluid w2 cover p q","w1 w2:2 fluid cover p q","p w2 w1 cover q fluid"]],
  [377,["o blue side end","side o blue end","blue o side restore end"],["blue o side restore:1 end","blue o side end","o:2 blue side restore end"]],
  [378,["mask left right hook clip","clip right left mask hook","mask:1 left right hook clip"],["left mask:1 right hook clip","mask:1 clip right hook left","mask:2 left right hook clip"]],
  [379,["paper stamp","stamp paper pin","stamp paper ticket"],["stamp paper","stamp paper pin:2","stamp paper ticket:2"]],
  [380,["k b o last bfix ofix","ofix o k bfix b last","k o bfix b ofix last"],["k b bfix o last ofix","k b o bfix:2 last ofix","b k o last bfix ofix"]],
  [381,["down lamp light tip fill","lamp:1 down light tip fill","lamp:2 down light tip fill"],["down fill lamp:1 light tip","down lamp:2 light tip fill","down light lamp tip fill"]],
  [382,["side hinge rope lower catch label","rope side hinge lower catch label","side hinge:1 rope lower catch label"],["rope side hinge:1 lower catch label","side hinge:1 lower rope catch label","hinge side rope lower catch label"]],
  [383,["arch other pin kick point","arch pin kick point spare","arch other:2 pin kick spare"],["arch other:2 pin kick point","arch pin kick other:2 spare","arch pin kick point:2 spare"]],
  [384,["arch blue red mark door lock","arch mark door blue lock red","arch blue lock red mark door"],["arch red blue mark door lock","arch blue red door mark lock","arch lock mark door blue red"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const a=code(s);assert.equal(a.some((_,j)=>won(level(i),a.slice(0,j+1))),false,s);}
});

test('distinct decisions change what can be recovered, not just the artwork',()=>{
 assert.equal(canWin(362,mv('clay',2),'blue','left','label','join'),true);
 assert.equal(canWin(363,'spot','basin','rim'),true);
 assert.equal(canWin(366,'centre','edge',mv('spot',2),'rest','back'),true);
 assert.equal(canWin(370,'grain',mv('wheel',2)),false);
 assert.equal(canWin(372,'base','head','late','body','repair','fill'),false);
 assert.equal(canWin(374,'shade',mv('wave',1)),false);
 assert.equal(canWin(379,'stamp','paper'),true);
 assert.notEqual(projected(381).key,projected(350).key);
});
