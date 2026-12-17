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
const proof=fixture('ninth-campaign'), anchor=fixture('anchor-192');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...a)=>a.map(m=>typeof m==='string'?mv(m):m);
const win=(i,...a)=>won(level(i),path(...a));
const row=i=>profile(level(i),40_000,{sequences:true});
const projected=i=>decisiveProfile(level(i),row(i));
const marked=(i,...a)=>replay(level(i),path(...a));
const mismatch=(i,...a)=>marked(i,...a).reduce((n,c,j)=>n+Number(c!==level(i).target.join('')[j]),0);

test('192 raw anchors and three bounded series precede 216 canonical orders and targets',()=>{
  const prefix=levels.slice(0,216);
  assert.equal(prefix.length,216);
  assert.deepEqual(prefix.slice(0,192).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(192).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(24,27).map(c=>[c.definition.id,c.orders.length]),[
    ['proof-choices',8],['little-workshop',8],['second-edition',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,216);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,216);
});
for(const p of proof)test(p.id+' independent shortest recipe, real replay and near miss',()=>{
  const l=catalog.get(p.id).level;
  assert.ok(won(l,p.recipe));
  assert.equal(referencePaint(l,p.recipe),l.target.join(''));
  assert.equal(won(l,p.nearMiss),false);
  assert.equal(replay(l,p.nearMiss).join(''),referencePaint(l,p.nearMiss));
  const tray=l.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(l,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(l),[p.minLayers,p.distinctMinimumRecipes]);
});

test('IA-0193 wide route demands orange plus either one of two dark later prints',()=>{
  assert.ok(win(193,'bar','wide','dark','orange'));
  assert.ok(win(193,'dark','wide','bar','orange'));
  assert.ok(win(193,'dark','orange','bar','fine'));
  assert.equal(win(193,'dark','bar','wide','orange'),false);
  assert.equal(win(193,'orange','bar','wide','dark'),false);
});

test('IA-0194 the two usable angles attach to different covers',()=>{
  assert.ok(win(194,mv('paper',0),'line','lock','edge','upper'));
  assert.ok(win(194,'line',mv('paper',2),'lock','edge','upper'));
  assert.equal(win(194,'line',mv('paper',0),'lock','edge','upper'),false);
  assert.equal(win(194,'lock',mv('paper',2),'line','edge','upper'),false);
});

test('IA-0195 every successful path contains two deliberate temporary regressions',()=>{
  const order=['a','b','c','d','e'], r=row(195);
  assert.equal(r.orders,1);
  assert.deepEqual(r.plans[0].sequences,[order]);
  assert.deepEqual(Array.from({length:6},(_,i)=>mismatch(195,...order.slice(0,i))),[16,3,5,2,4,0]);
  assert.equal(win(195,'a','c','b','d','e'),false);
});

test('the middle workshop sustains a shorter and compact eight-order plateau',()=>{
  const min=(start,end)=>proof.filter(p=>Number(p.id.slice(3))>=start&&Number(p.id.slice(3))<=end).map(p=>p.minLayers);
  const total=(a,b)=>min(a,b).reduce((n,i)=>n+i,0);
  assert.deepEqual(min(201,208),[2,3,3,3,3,2,2,3]);
  assert.ok(levels.slice(200,208).every(l=>l.target.length<=4));
  assert.equal(total(201,208)/8,2.625);
  assert.equal(total(193,200)/8,4.75);
  assert.equal(total(209,216)/8,4.75);
});

test('IA-0203 rotation converts an either-later condition into a fixed one',()=>{
  for(const steps of [['o-a','blue','o-b'],['o-b','blue','o-a'],['blue','o-a','o-b']])
    assert.ok(win(203,...steps));
  assert.equal(win(203,'o-a','blue',mv('o-b',2)),false);
  assert.ok(win(203,mv('o-b',2),'blue','o-a'));
  assert.equal(win(203,'o-a','o-b','blue'),false);
});

test('IA-0205 wrong half-turn is repairable only before both covers',()=>{
  assert.ok(win(205,'a','b','redo'));
  assert.ok(win(205,'redo','a','patch'));
  assert.ok(win(205,mv('b',2),'a','redo','patch'));
  assert.equal(win(205,'a',mv('b',2),'redo','patch'),false);
  assert.equal(win(205,mv('b',2),'a','redo'),false);
});

test('IA-0207 repairs the reversed essential pair at one angle and permanently stains another',()=>{
  assert.ok(win(207,'a','b'));
  assert.ok(win(207,mv('trial',0),'a','b'));
  assert.ok(win(207,'a',mv('trial',1),'b'));
  assert.equal(win(207,'a',mv('trial',0),'b'),false);
  assert.equal(win(207,'b','a'),false);
  assert.ok(win(207,'b','a',mv('trial',1)));
  assert.equal(win(207,'b','a',mv('trial',0)),false);
});

test('IA-0209 two conflicting cells require opposite repair colors for opposite orders',()=>{
  assert.equal(win(209,'blue','red','edge'),false);
  assert.equal(win(209,'red','blue','edge'),false);
  assert.ok(win(209,'blue','red','blue-fix','edge'));
  assert.ok(win(209,'red','blue','red-fix','edge'));
  assert.equal(win(209,'blue','red','red-fix','edge'),false);
  assert.equal(win(209,'red','blue','blue-fix','edge'),false);
  assert.equal(win(209,'blue','red','edge','blue-fix'),false);
  assert.equal(win(209,'red','blue','edge','red-fix'),false);
  const recipes=row(209).plans.flatMap(p=>p.sequences.map(xs=>xs.join('/'))).sort();
  assert.deepEqual(recipes,['blue/red/blue-fix/edge','red/blue/red-fix/edge']);
  assert.notEqual(projected(209).key,projected(171).key);
});
test('IA-0212 replacement can follow the dark plate; IA-0214 replacement waits for another cover',()=>{
  assert.ok(win(212,'floor','z','pair','finish','edge'));
  assert.ok(win(212,'z','reserve','pair','finish','edge'));
  assert.equal(win(212,'z','floor','pair','finish','edge'),false);
  assert.equal(win(212,'z','pair','reserve','finish','edge'),false);
  assert.ok(win(214,'left','orbit','dark','mark','end'));
  assert.ok(win(214,'left','dark','backfill','mark','end'));
  assert.equal(win(214,'left','dark','mark','backfill','end'),false);
});

test('IA-0216 assembling the two pieces late avoids the short recipe dependency',()=>{
  assert.ok(win(216,'whole','base','mask','cap'));
  assert.ok(win(216,'base','mask','small-a','small-b','cap'));
  assert.ok(win(216,'base','mask','small-b','small-a','cap'));
  assert.equal(win(216,'base','mask','whole','cap'),false);
});

test('downgrade to 192 stores a new receipt and active prefix losslessly in both slots',()=>{
  const older=levels.slice(0,192), current=levels.slice(0,216), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,193))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0194';
  s.moves=solve(level(194)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0193'],undefined);
  assert.notEqual(down.levelId,'IA-0194');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const p=JSON.parse(files.get(k)).data.held.find(h=>h.id==='IA-0194');
    assert.deepEqual(p.value,{revision:1,moves:s.moves});
    const resumed=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(resumed.album,s.album);
    assert.ok(resumed.held.some(h=>h.id==='IA-0194'));
  }
});

test('IA-0202 early blue does not run out of options: a half-turn changes the required cover set',()=>{
  assert.equal(row(202).minimum,3);
  assert.equal(row(202).plans.length,3);
  assert.ok(win(202,'dark','blue','red'));
  assert.ok(win(202,mv('dark',1),'red','blue'));
  assert.ok(win(202,'blue',mv('dark',2),'red'));
  assert.equal(win(202,'blue',mv('dark',0),'red'),false);
  assert.equal(win(202,'blue',mv('dark',1),'red'),false);
  assert.equal(win(202,mv('dark',3),'blue','red'),false);
  assert.notEqual(projected(202).key,projected(116).key);
});