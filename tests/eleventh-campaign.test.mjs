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
const proof=fixture('eleventh-campaign'), anchor=fixture('anchor-240');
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

test('240 preserved anchors and the next three groups result in 264 unique fixed orders',()=>{
  const prefix=levels.slice(0,264);
  assert.equal(prefix.length,264);
  assert.deepEqual(prefix.slice(0,240).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(240).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(30,33).map(c=>[c.definition.id,c.orders.length]),[
    ['restorer-choices',8],['binding-tables',8],['interchange-prints',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,264);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,264);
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

test('a downgrade to 240 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,240), current=levels.slice(0,264), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,241))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0242';
  s.moves=solve(level(242)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0241'],undefined);
  assert.notEqual(down.levelId,'IA-0242');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0242');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0242'));
  }
});

test('contrasting short pauses follow longer orders rather than increase tray size',()=>{
  for(const [before,rest] of [[242,243],[247,248],[250,251],[259,260]]){
    assert.ok(proof[before-241].minLayers>=3,before);
    assert.equal(proof[rest-241].minLayers,rest===248?1:2,rest);
  }
  assert.equal(proof[260-241].distinctMinimumRecipes,4);
});

const code=s=>s.split(' ').map(v=>{const [id,t]=v.split(':');return mv(id,Number(t||0));});
const succeeds=(i,s)=>won(level(i),code(s));
const proves=(i,positives,negatives)=>{
  for(const s of positives)assert.equal(succeeds(i,s),true,s);
  for(const s of negatives)assert.equal(succeeds(i,s),false,s);
};

test('IA-0241 and IA-0246 choice moves a deadline between two different covers',()=>{
  proves(241,['foot north rim seal','rim south foot seal'],['rim north foot seal','foot south rim seal']);
  proves(246,['right body gap left thorn','left body:2 gap right thorn'],['left body gap right thorn','right body:2 gap left thorn']);
  assert.notEqual(projected(241).key,projected(246).key);
});

test('IA-0242 a reversed crossing needs a second color and wide repair must be before that color',()=>{
  proves(242,['plane bridge turn fine','plane turn bridge fine cut','plane turn bridge wide cut'],
    ['plane turn bridge fine','plane turn bridge cut wide']);
});

test('IA-0243 recovery differs from IA-0248 assembling a header or stamping it in one pass',()=>{
  proves(243,['notch line','notch:2 line tip','tip line'],['notch:2 line']);
  proves(248,['whole:2','part-a part-b:1','part-b:1 part-a'],['whole','part-a','part-b:1','part-a part-b']);
  assert.equal(canWin(248,'whole'),false);
  assert.equal(canWin(248,'part-b'),false);
  assert.notEqual(projected(248).key,projected(181).key);
});

test('IA-0245, IA-0257 and IA-0259 actually restore earlier faults, but only before a conflicting later layer',()=>{
  proves(245,['cover label number pin','cover number label trim pin'],['cover number label trim:2 pin','cover number label pin']);
  proves(257,['old cross road sign join','old cross road join sign patch'],['old cross road join sign','old cross road join sign patch:2']);
  proves(259,['bank long dock tile','bank dock long early tile'],['bank dock long tile early','bank dock long tile']);
});

test('IA-0247 and IA-0251 a hidden proof on time is distinct from an unfixable orientation',()=>{
  proves(247,['field bar name','field bar name trace orange','field bar name trace:2 blue'],
    ['field bar name trace blue','field bar name trace:2 orange']);
  assert.equal(canWin(247,mv('trace',1)),false);
  proves(251,['a b','b a','mark a b'],['mark:2 a b','a mark b','b mark a']);
  assert.equal(canWin(251,mv('mark',2)),false);
});

test('IA-0253 the cross changes which side of the support it needs; IA-0264 halves straddle a dark edge',()=>{
  proves(253,['rod cross rim','rim cross:1 rod pin','cross:1 rim rod pin'],
    ['rim rod cross','rod cross:1 rim pin','rim cross:1 rod','rim cross:1 rod pin:2','rim cross:1 pin rod']);
  assert.notEqual(projected(253).key,projected(240).key);
  proves(264,['dark wide red edge','first dark red second edge','first red dark second edge','first dark second edge red'],
    ['first red dark wide edge','dark first red second edge','first second dark red edge']);
});

test('IA-0254 two printable angles and two irreparable paper marks, with real forced orientations elsewhere',()=>{
  proves(254,['gold spin b red end','gold:3 spin b red end'],['gold:1 spin b red end','gold:2 spin b red end']);
  assert.equal(canWin(254,mv('gold',1)),false);
  assert.equal(canWin(254,mv('gold',2)),false);
  proves(255,['blue dark:2 line id','dark:2 blue line id'],['blue dark line id','blue dark:2 id line']);
  proves(262,['black long orange blue mid tag','black long orange blue tag mid'],
    ['black long orange:3 blue mid tag','black long blue orange mid tag']);
});

test('IA-0260 wrong wide-wide order is salvageable only by trimming in the first color',()=>{
  proves(260,['b-wide k-thin','k-wide b-thin','b-thin k-thin','k-thin b-thin',
    'b-wide k-wide b-thin','k-wide b-wide k-thin'],
    ['b-wide k-wide','k-wide b-wide','b-wide k-wide k-thin','k-wide b-wide b-thin',
     'k-thin b-wide','b-thin k-wide']);
  assert.notEqual(projected(260).key,projected(208).key);
});

test('IA-0261 a single reserve covers either pair of overwritten roof cells, but cannot rescue both',()=>{
  proves(261,['left right roof end','left roof right cap:2 end','right roof left cap end'],
    ['left roof right cap end','right roof left cap:2 end']);
  assert.equal(canWin(261,'roof','left','right'),false);
});

test('IA-0263 unlike an optional proof, the pointer is necessary; each late pose selects its own repair',()=>{
  proves(263,['blue p dark check','blue dark p r2 check','blue dark p:2 r1 check'],
    ['blue dark check','blue dark p check','blue dark p:2 r2 check','blue dark p r1 check']);
  assert.equal(canWin(263,'blue','dark','check',mv('p',2),'r2'),true); // Unspent blue repair is still available.
  assert.equal(canWin(263,'blue','dark','check','r1',mv('p',2)),false);
});

const mismatch=(id,steps)=>{
  const l=level(id), n=l.target.length, target=l.target.join('');
  return replay(l,code(steps)).flatMap((paint,i)=>
    paint===target[i]?[]:[[i%n+1,Math.floor(i/n)+1,paint,target[i]]]);
};
test('the visible hints name the actual damaged rows for IA-0252 and IA-0261',()=>{
  assert.deepEqual(mismatch(252,'rim:2 letter dark mark'),[[2,1,'.','O'],[1,2,'.','O'],[4,2,'O','.']]);
  assert.equal(canWin(252,mv('rim',2)),false);
  assert.deepEqual(mismatch(261,'right roof left end'),[[3,2,'B','K'],[4,2,'B','K']]);
  assert.deepEqual(mismatch(261,'left roof right end'),[[2,4,'O','K'],[3,4,'O','K']]);
});
