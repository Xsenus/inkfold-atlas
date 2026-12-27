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
const proof=fixture('twelfth-campaign'), anchor=fixture('anchor-264');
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

test('264 preserved anchors and the next three groups result in 288 unique fixed orders',()=>{
  const prefix=levels.slice(0,288);
  assert.equal(prefix.length,288);
  assert.deepEqual(prefix.slice(0,264).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(264).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(33,36).map(c=>[c.definition.id,c.orders.length]),[
    ['fog-harbour',8],['weather-office',8],['after-last-tram',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,288);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,288);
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

test('a downgrade to 264 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,264), current=levels.slice(0,288), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,265))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0266';
  s.moves=solve(level(266)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0265'],undefined);
  assert.notEqual(down.levelId,'IA-0266');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0266');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0266'));
  }
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));
const proves=(i,positives,negatives)=>{
  for(const s of positives)assert.equal(succeeds(i,s),true,s);
  for(const s of negatives)assert.equal(succeeds(i,s),false,s);
};

test('the port and weather desk have two-move pauses and a short lighted frame interrupts longer street orders',()=>{
  for(const id of [267,276])assert.equal(proof[id-265].minLayers,2);
  assert.equal(proof[283-265].minLayers,3);
  for(const id of [266,275,282]) assert.ok(proof[id-265].minLayers>=4);
});

test('IA-0265 depending on angle, the spare repairs early marks before or after the orange bridge',()=>{
  proves(265,['body water marks bridge','body marks water repair bridge','body marks water bridge repair:2','marks body water repair:2 bridge'],
    ['body marks water bridge repair','marks body water repair bridge']);
});

test('IA-0268 lower rail and blue shutter commute under the orange stop',()=>{
  proves(268,['upper blue lower prop red','lower upper blue prop red'],
    ['upper prop blue lower red','upper blue red lower prop']);
});

test('IA-0267 two equal blue frames can be laid in any order but cannot leave the same hole',()=>{
  proves(267,['lamp-a lamp-b:1','lamp-b:1 lamp-a','lamp-a:2 lamp-b:3'],
    ['lamp-a lamp-b','lamp-a:2 lamp-b:2']);
  assert.notEqual(projected(267).key,projected(251).key);
});

test('IA-0270 line mistakes can occur separately or simultaneously, each requiring a different color',()=>{
  proves(270,['k o b','k b o r','o k b rs','b o k r rs','b o k rs r'],
    ['k b o','o k b','b o k r','b o k rs']);
});

test('IA-0271 horizontal ticks can be covered by the second blue line while the vertical one needs a pin',()=>{
  proves(271,['a k:1 b','a k b pin','k:1 b pin'],['a k b','a b k:1','b k:1 pin']);
  assert.notEqual(projected(271).key,projected(263).key);
});

test('IA-0274 and IA-0276 a working rotation does not remove the need for proper order',()=>{
  proves(274,['case hand tick base'],['case hand:1 tick base','case hand tick:2 base','case hand base tick']);
  proves(276,['red:1 blue'],['blue red:1','trim:3 blue','red blue']);
  assert.equal(canWin(276,mv('red',0)),false);
});

test('IA-0275 and IA-0277 the reserved dark print is viable after a real wrong order',()=>{
  proves(275,['o b edge dark','o dark b edge patch','o b dark edge patch'],['o dark b edge patch:2','o dark b patch edge']);
  proves(277,['arc dark red fix num','dark arc red fix num reserve'],
    ['arc dark fix red num','arc dark red num fix','dark arc red fix num','dark arc red fix num reserve:2']);
});

test('IA-0278 the orange deadline changes with turn; the dark cover is still required later',()=>{
  proves(278,['needle k stem o tail','o needle:2 k stem tail','needle:2 k stem o tail'],
    ['o needle k stem tail','o k needle:2 stem tail']);
});

test('IA-0281 the wide key is compatible with either blue correction, but not with both already printed',()=>{
  proves(281,['rail track key end','rail track fat end','rail end fat track'],
    ['rail track end fat','key rail track end']);
  assert.equal(canWin(281,'rail','track','end','fat'),false);
});

test('IA-0283 a right rotated trace must be buried, then one top cell of orange can be recovered',()=>{
  proves(283,['window warm k','warm window spare k','warm:2 window k spare'],
    ['warm:2 window k','window warm:2 spare k','window warm:2 k']);
});

test('IA-0285 the wrong side of the turn cannot replace the late spare; IA-0288 has a legal late lower line',()=>{
  proves(285,['start path dark finish seal','start path finish dark repair seal'],
    ['start path finish dark seal','start path dark:2 finish seal']);
  proves(288,['base lower bracket blue tag end','base blue bracket tag lower end'],
    ['base blue lower tag bracket end','base blue lower bracket end tag']);
});

const differences=(id,s)=>{
  const l=level(id), n=l.target.length, target=l.target.join('');
  return replay(l,code(s)).flatMap((c,i)=> c===target[i]?[]:[[i%n+1,Math.floor(i/n)+1,c,target[i]]]);
};
test('IA-0270 physical repair cells match the top and bottom of the journal',()=>{
  assert.deepEqual(differences(270,'k b o'),[[4,3,'O','B'],[2,4,'O','B'],[3,4,'O','B']]);
  assert.deepEqual(differences(270,'o k b'),[[4,1,'K','O']]);
});

test('IA-0271 the extra blue pin is really the top signal rather than a generic repair',()=>{
  assert.deepEqual(differences(271,'a k b'),[[2,1,'K','B']]);
});

test('IA-0286 complementary letters straddle the frame rather than allowing the second anywhere',()=>{
  proves(286,['a blue b:2','b blue a:2'],
    ['blue a b:2','blue b a:2','a:2 b blue','b:2 a blue','a blue b','a:2 blue b:2']);
  assert.notEqual(projected(286).key,projected(267).key);
  assert.notEqual(projected(286).key,projected(111).key);
});
