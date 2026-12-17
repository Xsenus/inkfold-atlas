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
const proof=fixture('tenth-campaign'), anchor=fixture('anchor-216');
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

test('216 preserved anchors and the next three groups result in 240 unique fixed orders',()=>{
  const prefix=levels.slice(0,240);
  assert.equal(prefix.length,240);
  assert.deepEqual(prefix.slice(0,216).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(216).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(27,30).map(c=>[c.definition.id,c.orders.length]),[
    ['marked-proof',8],['print-window',8],['city-prints',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,240);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,240);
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

test('IA-0217 one patch can handle two aligned faults, but no cross-column pair after the base',()=>{
  assert.ok(win(217,'base','a','b',mv('patch',0)));
  assert.ok(win(217,'base','c','d',mv('patch',2)));
  assert.equal(win(217,'base','a','b',mv('patch',2)),false);
  assert.equal(win(217,'base','c','d',mv('patch',0)),false);
  for(const p of ['a','b'])for(const q of ['c','d'])assert.equal(canWin(217,'base',p,q),false,p+'/'+q);
  assert.ok(win(217,'a','b','c','d','base','patch'));
  assert.equal(canWin(174,'base','probe-a','probe-b'),false); // Unlike either aligned pair above.
});

test('IA-0218 angle changes which of two different colored restorers is still required',()=>{
  assert.ok(win(218,'base','edge','dark',mv('trial',0),'pin','cover'));
  assert.ok(win(218,'base',mv('trial',2),'edge','dark','pin','cover'));
  assert.equal(canWin(218,'base','edge','dark',mv('trial',2)),false);
  assert.equal(win(218,'base','edge','dark','pin',mv('trial',0),'cover'),false);
});

test('IA-0219 one trial is harmless, one requires a later plate, one cannot be fixed',()=>{
  assert.ok(win(219,'frame',mv('proof',0),'orange','late'));
  assert.ok(win(219,mv('proof',3),'frame','orange','late'));
  assert.equal(canWin(219,'frame',mv('proof',3)),false);
  assert.equal(canWin(219,mv('proof',2)),false);
});

test('IA-0221 and 0222 repair different wrong prefixes, not a simple repaint of the last layer',()=>{
  assert.equal(win(221,'blue','under','k','low'),false);
  assert.ok(win(221,'blue','under','k',mv('fix',0),'low'));
  assert.equal(win(221,'blue','under','k',mv('fix',2),'low'),false);
  assert.equal(win(222,'red','dark','blue','edge'),false);
  assert.ok(win(222,'red','dark','blue',mv('repair',0),'edge'));
  assert.equal(win(222,'red','dark','blue','edge',mv('repair',0)),false);
});

test('the eight print-window boards keep exactly four tools instead of growing workload',()=>{
  const slice=levels.slice(224,232), rows=proof.slice(8,16);
  assert.ok(slice.every(l=>l.plates.length===4&&l.target.length===4));
  assert.deepEqual(rows.map(p=>p.minLayers),[3,3,4,3,4,4,4,3]);
  assert.ok(new Set(rows.map(p=>p.distinctMinimumRecipes)).size>=4);
});

test('IA-0225 wide arch needs both covers; the two small tilts each need a different one',()=>{
  assert.equal(row(225).plans.length,3);
  assert.ok(win(225,'broad','dark','red'));
  assert.ok(win(225,'dark',mv('upper',0),'red'));
  assert.ok(win(225,'red',mv('upper',2),'dark'));
  assert.equal(win(225,'dark','red','broad'),false);
  assert.equal(win(225,'red',mv('upper',0),'dark'),false);
  assert.equal(win(225,'dark',mv('upper',2),'red'),false);
});

test('IA-0226 salvages the reversed lamp and IA-0228 fixes only the orange side of the sign',()=>{
  assert.ok(win(226,mv('lamp',2),'trial','shade','pole'));
  assert.equal(win(226,'pole',mv('lamp',2),'trial','shade'),false);
  assert.ok(win(228,'dot','wide','line',mv('spare',0)));
  assert.equal(win(228,'line','wide','dot',mv('spare',0)),false);
  assert.equal(win(228,'dot','wide','line',mv('spare',2)),false);
  assert.notEqual(projected(228).key,projected(181).key);
});

test('IA-0227 one number turn must precede the dark mark, the other can be later',()=>{
  assert.ok(win(227,'base','blue',mv('tag',0),'dark'));
  assert.ok(win(227,'base','blue','dark',mv('tag',3)));
  assert.equal(win(227,'base','blue','dark',mv('tag',0)),false);
});

test('IA-0232 the narrow letter fits after the dark cover but not after the blue',()=>{
  assert.ok(win(232,'k','fine',mv('b',0)));
  assert.ok(win(232,'wide','k',mv('b',0)));
  assert.equal(win(232,'k','wide',mv('b',0)),false);
  assert.equal(win(232,'k',mv('b',0),'fine'),false);
});

test('IA-0237 the reserved print restores an already covered overlap in only one orientation',()=>{
  assert.ok(win(237,'body','a','b','end'));
  assert.ok(win(237,'body','b','a','end',mv('fix',0)));
  assert.equal(win(237,'body','b','a','end'),false);
  assert.equal(win(237,'body','b','a','end',mv('fix',2)),false);
});

test('IA-0240 a late lower half succeeds after both covers even though the whole print does not',()=>{
  assert.ok(win(240,'wide','blue','dark','cap'));
  assert.ok(win(240,'a','dark','blue','b','cap'));
  assert.equal(win(240,'dark','blue','wide','cap'),false);
  assert.equal(win(240,'dark','a','blue','b','cap'),false);
});

test('a downgrade to 216 preserves verified receipts and pending strokes through two saves',()=>{
  const older=levels.slice(0,216), current=levels.slice(0,240), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,217))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0218';
  s.moves=solve(level(218)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0217'],undefined);
  assert.notEqual(down.levelId,'IA-0218');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0218');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const restored=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(restored.album,s.album);
    assert.ok(restored.held.some(h=>h.id==='IA-0218'));
  }
});

test('IA-0220 a wide replacement needs a real extra corrective print after the already laid tile',()=>{
  assert.ok(win(220,'tile','thin','dark'));
  assert.equal(win(220,'tile','large','dark'),false);
  assert.equal(win(220,'large','tile','dark'),false);
  assert.ok(win(220,'tile','large','dark','repair'));
  assert.ok(win(220,'large','tile','thin','dark'));
  assert.notEqual(projected(220).key,projected(146).key);
});
