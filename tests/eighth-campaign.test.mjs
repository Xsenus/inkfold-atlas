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
const proof=fixture('eighth-campaign'), anchor=fixture('anchor-168');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...a)=>a.map(m=>typeof m==='string'?mv(m):m);
const win=(i,...a)=>won(level(i),path(...a));
const row=i=>profile(level(i),40_000,{sequences:true});
const projected=i=>decisiveProfile(level(i),row(i));
const marked=(i,...a)=>replay(level(i),path(...a));
const mismatch=(i,...a)=>marked(i,...a).reduce((n,c,j)=>n+Number(c!==level(i).target.join('')[j]),0);

// Search from a player-chosen prefix with the gameplay renderer and
// no shortcuts: plate availability is part of the remaining state.
function anyContinuation(i,...prefix){
  const l=level(i), start=path(...prefix);
  function visit(moves){
    if(won(l,moves))return true;
    const used=new Set(moves.map(m=>m.id));
    return l.plates.some(p=>!used.has(p.id)&&p.turns.some(t=>visit([...moves,mv(p.id,t)])));
  }
  return visit(start);
}

test('all 168 anchors survive the next three fixed series and 192 distinct boards',()=>{
  const prefix=levels.slice(0,192);
  assert.equal(prefix.length,192);
  assert.deepEqual(prefix.slice(0,168).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(168).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(21,24).map(c=>[c.definition.id,c.orders.length]),[
    ['type-inventory',8],['checkpoint-sheet',8],['edition-proofs',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,192);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,192);
});
for(const p of proof)test(p.id+' fixed minimum, engine replay, distinct false route',()=>{
  const l=catalog.get(p.id).level;
  assert.ok(won(l,p.recipe));
  assert.equal(referencePaint(l,p.recipe),l.target.join(''));
  assert.equal(won(l,p.nearMiss),false);
  assert.equal(replay(l,p.nearMiss).join(''),referencePaint(l,p.nearMiss));
  const tray=l.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(l,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(l),[p.minLayers,p.distinctMinimumRecipes]);
});

test('same board, different remaining tools: IA-0169 is unrecoverable, IA-0171 has a spare',()=>{
  assert.deepEqual(marked(169,'plain'),marked(169,'pivot'));
  assert.ok(anyContinuation(169,'plain'));
  assert.equal(anyContinuation(169,'pivot'),false);
  assert.ok(win(169,mv('pivot',2),'stop','plain'));
  assert.deepEqual(marked(171,'a'),marked(171,'b'));
  assert.ok(win(171,'a','prep','spare','o','end'));
  assert.ok(win(171,'b','prep',mv('a',2),'o','end'));
  assert.equal(win(171,'a','prep','o','spare','end'),false);
  assert.equal(win(171,'a','prep','end','spare','o'),false);
});

test('IA-0172 collapses the safe equivalent rotation but not the other geometry',()=>{
  assert.deepEqual(marked(172,mv('dash',0)),marked(172,mv('dash',2)));
  assert.notDeepEqual(marked(172,mv('dash',0)),marked(172,mv('dash',1)));
  assert.ok(win(172,mv('dash',2),'stop',mv('edge',2)));
  assert.equal(win(172,mv('dash',1),'stop',mv('edge',2)),false);
  assert.equal(win(172,mv('dash',0),mv('edge',2),'stop'),false);
});

test('IA-0174 is a single-patch choice; IA-0178 can fix both late stains if the auxiliary plate was saved',()=>{
  assert.ok(win(174,'base','probe-a',mv('patch',0)));
  assert.ok(win(174,'base','probe-b',mv('patch',2)));
  assert.equal(anyContinuation(174,'base','probe-a','probe-b'),false);
  assert.ok(win(174,'probe-a','probe-b','base','patch'));
  assert.ok(win(178,'first','blue','dark','underline',mv('correct',2)));
  assert.equal(anyContinuation(178,'first','underline','blue','dark'),false);
  assert.ok(win(178,'first','underline','dark',mv('correct',2)));
  assert.equal(win(178,'first','blue','dark','underline',mv('correct',0)),false);
});

test('IA-0177 equal mismatch counts do not imply equal recoverability',()=>{
  const a=[mv('base'),mv('trial',0)], b=[mv('base'),mv('trial',2)];
  assert.equal(mismatch(177,...a),2);
  assert.equal(mismatch(177,...b),2);
  assert.ok(anyContinuation(177,...a));
  assert.equal(anyContinuation(177,...b),false);
});

test('IA-0181 precise repair depends on which broad turn followed the cover',()=>{
  for(const turn of [0,2]){
    assert.ok(win(181,mv('turn',turn),'cap'));
    assert.equal(win(181,'cap',mv('turn',turn)),false);
    assert.ok(win(181,'cap',mv('turn',turn),mv('repair',turn)));
    assert.equal(win(181,'cap',mv('turn',turn),mv('repair',2-turn)),false);
  }
});

test('IA-0182 spent setup can be completely invisible and still rule out a win',()=>{
  const safe=['stop','body'],unsafe=['regulator','body'];
  assert.deepEqual(marked(182,...safe),marked(182,...unsafe));
  assert.ok(anyContinuation(182,...safe));
  assert.equal(anyContinuation(182,...unsafe),false);
  assert.ok(win(182,...safe,mv('regulator',2),'refine'));
});

test('IA-0185 split route makes the right half independent, unlike the short forced pair in IA-0137',()=>{
  assert.equal(projected(185).key,projected(137).key);
  assert.ok(win(185,'a','b','stamp'));
  assert.ok(win(185,'right','a','b','left'));
  assert.ok(win(185,'right','b','a','left'));
  assert.equal(win(185,'right','left','a','b'),false);
});

test('IA-0188 optional wedge position changes the relative deadline for the right flap',()=>{
  assert.ok(win(188,'l',mv('trial',0),'r','edge'));
  assert.ok(win(188,'l','r',mv('trial',2),'edge'));
  assert.equal(win(188,'l','r',mv('trial',0),'edge'),false);
  assert.equal(win(188,'l','edge',mv('trial',2),'r'),false);
});

test('IA-0189 rotates two plates and allows either later covering print at the shared spot',()=>{
  assert.ok(win(189,'pin',mv('a',2),'b'));
  assert.ok(win(189,'b',mv('a',2),'pin'));
  assert.equal(win(189,'b','pin',mv('a',2)),false);
  assert.equal(win(189,'pin','a','b'),false);
});

test('IA-0192 keeps a complete longer assembly and does not accept the wrong bench stop',()=>{
  assert.ok(win(192,'sheet','wide','o','end'));
  assert.ok(win(192,'sheet','small-a','small-b','o','end'));
  assert.equal(win(192,'sheet','o','small-a','small-b','end'),false);
  assert.equal(win(192,'sheet','wide','o',mv('end',1)),false);
});

test('the 168-order version retains originals and rejects false credit for an unknown next order',()=>{
  const older=levels.slice(0,168), current=levels.slice(0,192), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,169))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0170';
  s.moves=solve(level(170)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0169'],undefined);
  assert.notEqual(down.levelId,'IA-0170');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    assert.deepEqual(JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0170').value,{revision:1,moves:s.moves});
    const reverted=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(reverted.album,s.album);
    assert.ok(reverted.held.some(h=>h.id==='IA-0170'));
  }
});

test('IA-0173 has a short correct turn and a genuinely repairable alternative turn',()=>{
  const bad=[mv('a',3),mv('b',2)];
  assert.equal(row(173).minimum,2);
  assert.ok(win(173,mv('a',1),mv('b',2)));
  assert.equal(win(173,mv('b',2),mv('a',1)),false);
  assert.notEqual(canonical(level(173)),canonical(level(165)));
  assert.equal(mismatch(173,...bad),1);
  assert.ok(win(173,...bad,mv('repair',0)));
  assert.equal(win(173,...bad,mv('repair',2)),false);
  assert.ok(anyContinuation(173,mv('a',3)));
});

test('IA-0178 two visible probe coordinates and their correct covering positions',()=>{
  const l=level(178);
  assert.equal(marked(178,'blue').findIndex(c=>c==='B'),7);
  assert.equal(marked(178,'dark').findIndex(c=>c==='K'),17);
  assert.equal(marked(178,'underline')[7],'O');
  assert.equal(marked(178,mv('correct',2))[17],'O');
  assert.equal(marked(178,mv('correct',0))[17],'.');
});
