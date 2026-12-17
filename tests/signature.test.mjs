import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical} from '../scripts/canonical.mjs';
import {coverage} from '../.test-build/core.js';
test('campaign deduplication rejects reflection, rotation and palette-only changes',()=>{
  const key=canonical(['.BO','KK.','B..']);
  for(const target of [['OB.','.KK','..B'],['BK.','.KB','..O'],['.OK','BB.','O..']])assert.equal(canonical(target),key);
  assert.notEqual(canonical(['.BO','KKK','B..']),key);
});
test('coverage refuses non-grid moves rather than creating phantom pixels',()=>{
  for(const offset of [NaN,Infinity,-.5,.5])assert.throws(()=>coverage(['#.','..'],0,offset),RangeError);
  assert.throws(()=>coverage(['#.','..'],8),RangeError);
});
