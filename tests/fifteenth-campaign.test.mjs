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
const proof=fixture('fifteenth-campaign'), anchor=fixture('anchor-336');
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

test('336 preserved anchors and the next three groups result in 360 unique fixed orders',()=>{
  const prefix=levels.slice(0,360);
  assert.equal(prefix.length,360);
  assert.deepEqual(prefix.slice(0,336).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(336).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(42,45).map(c=>[c.definition.id,c.orders.length]),[
    ['animal-tracks',8],['observatory-windows',8],['library-reserves',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,360);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,360);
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

test('a downgrade to 336 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,336), current=levels.slice(0,360), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,337))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0338';
  s.moves=solve(level(338)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0337'],undefined);
  assert.notEqual(down.levelId,'IA-0338');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0338');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0338'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));

test('two-stroke pauses at entries 339, 346 and 354 follow longer work',()=>{
 assert.deepEqual([339,346,354].map(i=>proof[i-337].minLayers),[2,2,2]);
 assert.ok([338,345,353].every(i=>proof[i-337].minLayers>=3));
 assert.equal(proof[360-337].minLayers,6);
});
const tested=[
  [337,["bank toe water rim name","bank rim water toe name repair","water bank name toe rim"],["bank rim water toe name repair:2","bank rim toe water name"]],
  [338,["arrow shadow label","shadow arrow uptip label","shadow arrow:2 lowtip label"],["shadow arrow lowtip label","shadow arrow:2 uptip label"]],
  [339,["tail:2 tip","tip tail:2 edge foot","tip tail:2 foot edge"],["tip tail:2 edge","tip tail:2 foot","tail tip edge foot"]],
  [340,["wash pool pad heel paperclip","wash pad pool paperclip heel","pad wash restore:2 pool heel paperclip"],["pad wash pool heel restore:2 paperclip","restore pad wash pool heel paperclip","pad pool heel wash paperclip"]],
  [341,["wide ochre blue end","wide ochre nick:2 blue end","end wide blue ochre"],["wide ochre blue nick:2 end","end wide ochre nick:2 blue","wide nick ochre blue end"]],
  [342,["roof beam base plug pin","roof base beam:2 plug pin bracket","base roof pin beam plug"],["roof base beam:2 plug pin","roof base pin beam:2 plug bracket","roof beam:1 base plug pin bracket"]],
  [343,["left trace fleck right hook","left right trace hook repair","fleck:2 left right trace hook repair"],["left trace right fleck hook","left right repair trace hook","left trace fleck:2 right hook repair"]],
  [344,["blue red seam tip base close","base blue seam tip close red","blue seam base tip red close"],["red blue seam tip base close","blue red tip seam base close","blue red seam base close tip"]],
  [345,["rule red blue seal","rule:2 red blue small seal","small red rule:2 seal blue"],["rule:2 red blue seal","rule:2 red blue small:2 seal","red blue rule seal"]],
  [346,["star ray","star:2 ray","ray lower upper"],["ray star","ray star:2","upper ray"]],
  [347,["sky line red blue last lift","lift red line blue last sky","sky line blue red last lift"],["sky blue line red last lift","sky line blue last red lift"]],
  [348,["plate top bottom red","plate lens bottom red","lens:2 plate top red tail"],["plate lens:2 top red tail","plate lens:2 bottom red","plate lens top red"]],
  [349,["base arc join centre spot","join centre spot reserve base","arc:2 join centre spot reserve base"],["base reserve join centre spot","base join arc centre spot","arc:2 base join centre spot"]],
  [350,["back mist fix border guide","back mist:2 fix:2 border guide","guide back border mist fix"],["back mist:2 border fix:2 guide","back mist:2 fix border guide","back mist fix:2 border guide"]],
  [351,["k o b plate","k b o plate tip","k o plate b"],["k b plate o tip","k b o plate"]],
  [352,["ground o b k r p","r b k o:2 p ground","ground b o:2 p k r"],["ground b o k r p","r b k p o:2 ground","ground o k b r p"]],
  [353,["a k b d","k a b c d","c:2 a k b d"],["k a b d","k a b c:2 d","a b k d"]],
  [354,["line:1 mark","line mark point","line:2 mark point:3"],["line mark point:3","line:2 mark point","mark line point"]],
  [355,["long clamp red keep","clamp long restore red keep","keep long red clamp"],["clamp long red restore keep","clamp long restore:2 red keep","clamp long red keep"]],
  [356,["o b k x","b o k x bt","o k ot b x"],["b o k x ot","b k o x bt","o b ot k x"]],
  [357,["base blue black o tab heel","o black blue base tab heel","base black blue tab o heel"],["base o blue black heel tab","blue black o tab base heel","base tab black blue o heel"]],
  [358,["a b c d e","a b:2 c d e","e d a b c","d e a b:2 c"],["e d a b:2 c","b a c d e","a c b d e"]],
  [359,["red end band dark","end red band dark","blue:2 red end band dark","red blue end band dark"],["red end blue:2 band dark","red band end dark","red end dark band"]],
  [360,["start cloud code hinge edge last","hinge:2 start cloud code edge last","hinge last start code cloud edge"],["start hinge:2 cloud code edge last","start cloud code edge hinge last","start cloud code edge last hinge:2"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good)assert.ok(succeeds(i,s),s);
 for(const s of bad){const a=code(s);assert.equal(a.some((_,j)=>won(level(i),a.slice(0,j+1))),false,s);}
});

test('the relevant repair must still be available, not merely previously printed',()=>{
 assert.equal(canWin(339,'tail'),false);
 assert.equal(canWin(342,'roof','base','pin',mv('beam',2)),false);
 assert.equal(canWin(346,'ray', 'star'),false);
 assert.equal(canWin(349,'base','reserve'),false);
 assert.equal(canWin(353,'k','a'),true);
 assert.equal(canWin(360,'start',mv('hinge',2)),false);
 assert.notEqual(projected(350).key,projected(322).key);
});
