import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../.test-build/levels.js';
import {guide} from '../.test-build/guidance.js';
import {won} from '../.test-build/core.js';
import {restorations} from '../.test-build/restoration.js';
import {inkTrail,liftLayers} from '../.test-build/ink-trail.js';

test('every winning pass can be read, lifted and redone in all orders and restorations',()=>{
  let steps=0,sheets=0,overlaps=0,repeats=0,cuts=0;
  function verify(level,fixed){
    const path=[...fixed],base=fixed.length;
    while(!won(level,path)){
      const move=guide(level,path,true)?.move;
      assert.ok(move);
      path.push(move);
    }
    const record=JSON.stringify(path),n=level.target.length;
    const trail=inkTrail(level,path,base);
    assert.equal(trail.sheet.join(''),level.target.join(''));
    const hits=Array.from({length:n*n},()=>[]);
    // Forward projection from each unrotated stencil, independent of coverage().
    for(const [index,m] of path.entries()){
      const plate=level.plates.find(p=>p.id===m.id);
      assert.equal(trail.layers[index].locked,index<base);
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        if(plate.mask[y][x]!=='#')continue;
        let a=x,b=y;
        for(let r=0;r<m.turn;r++) [a,b]=[n-1-b,a];
        hits[a+b*n].push(index);
      }
    }
    assert.deepEqual(trail.hits,hits);
    assert.equal(hits[trail.focus].length,Math.max(...hits.map(h=>h.length)));
    for(const row of hits){
      if(row.length>1)overlaps++;
      if(row.some((k,i)=>i>0&&trail.layers[k].ink===trail.layers[row[i-1]].ink))repeats++;
    }
    for(let end=path.length;end>base;end--){
      for(let from=base;from<end;from++){
        const earlier=path.slice(end).reverse();
        const {keep,redo}=liftLayers(path.slice(0,end),base,from);
        assert.deepEqual(keep,path.slice(0,from));
        earlier.push(...redo);
        while(earlier.length)keep.push(earlier.pop());
        assert.deepEqual(keep,path);
        cuts++;
      }
    }
    assert.equal(liftLayers(path,base,base-1),undefined);
    assert.equal(JSON.stringify(path),record);
    steps+=path.length-base;
    sheets++;
  }
  for(const {level} of catalog.orders)verify(level,[]);
  for(const {level,fixed} of restorations(catalog))verify(level,fixed);
  assert.equal(steps,4339);
  assert.equal(sheets,1048);
  assert.ok(overlaps>0&&repeats>0);
  console.log('Layer inspection',JSON.stringify({sheets,steps,overlaps,repeats,cuts}));
});

test('focus starts on the wrong visible colour and cuts respect the base',()=>{
  const level=catalog.orders[1].level;
  const path=[{id:'square',turn:0},{id:'tower',turn:0}];
  const {focus,hits}=inkTrail(level,path,0);
  assert.equal(focus,4);
  assert.deepEqual(hits[4],[0,1]);
  for(const index of [-1,0,1.2,2,NaN])assert.equal(liftLayers(path,1,index),undefined);
  assert.equal(liftLayers(path,-1,0),undefined);
  assert.throws(()=>inkTrail(level,path,3));
  assert.throws(()=>inkTrail(level,[path[0],path[0]],0));
});
