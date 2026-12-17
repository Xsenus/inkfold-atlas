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
const proof=fixture('nineteenth-campaign'), anchor=fixture('anchor-432');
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

test('432 preserved anchors and the next three groups result in 456 unique fixed orders',()=>{
  const prefix=levels.slice(0,456);
  assert.equal(prefix.length,456);
  assert.deepEqual(prefix.slice(0,432).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(432).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(54,57).map(c=>[c.definition.id,c.orders.length]),[
    ['bakery-at-dawn',8],['alpine-beacons',8],['exhibition-prints',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,456);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,456);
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

test('a downgrade to 432 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,432), current=levels.slice(0,456), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,433))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0434';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(434)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0433'],undefined);
  assert.notEqual(down.levelId,'IA-0434');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0434');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0434'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));



test('small boards and three-stroke pauses punctuate the deep orders',()=>{
 const compact=[435,443,451];
 assert.deepEqual(compact.map(i=>level(i).target.length),[4,4,4]);
 assert.deepEqual([...compact,449].map(i=>proof[i-433].minLayers),[3,3,3,3]);
 assert.ok([436,440,444,448,456].every(i=>proof[i-433].minLayers===6));
});
const tested=[
  [433,["tray a b c","tray c tip b","a:2 tray c tip b"],["tray b a c","tray a:2 c tip b","tray c a b"]],
  [434,["bread cut shadow spot","bread shadow scar spot","scar spot shadow bread"],["bread shadow cut spot","bread shadow spot scar","bread cut spot shadow:1"]],
  [435,["long right seal","seal b a","long c seal"],["seal long c","long b seal","a c seal"]],
  [436,["table dough scrape sieve end r","dough scrape sieve table end r","dough sieve scrape:1 table end r"],["table dough scrape:1 sieve end r","table dough sieve scrape end r","dough scrape:1 table end r sieve"]],
  [437,["bag shadow stamp lip","shadow lab stamp lip","shadow s lab stamp lip"],["shadow bag stamp lip","shadow stamp lab lip","bag shadow lip stamp"]],
  [438,["wood bread knife heal seal","wood knife bread short heal seal","bread wood knife seal heal"],["wood knife bread heal seal","wood knife bread heal seal short","wood bread heal knife seal"]],
  [439,["rack handle flour clasp pin","flour rack handle clasp rise pin","rack flour pin handle clasp"],["flour rack handle clasp pin","flour rack handle clasp pin rise","rack flour clasp handle pin"]],
  [440,["case shelf a b shade glow","shelf case b a shade glow","shelf:2 case b a shade glow"],["case shelf:2 a b shade glow","case b shelf a shade glow","case shelf shade a b glow"]],
  [441,["ridge trail a b blue","ridge a b spare blue","spare trail:2 a b ridge blue"],["ridge a b trail blue","ridge a b blue spare","ridge trail b a blue"]],
  [442,["a rock flag b pin","flag c rock b pin","c rock flag b pin"],["flag a rock b pin","rock c flag b pin","c flag b rock pin"]],
  [443,["down pillar flag","flag up pillar","flag pillar heel tip"],["flag pillar down","flag pillar up","flag pillar tip"]],
  [444,["dark cloud orange tip a mark","dark orange tip a cloud:3 mark","dark cloud:3 orange tip a mark"],["dark orange tip a cloud mark","cloud:3 dark orange tip a mark","dark orange tip a mark cloud:3"]],
  [445,["a b c tag base d","c b a tag base d","tag c a:1 b base d"],["tag c a b base d","tag c b a:1 base d","a b c tag d base"]],
  [446,["window rock flag l pin","small rock flag l pin","window:2 small rock flag l pin"],["window:2 rock flag l pin","rock window:2 small flag l pin","window rock flag pin l"]],
  [447,["a b c e f","a c b e f","a:2 b e c f"],["b a c e f","a b c f e","a b e f c"]],
  [448,["ridge left right line pole tip","left ridge right pole tip line","left:1 ridge right pole tip line"],["ridge left:1 right line pole tip","left right ridge line pole tip","ridge left right line tip pole"]],
  [449,["name edge glaze","edge alt glaze","name:2 dot edge glaze"],["edge name glaze","glaze alt edge","edge name:2 glaze"]],
  [450,["h a b r t","b h r a t","v:2 h a b r t"],["b v h a r t","h a v t b r","a h b r t"]],
  [451,["back s br","small broad lig","back broad s br","back s broad lig"],["back s broad","back broad s","broad small lig"]],
  [452,["a b c tag","b a c tag","b c a line tag"],["b c a tag","b c a tag line","a b tag c line"]],
  [453,["l r c front","r c front l2","l2 r front c"],["r l c front","l c r front","c l2 r front"]],
  [454,["c a tag b seal","a b tag c seal","c mark a b tag seal"],["c a mark tag b seal","c b a tag seal","c a b seal tag"]],
  [455,["dark orange blue end k","dark orange k tiny end","dark end tiny orange k"],["dark orange end k blue","dark orange end k tiny","dark k orange blue end"]],
  [456,["body a b patch hook tail","patch body b:3 a hook tail","a body b patch hook tail"],["patch body b a hook tail","body a b:3 hook patch tail","body a b patch tail hook"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('a prior choice closes one route without closing every other route',()=>{
 assert.equal(canWin(442,'flag','a'),false);
 assert.equal(canWin(442,'flag','c'),true);
 assert.equal(canWin(443,'flag','pillar'),true);
 assert.equal(canWin(443,'flag','pillar','down'),false);
 assert.equal(canWin(443,'flag','pillar','up'),false);
 assert.equal(succeeds(451,'back s broad'),false);
 assert.equal(succeeds(451,'back s broad lig'),true);
 assert.equal(succeeds(451,'back broad s'),false);
 assert.equal(succeeds(451,'back broad s br'),true);
 assert.equal(canWin(453,'r','c','front','l'),false);
 assert.equal(canWin(453,'r','c','front','l2'),true);
 assert.equal(canWin(455,'dark','orange','end','k'),false);
 assert.equal(canWin(456,'patch','body','b'),false);
 assert.equal(canWin(456,'patch','body',mv('b',3)),true);
});

test('IA-0455 late brick repair leaves the late holder available',()=>{
 assert.match(level(455).note,/поздний держатель — после риски/);
 assert.ok(succeeds(455,'dark end tiny orange k'));
 assert.ok(succeeds(455,'dark orange k tiny end'));
 assert.equal(succeeds(455,'dark end k tiny orange'),false);
 assert.equal(succeeds(455,'dark orange end k tiny'),false);
});
