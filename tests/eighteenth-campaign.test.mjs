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
const proof=fixture('eighteenth-campaign'), anchor=fixture('anchor-408');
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

test('408 preserved anchors and the next three groups result in 432 unique fixed orders',()=>{
  const prefix=levels.slice(0,432);
  assert.equal(prefix.length,432);
  assert.deepEqual(prefix.slice(0,408).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(408).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(51,54).map(c=>[c.definition.id,c.orders.length]),[
    ['harbour-tides',8],['night-tram',8],['winter-greenhouse',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,432);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,432);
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

test('a downgrade to 408 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,408), current=levels.slice(0,432), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,409))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0410';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(410)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0409'],undefined);
  assert.notEqual(down.levelId,'IA-0410');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0410');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0410'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));


test('three short orders keep their rhythm among five- or six-layer jobs',()=>{
 assert.deepEqual([411,420,427].map(i=>proof[i-409].minLayers),[3,3,3]);
 assert.ok([412,416,422,425,429,432].every(i=>proof[i-409].minLayers>=5));
 assert.equal(proof[432-409].minLayers,6);
});
const tested=[
  [409,["bank water mark loop side","loop mark bank water side","water:1 mark bank loop side"],["bank water:1 mark loop side","water:1 loop mark bank side","water mark side bank loop"]],
  [410,["keel body one tail","three keel body tail two","one:2 keel body two three tail"],["body keel one tail","keel body tail one","keel body one:2 two three tail"]],
  [411,["tall blue anchor","anchor tall blue","blue short anchor"],["tall:2 anchor blue","blue anchor tall","blue anchor short"]],
  [412,["foot glass base rim shine end","end glass base foot shine rim","end:1 foot glass base shine rim"],["foot end:1 glass base shine rim","end:1 foot glass base rim shine","glass foot rim base shine end"]],
  [413,["pont route a b","route a b small","route a r:1 b small"],["route a b pont","a route b small","route a small r:1 b"]],
  [414,["deck a shadow pole","a pole shadow deck hook","hook a pole deck shadow"],["a pole shadow deck","deck b shadow pole","a pole hook shadow deck"]],
  [415,["left right stop line bank lock","stop right bank left lock line","stop left line right bank lock"],["left right line stop bank lock","left right lock stop bank line","left stop bank right line lock"]],
  [416,["foot span beam rail joint post","span foot:2 beam joint rail post","span:1 foot:2 beam rail joint post"],["span foot beam rail joint post","foot:2 span beam post rail joint","span foot:2 rail beam joint post"]],
  [417,["bed lane s cap","ring s lane bed cap","ring:2 s lane bed cap"],["lane cap s bed","bed ring:2 s lane cap","s ring lane bed cap"]],
  [418,["glass frame corner shade","a frame corner shade b","glass b:1 frame corner shade"],["frame glass corner shade","a frame corner shade b:1","glass shade corner frame"]],
  [419,["sign rail wire switch dot","rail wire sign switch dot","wire rail:2 sign switch dot"],["wire rail sign switch dot","sign rail:2 wire switch dot","rail sign wire dot switch"]],
  [420,["ticket reading stamp","reading ticket r stamp","reading ticket stamp r:1 rail"],["reading ticket stamp r","reading ticket stamp r:1","reading ticket rail stamp r:1"]],
  [421,["box rack under clip beam","reserve clip rack beam under","box:2 rack under reserve clip beam"],["rack box:2 under reserve clip beam","box:2 rack under clip beam","box rack under beam clip"]],
  [422,["ink a b turn rest t","a rest ink b t turn","a ink b rest t turn"],["b ink a turn rest t","ink a turn b rest t","ink b rest a turn t"]],
  [423,["glass red brush stop patch","red stop glass brush patch","red brush:2 glass stop patch"],["glass red brush:2 stop patch","red brush:2 stop glass patch","red brush glass patch stop"]],
  [424,["spar wing clip a trim","engine wing spar clip trim a","clip spar engine:2 trim a wing"],["spar engine wing clip trim a","clip spar wing engine:2 trim a","spar clip wing a engine:2 trim"]],
  [425,["frame cloud r cond hook","st frame r cond cloud hook","frame r st:1 cloud cond hook"],["frame st r cond cloud hook","frame cloud st:1 r cond hook","frame r cond hook cloud"]],
  [426,["seed root slit mold","seed slit mold part","seed slit part fix mold"],["seed slit mold root","slit seed part mold","root seed slit mold"]],
  [427,["trace tag bed","tag:1 trace tab bed","bed tag:1 trace tab"],["bed trace tag","tag:1 tab trace bed","tag trace bed"]],
  [428,["plate bed a foot","a plate bed b foot","b plate bed a foot"],["plate a bed foot","a b plate bed foot","a plate bed foot b"]],
  [429,["st a b edge hook fix","st edge b a:2 hook fix","a:2 st b edge hook fix"],["st edge b a hook fix","edge st b a:2 hook fix","st a:2 b edge fix hook"]],
  [430,["rim d s second lower spot","second d:1 s rim lower spot","d:1 rim s second lower spot"],["second d s rim lower spot","rim d:1 s second lower spot","d:1 s rim second spot lower"]],
  [431,["left right strip a b","strip right a left:1 b","ground left:1 right strip a b"],["strip right a left b","strip right a b left:1","left:1 strip a right b"]],
  [432,["tip light right base arch left","tip left arch:1 light right base","right arch:2 tip light base left"],["tip light right base arch:1 left","left arch:2 right tip light base","right arch:2 tip base light left"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('existing strokes change which spare or pose can recover the sheet',()=>{
 assert.equal(canWin(411,'blue','anchor'),false);
 assert.equal(canWin(411,'blue'),true);
 assert.equal(canWin(411,'anchor'),true);
 assert.equal(canWin(414,'a','pole','shadow','deck'),true);
 assert.equal(canWin(420,'reading','ticket','stamp',mv('r',0)),false);
 assert.equal(canWin(420,'reading','ticket','stamp',mv('r',1)),true);
 assert.equal(canWin(427,mv('tag',0),'trace'),true);
 assert.equal(canWin(427,mv('tag',0),'bed','trace'),true);
 assert.equal(canWin(427,mv('tag',1),'tab','trace'),false);
 assert.equal(canWin(432,'right',mv('arch',1)),false);
 assert.equal(canWin(432,'right',mv('arch',2)),true);
 assert.notEqual(projected(420).key,projected(398).key);
 assert.notEqual(projected(432).key,projected(408).key);
});

test('IA-0411, IA-0415 and IA-0427 describe exactly the supported orders',()=>{
 assert.match(level(411).note,/в 0° ставьте до синей полосы. Боковую ставьте до тёмной заклёпки/);
 assert.ok(succeeds(411,'anchor tall blue'));
 assert.ok(succeeds(411,'blue short anchor'));
 assert.equal(canWin(411,'blue','anchor'),false);
 assert.match(level(415).note,/шов, причал и замок можно печатать подряд/);
 assert.ok(succeeds(415,'left right stop line bank lock'));
 assert.ok(succeeds(415,'stop right left lock bank line'));
 assert.match(level(427).note,/В 0° без малой точки/);
 assert.ok(succeeds(427,'trace tag bed'));
 assert.equal(succeeds(427,'tag bed trace'),false);
 assert.ok(succeeds(427,'tag bed trace tab'));
 assert.equal(succeeds(427,'tag bed tab trace'),false);
});
