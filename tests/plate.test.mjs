import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../.test-build/levels.js';
import {restorations} from '../.test-build/restoration.js';
import {clearGrip,onSheet,rotationArc,stencil} from '../.test-build/plate.js';
import {rubbing} from '../.test-build/rubbing.js';
import {replay} from '../.test-build/core.js';

test('each handle, tray angle and held stamp matches its independent stencil and printed cells',()=>{
  let sheets=0,plates=0,turns=0,racks=0;
  function check(level,base){
    const n=level.target.length;
    const before=replay(level,base);
    sheets++;
    for(const plate of level.plates){
      if(base.some(m=>m.id===plate.id))continue;
      plates++;
      if(plate.turns.length>1)racks++;
      for(const angle of plate.turns){
        let mask=plate.mask;
        for(let k=0;k<angle;k++)mask=mask.map((_,x)=>mask.map(row=>row[x]).reverse().join(''));
        const expected=Array.from(mask.join(''),c=>c==='#'?plate.ink:'.');
        const cells=stencil(plate,angle);
        assert.deepEqual(cells,expected);
        const move={id:plate.id,turn:angle};
        const after=cells.map((c,i)=>c==='.'?before[i]:c);
        assert.equal(after.length,n*n);
        assert.deepEqual(rubbing(level,before,move).cells,after);
        assert.deepEqual(replay(level,[...base,move]),after);
        for(const previous of plate.turns){
          const arc=rotationArc(previous,angle);
          assert.ok(Math.abs(arc)<=180);
          assert.equal((previous+arc/90+4)%4,angle);
        }
        turns++;
      }
    }
  }
  for(const {level} of catalog.orders)check(level,[]);
  assert.deepEqual([sheets,plates,racks,turns],[1000,5308,1054,6591]);
  for(const {level,fixed} of restorations(catalog))check(level,fixed);
  assert.equal(sheets,1048);
  assert.throws(()=>stencil(catalog.orders[0].level.plates[0],1));
  console.log('Stencils',JSON.stringify({sheets,plates,racks,turns}));
});

test('grip jitter retains taps and the drop zone excludes every outside edge',()=>{
  assert.ok(!clearGrip(4,6)&&!clearGrip(-7.9,0));
  assert.ok(clearGrip(0,-8)&&clearGrip(6,6));
  const rect={left:19.25,top:51.5,right:103.5,bottom:135.75};
  assert.ok(onSheet(rect.left,rect.top,rect));
  assert.ok(onSheet(103.49,135.74,rect));
  for(const [x,y] of [[19,60],[103.5,72],[30,51.4],[70,135.75],[NaN,51.5],[34,Infinity]]){
    assert.equal(onSheet(x,y,rect),false);
  }
  assert.equal(rotationArc(0,3),-90);
  assert.equal(rotationArc(3,0),90);
});
