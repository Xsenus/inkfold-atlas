import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical,campaignSignatures} from '../scripts/canonical.mjs';
import {coverage,replay} from '../.test-build/core.js';
import {levels} from '../.test-build/levels.js';
const stamp=levels[0], clone=o=>({...stamp,...o}), tool=o=>({...stamp.plates[0],...o});
test('campaign deduplication rejects translated and padded singleton, even with new palette and ID',()=>{
  const candidate=clone({id:'IA-0006',target:['...','..K','...'],plates:[tool({id:'seal',ink:'K',mask:['...','..#','...']})]});
  assert.equal(canonical(candidate),canonical(stamp));
  assert.throws(()=>campaignSignatures([stamp,candidate]),/IA-0001 and IA-0006/);
});
test('padding or pose expansion with an effect out of the target is not neutral',()=>{
  const wide=clone({target:['B..','...','...'],plates:[tool({mask:['#..','...','...'],turns:[0,1]})]});
  const narrow=clone({plates:[tool({turns:[0,1]})]});
  assert.equal(replay(wide,[{id:'stamp',turn:1}])[2],'B');
  assert.equal(replay(narrow,[{id:'stamp',turn:1}])[1],'B');
  assert.notEqual(canonical(wide),canonical(narrow));
  assert.notEqual(canonical(narrow),canonical(stamp));
});
test('signature ignores global reflection, valid rotation, plate order, and palette labels together',()=>{
  const src=levels[4], swap={B:'O',O:'K',K:'B'};
  const invert=s=>s.split('').reverse().join('');
  const rotate=rows=>rows.map((_,y)=>rows.map((__,x)=>rows[rows.length-1-x][y]).join(''));
  const orient=rows=>rotate(rows.map(invert));
  const variant={...src,target:orient(src.target).map(row=>row.replace(/[BOK]/g,c=>swap[c])),
    plates:src.plates.toReversed().map((p,i)=>({...p,id:'tile-'+i,mask:orient(p.mask),ink:swap[p.ink]}))};
  assert.equal(canonical(variant),canonical(src));
});
test('signature preserves one-use choices and multiplicity, including same target',()=>{
  const rotated=clone({plates:[tool({turns:[0,1]})]});
  const independent=clone({plates:[tool({}),tool({id:'right',mask:['.#','..']})]});
  const repeated=clone({plates:[tool({}),tool({id:'second'})]});
  assert.notEqual(canonical(rotated),canonical(independent));
  assert.notEqual(canonical(repeated),canonical(stamp));
});
test('coverage refuses non-grid moves rather than creating phantom pixels',()=>{
  for(const offset of [NaN,Infinity,-.5,.5])assert.throws(()=>coverage(['#.','..'],0,offset),RangeError);
  assert.throws(()=>coverage(['#.','..'],8),RangeError);
});
