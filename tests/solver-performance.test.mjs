import assert from 'node:assert/strict';
import test from 'node:test';
import {levels} from '../.test-build/levels.js';
import {referencePaint,solve} from '../.test-build/solver.js';
import {replay,won} from '../.test-build/core.js';
import {solveBaseline} from './fixtures/solver-baseline-70c50c1.mjs';

test('caching footprints preserves the exact recipe, node count and exhaustion on all fixed levels',()=>{
  for(const level of levels){
    const expected=solveBaseline(level);
    const actual=solve(level);
    assert.deepEqual(actual,expected,level.id);
    assert.ok(won(level,actual.solution),level.id);
    assert.equal(referencePaint(level,actual.solution),replay(level,actual.solution).join(''),level.id);
  }
});
test('budget boundaries do not change at entry, immediately before success, or after success',()=>{
  for(const id of ['IA-0003','IA-0088','IA-0112','IA-0115']){
    const level=levels.find(l=>l.id===id), witness=solveBaseline(level);
    for(const cap of new Set([1,2,witness.nodes-1,witness.nodes,witness.nodes+1].filter(n=>n>0))){
      assert.deepEqual(solve(level,cap),solveBaseline(level,cap),id+'/'+cap);
    }
  }
  for(const cap of [0,-1,1.5,Infinity])assert.throws(()=>solve(levels[0],cap),/invalid budget/);
});
test('an impossible precedence cycle stays impossible; a too-short search still reports exhaustion',()=>{
  const l=levels.find(a=>a.id==='IA-0088');
  const cycle={...l,plates:l.plates.filter(p=>p.id!=='flap'),
    target:l.target.map((row,i)=>i===1?row.slice(0,3)+'B'+row.slice(4):row)};
  assert.deepEqual(solve(cycle),{solution:null,nodes:16,exhausted:false});
  assert.deepEqual(solve(cycle,15),{solution:null,nodes:15,exhausted:true});
  assert.deepEqual(solve(cycle,16),solveBaseline(cycle,16));
});
