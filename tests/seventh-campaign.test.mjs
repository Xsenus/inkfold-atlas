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
const proof=fixture('seventh-campaign'), anchor=fixture('anchor-144');
const level=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});
const path=(...steps)=>steps.map(m=>typeof m==='string'?mv(m):m);
const win=(i,...steps)=>won(level(i),path(...steps));
const row=i=>profile(level(i),40_000,{sequences:true});
const projected=i=>decisiveProfile(level(i),row(i));

test('the 144 anchors and target/campaign uniqueness survive the next three series',()=>{
  const prefix=levels.slice(0,168);
  assert.equal(prefix.length,168);
  assert.deepEqual(prefix.slice(0,144).map(l=>({id:l.id,sha256:createHash('sha256').update(JSON.stringify(l)).digest('hex')})),anchor);
  assert.deepEqual(prefix.slice(144).map(l=>l.id),proof.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(18,21).map(c=>[c.definition.id,c.orders.length]),[
    ['trial-press',8],['register-table',8],['edition-layout',8]
  ]);
  assert.equal(new Set(campaignSignatures(prefix)).size,168);
  assert.equal(new Set(prefix.map(l=>canonical({...l,plates:[]}))).size,168);
});

for(const p of proof)test(p.id+' fixed optimum and independently painted negative',()=>{
  const l=catalog.get(p.id).level;
  assert.ok(won(l,p.recipe));
  assert.equal(referencePaint(l,p.recipe),l.target.join(''));
  assert.equal(won(l,p.nearMiss),false);
  assert.equal(replay(l,p.nearMiss).join(''),referencePaint(l,p.nearMiss));
  const tray=l.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(l,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(l),[p.minLayers,p.distinctMinimumRecipes]);
});

test('IA-0145 winning prefix must increase mismatches before the next counter-print',()=>{
  const l=level(145), steps=path('blue','orange','restore');
  const count=r=>replay(l,r).reduce((n,c,i)=>n+Number(c!==l.target.join('')[i]),0);
  assert.equal(count(steps.slice(0,1)),3);
  assert.equal(count(steps.slice(0,2)),4);
  assert.equal(count(steps),0);
  assert.equal(row(145).orders,1);
  assert.equal(win(145,'blue','restore','orange'),false);
});

test('IA-0147 accepts both optional probes if each is before its own cover',()=>{
  assert.ok(win(147,'blue','base','orange','shade'));
  assert.ok(win(147,'orange','blue','base','shade'));
  assert.equal(win(147,'base','blue','orange','shade'),false);
  assert.equal(win(147,'blue','base','shade','orange'),false);
  assert.equal(win(147,mv('orange',3),'blue','base','shade'),false);
});

test('IA-0149, IA-0157 and IA-0165 each give distinct two-print rests',()=>{
  for(const i of [149,157,165]){
    assert.equal(row(i).minimum,2);
    assert.ok(row(i-1).minimum>=3);
    assert.ok(row(i+1).minimum>=4);
  }
  assert.notEqual(projected(149).key,projected(116).key);
  assert.ok(win(149,mv('tag',1),'small'));
  assert.equal(win(149,'tag','small'),false);
  assert.ok(win(157,'dark','blue','spot'));
  assert.equal(win(157,'dark','blue','wrong'),false);
  assert.ok(win(165,'blue','orange'));
  assert.equal(win(165,'orange','blue'),false);
  assert.equal(win(165,'blue',mv('orange',2)),false);
});

test('IA-0150 permits two last-writers where IA-0136 required a fixed predecessor',()=>{
  assert.notEqual(projected(150).key,projected(136).key);
  assert.ok(win(150,'lower','top','upper','thread'));
  assert.ok(win(150,'thread','upper','lower','top'));
  assert.equal(win(150,'lower','thread','top','upper'),false);
  assert.equal(win(150,'top','upper','thread','lower'),false);
});

test('IA-0151 rotation changes whether an already printed top mark can be recovered',()=>{
  assert.ok(win(151,'dot','track',mv('pivot',0),'burn'));
  assert.equal(win(151,'dot','track',mv('pivot',2),'burn'),false);
  assert.ok(win(151,'track','dot',mv('pivot',2),'burn'));
  assert.equal(win(151,'track','dot','burn',mv('pivot',2)),false);
});

test('IA-0153 three interchangeable tools assign two different prerequisites or neither',()=>{
  assert.equal(row(153).plans.length,3);
  assert.ok(win(153,'whole','dark','blue'));
  assert.ok(win(153,'fold','blue','dark'));
  assert.ok(win(153,'blue','dark','thin'));
  assert.equal(win(153,'dark','whole','blue'),false);
  assert.equal(win(153,'blue','fold','dark'),false);
  assert.equal(win(153,'dark','blue',mv('thin',2)),false);
});

test('IA-0154 swaps the right cover according to which of two identical arrows turned',()=>{
  assert.ok(win(154,mv('we',0),'upper',mv('ea',2),'down'));
  assert.ok(win(154,mv('ea',0),'upper',mv('we',2),'down'));
  assert.equal(win(154,mv('we',0),mv('ea',0),'upper','down'),false);
  assert.equal(win(154,'upper',mv('we',0),mv('ea',2),'down'),false);
});

test('IA-0161 trial needs both later covers, while IA-0162 has two repairs of different bad prefixes',()=>{
  assert.ok(win(161,'wide','form','top','low'));
  assert.equal(win(161,'form','wide','top','low'),false);
  assert.equal(win(161,mv('wide',1),'form','top','low'),false);
  assert.equal(win(161,mv('wide',3),'form','top','low'),false);
  const a=['bar','base','shade'],b=['base','shade','bar'];
  assert.equal(win(162,...a),false);
  assert.equal(win(162,...b),false);
  assert.ok(win(162,...a,'extra-o'));
  assert.ok(win(162,...b,'extra-k'));
  assert.equal(win(162,...a,'extra-k'),false);
  assert.equal(win(162,...b,'extra-o'),false);
});

test('IA-0167 both secondary branches must finish; IA-0168 has a longer split assembly',()=>{
  assert.ok(win(167,'base','riser','shade','edge','lower'));
  assert.ok(win(167,'base','riser','edge','shade','lower'));
  assert.equal(win(167,'base','riser','edge','lower','shade'),false);
  assert.ok(win(168,'main','spine','cap','tag'));
  assert.ok(win(168,'piece-a','piece-b','spine','cap','tag'));
  assert.equal(win(168,'piece-a','spine','cap','piece-b','tag'),false);
});

test('144-order restore and rollback keep all old receipts plus new progress in both slots',()=>{
  const older=levels.slice(0,144), current=levels.slice(0,168), s=fresh(current), files=new Map();
  const storage={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of current.slice(0,145))s.album[l.id]=solve(l).solution;
  s.levelId='IA-0146';
  s.moves=solve(level(146)).solution.slice(0,2);
  assert.ok(saveSession(storage,current,s));
  const down=loadSession(storage,older).s;
  assert.equal(down.album['IA-0145'],undefined);
  assert.notEqual(down.levelId,'IA-0146');
  assert.ok(saveSession(storage,older,down));
  assert.ok(saveSession(storage,older,down));
  for(const k of SLOTS){
    const data=JSON.parse(files.get(k)).data;
    assert.deepEqual(data.held.find(h=>h.id==='IA-0146').value,{revision:1,moves:s.moves});
    const reverted=loadSession({getItem:key=>key===k?files.get(k):null},current).s;
    assert.deepEqual(reverted.album,s.album);
    assert.ok(reverted.held.some(h=>h.id==='IA-0146'));
  }
});
