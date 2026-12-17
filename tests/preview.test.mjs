import test from 'node:test';
import assert from 'node:assert/strict';
import {describePreview} from '../.test-build/preview.js';
test('spoken preview enumerates every painted coordinate, once, grouped by row',()=>{
  assert.equal(describePreview([8,0,2,4,0],3),'строка 1, столбцы 1, 3; строка 2, столбец 2; строка 3, столбец 3');
  assert.equal(describePreview([],3),'');
});
