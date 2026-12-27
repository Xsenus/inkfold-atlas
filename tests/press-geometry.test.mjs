import assert from 'node:assert/strict';
import test from 'node:test';
import {coverage,replay,won} from '../.test-build/core.js';
import {guide} from '../.test-build/guidance.js';
import {levels} from '../.test-build/levels.js';

test('every plate preserves preview order through four quarter turns',()=>{
  for(const level of levels)for(const {mask} of level.plates){
    const n=mask.length;
    let points=[];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(mask[y][x]==='#')points.push([x,y]);
    for(let turn=0;turn<4;turn++){
      assert.deepEqual(coverage(mask,turn),points.map(([x,y])=>y*n+x),level.id);
      points=points.map(([x,y])=>[n-1-y,x]);
    }
  }
});

test('translation happens after rotation and invalid transforms still fail',()=>{
  const mask=['#..','.#.','...'];
  assert.deepEqual(coverage(mask,1,-1,1),[4,6]);
  assert.throws(()=>coverage(mask,1,1,0),{name:'RangeError',message:'plate outside sheet'});
  for(const args of [[-1],[4],['1'],[0,0.1],[0,0,Infinity]]){
    assert.throws(()=>coverage(mask,...args),{name:'RangeError',message:'invalid transform'});
  }
});

test('mutating a mask, pose list or returned array never leaves a stale print or hint',()=>{
  const level=structuredClone(levels[0]),plate=level.plates[0],path=[{id:plate.id,turn:0}];
  assert.ok(won(level,path));
  coverage(plate.mask,0).length=0;
  replay(level,path).fill('.');
  assert.ok(won(level,path));
  plate.mask[0]='.#';
  plate.turns.push(3);
  assert.equal(won(level,path),false);
  const hint=guide(level,[],true);
  assert.equal(hint.move.turn,3);
  hint.move.turn=0;
  assert.equal(guide(level,[],true).move.turn,3);
  assert.ok(won(level,[{id:plate.id,turn:3}]));
  plate.turns.pop();
  assert.equal(guide(level,[],true),null);
  for(const invalid of [[...path,...path],[{id:'missing',turn:0}],[{id:plate.id,turn:3}]]){
    for(const f of [guide,won,replay])assert.throws(()=>f(level,invalid),{message:'illegal move'});
  }
});

test('direct replay handles oversize inputs and preserves prior joined comparisons',()=>{
  const level=structuredClone(levels[0]);
  level.plates=Array.from({length:33},(_,i)=>({...level.plates[0],id:'p-'+i}));
  const a={id:'p-0',turn:0},b={id:'p-32',turn:0};
  assert.ok(won(level,[a,b]));
  for(const path of [[a,b,a],[a,b,b]])assert.throws(()=>replay(level,path),{message:'illegal move'});
  level.plates[0].ink='BO';
  level.target=['BO.','..'];
  assert.ok(won(level,[a]));
  level.target=['BO','..'];
  assert.equal(won(level,[a]),false);
});
