import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {catalog,levels} from '../.test-build/levels.js';
import {replay,won} from '../.test-build/core.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession} from '../.test-build/save.js';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {minimum} from './campaign-proof.mjs';

const anchor=JSON.parse(readFileSync(new URL('./fixtures/anchor-72.json',import.meta.url),'utf8'));
const proofs=JSON.parse(readFileSync(new URL('./fixtures/quaternary-campaign.json',import.meta.url),'utf8'));
const find=id=>catalog.get('IA-'+String(id).padStart(4,'0')).level;
const mv=(id,turn=0)=>({id,turn});

test('archive checkpoint 1-72 remains fixed; all 96 shapes and puzzles satisfy uniqueness',()=>{
  const checkpoint=levels.slice(0,96);
  assert.equal(checkpoint.length,96);
  assert.deepEqual(checkpoint.slice(0,72).map(level=>({id:level.id,sha256:createHash('sha256').update(JSON.stringify(level)).digest('hex')})),anchor);
  assert.deepEqual(checkpoint.slice(72).map(l=>l.id),proofs.map(p=>p.id));
  assert.deepEqual(catalog.chapters.slice(9,12).map(c=>[c.definition.id,c.orders.length]),[
    ['ghost-ink',8],['stencil-carousel',8],['last-proof',8]
  ]);
  assert.equal(new Set(campaignSignatures(checkpoint)).size,96);
  assert.equal(new Set(checkpoint.map(l=>canonical({...l,plates:[]}))).size,96);
});

for(const p of proofs)test(p.id+' authentic minimum and independent near miss',()=>{
  const level=catalog.get(p.id).level;
  assert.equal(referencePaint(level,p.recipe),level.target.join(''));
  assert.ok(won(level,p.recipe));
  assert.equal(won(level,p.nearMiss),false);
  assert.equal(replay(level,p.nearMiss).join(''),referencePaint(level,p.nearMiss));
  const tray=level.plates.map(t=>mv(t.id,t.turns[0]));
  assert.equal(tray.some((_,i)=>won(level,tray.slice(0,i+1))),false);
  assert.deepEqual(minimum(level),[p.minLayers,p.distinctMinimumRecipes]);
});

test('three tempo breaks reduce both minimum actions and physically different minimum recipes',()=>{
  for(const [prior,rest] of [[74,75],[82,83],[90,91]]){
    const make=id=>proofs.find(p=>p.id==='IA-'+String(id).padStart(4,'0'));
    assert.ok(make(prior).minLayers>make(rest).minLayers);
    assert.ok(make(prior).distinctMinimumRecipes>make(rest).distinctMinimumRecipes);
  }
});

test('IA-0077 substitute placements require different covers, not a universal finished ordering',()=>{
  const l=find(77), edge=mv('edge'),wide=mv('wide'),bent=mv('bent'),face=mv('face'),stamp=mv('inkdot');
  assert.ok(won(l,[edge,wide,face,stamp]));
  assert.ok(won(l,[face,bent,edge,stamp]));
  assert.equal(won(l,[edge,face,wide,stamp]),false);
  assert.equal(won(l,[edge,bent,face,stamp]),false);
});
test('IA-0081 lacks zero and half-turn; IA-0088 breaks a genuine three-edge precedence cycle',()=>{
  const arm=find(81);
  for(const t of [0,2]){
    assert.throws(()=>replay(arm,[mv('brace',t)]),/illegal/);
    assert.throws(()=>referencePaint(arm,[mv('brace',t)]),/invalid reference/);
  }
  const cycle=find(88), blue=mv('ink-blue'),orange=mv('ink-orange'),dark=mv('ink-dark'),cover=mv('flap');
  assert.ok(won(cycle,[blue,orange,dark,cover]));
  const blocked={...cycle,plates:cycle.plates.filter(p=>p.id!=='flap'),
    target:cycle.target.map((row,i)=>i===1?row.slice(0,3)+'B'+row.slice(4):row)};
  // a requires B < O, b requires O < K, and the hypothetical uncapped c requires K < B.
  assert.deepEqual(solve(blocked),{solution:null,nodes:16,exhausted:false});
  assert.equal(won(cycle,[cover,blue,orange,dark]),false);
});
test('IA-0089 needs the trial; IA-0090 requires either matching pair, not mixed halves',()=>{
  const trial=find(89), ground=mv('frame'),ink=mv('ink'),fix=mv('tag'),stamp=mv('trial');
  assert.ok(won(trial,[ground,ink,stamp,fix]));
  assert.equal(won(trial,[ground,ink,fix,stamp]),false);
  assert.equal(won(trial,[ground,ink,fix]),false);
  const pairs=find(90);
  for(const [a,b,outcome] of [['a1','b1',true],['a2','b2',true],['a1','b2',false],['a2','b1',false]])
    assert.equal(won(pairs,[mv('border'),mv(a),mv(b),mv('seal')]),outcome);
});
test('IA-0094 needs two covers to hide a trial; IA-0096 branches into different ordering graphs',()=>{
  const cover=find(94);
  const parts=['paper','margin','shade','tag'].map(id=>mv(id));
  assert.ok(won(cover,[mv('test'),...parts]));
  assert.equal(won(cover,[...parts.slice(0,2),mv('test'),...parts.slice(2)]),false);
  const end=find(96), base=mv('background'), left=mv('left-cap'), right=mv('right-cap'), ribbon=mv('ribbon'), seal=mv('seal');
  assert.ok(won(end,[base,mv('arrow',0),left,right,ribbon,seal]));
  assert.ok(won(end,[base,left,mv('arrow',1),right,ribbon,seal]));
  assert.equal(won(end,[base,left,mv('arrow',0),right,ribbon,seal]),false);
  assert.equal(won(end,[base,left,right,mv('arrow',1),ribbon,seal]),false);
  assert.equal(won(end,[base,mv('arrow',3),left,right,ribbon,seal]),false);
});

test('IA-0092 tests the same optional tool under two orientations rather than two fixed substitutes',()=>{
  const l=find(92),correct=[mv('frame'),mv('body'),mv('number')];
  assert.ok(won(l,[mv('trial'),...correct]));
  assert.equal(won(l,[mv('trial',2),...correct]),false);
  assert.equal(won(l,[...correct,mv('trial')]),false);
});

test('revision-2 wins and revision-1 receipts remain separate when opening a 72-order save at 96',()=>{
  const earlier=levels.slice(0,72), current=levels.slice(0,96);
  const legacy=JSON.parse(readFileSync(new URL('./fixtures/revisions-57-72-v1.json',import.meta.url),'utf8')).records;
  const session=fresh(earlier), files=new Map();
  const store={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
  for(const l of earlier)session.album[l.id]=solve(l).solution;
  session.levelId='IA-0072';
  session.moves=session.album[session.levelId].slice(0,2);
  session.held=legacy.map(e=>({kind:'album',id:e.level.id,value:{revision:1,moves:e.proof.recipe}}));
  assert.ok(saveSession(store,earlier,session));
  const loading=loadSession(store,current);
  assert.deepEqual(loading.s,session);
  assert.match(loading.warning,/сохранены отдельно/);
  loading.s.album['IA-0073']=solve(find(73)).solution;
  assert.ok(saveSession(store,current,loading.s));
  assert.deepEqual(loadSession(store,current).s.album,loading.s.album);
  assert.deepEqual(loadSession(store,current).s.held,session.held);
});
