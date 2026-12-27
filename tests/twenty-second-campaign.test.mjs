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
const proof=fixture('twenty-second-campaign'), anchor=fixture('anchor-504');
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

test('504 preserved anchors and the next three groups result in 528 unique fixed orders',()=>{
  const prefix=levels.slice(0,528);
  assert.equal(prefix.length,528);
  assert.deepEqual(prefix.slice(0,504).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(504).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(63,66).map(c=>[c.definition.id,c.orders.length]),[
    ['orchestra-parts',8],['bicycle-yard',8],['old-antennas',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,528);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,528);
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

test('a downgrade to 504 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,504), current=levels.slice(0,528), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,505))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0506';
  s.muted=false;
  s.patterns=false;
  s.moves=solve(level(506)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0505'],undefined);
  assert.notEqual(down.levelId,'IA-0506');
  assert.equal(down.muted,false);
  assert.equal(down.patterns,false);
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0506');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.equal(restored.muted,false);
    assert.equal(restored.patterns,false);
    assert.ok(restored.held.some(h=>h.id==='IA-0506'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));






test('six compact breaks, ten mid-length paths and eight longer reconstructions have verified minima',()=>{
 const hist=[3,4,5].map(n=>proof.filter(p=>p.minLayers===n).length);
 assert.deepEqual(hist,[6,10,8]);
 assert.deepEqual([505,509,513,518,521,525].map(i=>proof[i-505].minLayers),[3,3,3,3,3,3]);
 assert.deepEqual([505,509,513,518,521,525].map(i=>level(i).target.length),[4,4,4,3,4,3]);
 for(const i of [508,509,512,513,514,517,518,520,521,522,524,525]){
  const order=row(i);
  assert.equal(order.status,'complete');
  assert.ok(new Set(order.plans.map(p=>p.placements.map(v=>v.id).sort().join('|'))).size>1,i);
 }
});
const tested=[
  [505,["base b o","b base o short","o short:2 base b"],["b base o","b base short:2 o"]],
  [506,["b a line fix","up b fix a low","low:2 b fix a line"],["a b line fix","b fix a low","b a line low:2 fix"]],
  [507,["staff a b tie fix","staff b a tie alt fix"],["staff b a tie fix","staff b a alt fix tie"]],
  [508,["bar pace key sign","pace sign pin key","small:2 bar pace sign key"],["pace bar sign key","pace sign key pin","bar key pace sign"]],
  [509,["right p left","p:2 left right","left q right","right p:2 x left"],["right p:2 left","right q left","left p right"]],
  [510,["a b c fix","b fix wide a c"],["b fix a wide c","b fix a wide","b c a fix"]],
  [511,["u v wa wb mark","v wa u wb pin mark","u wa wb v pin:2 mark"],["v wa u wb mark","u wa wb v mark","wa wb u v pin mark","wa wb u v pin:2 mark"]],
  [512,["a b c d e","a d alt c e","b a d c e"],["a d b c e","a b e d c","a d c alt e"]],
  [513,["rim hub spoke","hub spoke narrow","hub rim spoke pin"],["hub rim spoke","hub spoke rim pin","spoke hub narrow"]],
  [514,["w rim beam patch","w beam short patch","w beam short wet patch"],["w beam rim patch","w beam patch short","beam w short patch"]],
  [515,["a b c rep","a c b loin rep","b loin:2 a c rep"],["a c b rep","a c b rep loin:2","b a rep:1 c"]],
  [516,["a b c d e","a c b reserve d e","b a e c d"],["a c b d e","a c b d reserve e","e a b c d"]],
  [517,["curve bottom cap low","bottom curve ribbon top","curve bottom cap ribbon top"],["curve bottom cap ribbon","curve cap bottom low","curve bottom ribbon"]],
  [518,["k o b","b k alt","seal:2 k o b"],["b k o","b alt k","k b:2 o"]],
  [519,["a b c d e","a c b d tip e","tip:2 b a d e c"],["a c b d e","a c b d tip:2 e","a b c e d"]],
  [520,["a b c d e","b c r d e","r:2 b a e d c"],["b c a d e","b c r:2 d e","c b r d e"]],
  [521,["a b c","c r b","tip:2 a b c"],["c a b","a c tip:2 b","c b r"]],
  [522,["a b c d","a c e d","a c b f d"],["a c b d","a c d e","c a e d"]],
  [523,["a b c:2 d","a c b d","a b d c:2 f","a b d c e"],["a b d c:2","a b d c f","a b d c:2 e"]],
  [524,["base met cap dot","base cap dot less","fix:1 less dot base cap"],["base cap dot met","cap base dot less","base cap less fix:1 dot"]],
  [525,["a b c","a c d","a c b spot:2"],["a c b","a c b spot","c d a"]],
  [526,["a c b d","a c b f e d","b d a c"],["c a b d","a c b f d","b a d:1 c"]],
  [527,["base body grid splice fix","base grid body splice fix","fork base grid body splice fix"],["base body splice grid fix","base body grid splice fix:2","base grid body fork fix"]],
  [528,["frame tail wall small seal","tail frame wall seal small","frame large tail wall small seal"],["frame tail wall large seal","frame wall tail small seal","frame large tail wall seal"]]
];
for(const [i,good,bad] of tested)test('IA-'+String(i).padStart(4,'0')+' contrasting routes and false prefixes',()=>{
 for(const s of good){
  const moves=code(s);
  assert.equal(moves.findIndex((_,j)=>won(level(i),moves.slice(0,j+1))),moves.length-1,s);
 }
 for(const s of bad){const moves=code(s);assert.equal(moves.some((_,j)=>won(level(i),moves.slice(0,j+1))),false,s);}
});
test('a repair may be available, spent too early, or insufficient for both early errors',()=>{
 assert.equal(canWin(505,'b','base'),true);
 assert.equal(canWin(505,'b',mv('short',2),'base'),false);
 assert.equal(canWin(511,'v','wa','u','wb'),true);
 assert.equal(canWin(511,'u','wa','wb','v'),true);
 assert.equal(canWin(511,'wa','wb','u','v'),false);
 assert.equal(canWin(517,'curve','bottom','cap','ribbon'),true);
 assert.equal(canWin(517,'curve','bottom','top','cap','ribbon'),false);
 assert.equal(canWin(523,'a','b','d',mv('c',2),'e'),true);
 assert.equal(canWin(523,'a','b','d',mv('c',2),'f','e'),true);
 assert.equal(canWin(525,'a','c','b'),true);
 assert.equal(canWin(525,'a','c','b',mv('spot',1)),false);
 assert.equal(canWin(527,'base','body','grid','splice'),true);
 assert.equal(canWin(527,'base','body','splice','grid'),false);
 assert.equal(canWin(528,'frame','large','tail','wall'),true);
 assert.equal(canWin(528,'frame','tail','wall','large'),false);
});
test('opposite witnesses require opposite repairs, not extra steps of an arbitrary colour',()=>{
 const leftBoth=code('wa wb u v pin mark');
 const rightBoth=code('wa wb u v pin:2 mark');
 const at=(id,moves,y,x)=>replay(level(id),moves)[(y-1)*level(id).target[0].length+x-1];
 assert.deepEqual([at(511,leftBoth,5,4),at(511,leftBoth,5,5)],['O','O']);
 assert.deepEqual([at(511,rightBoth,1,1),at(511,rightBoth,1,2)],['B','B']);
 assert.equal(at(523,code('a b d c'),1,3),'B');
 assert.equal(at(523,code('a b d c e'),1,3),'O');
 assert.equal(at(523,code('a b d c:2'),5,3),'B');
 assert.equal(at(523,code('a b d c:2 f'),5,3),'K');
});
test('the spokes match their declared colour, and chalk may start before the frame',()=>{
 const wheel=level(513);
 assert.ok(wheel.brief.includes('тёмная ступица, кирпичные спицы и синяя дуга'));
 assert.equal(wheel.plates.find(p=>p.id==='spoke').ink,'O');
 const l=level(518);
 assert.ok(l.note.startsWith('Рама идёт раньше выбранной прокладки'));
 assert.equal(won(l,code('b k alt')),true);
 assert.equal(won(l,code('b alt k')),false);
 assert.deepEqual(replay(l,code('b alt k')).flatMap((v,i)=>v===l.target.join('')[i]?[]:[i]),[3,4]);
});
