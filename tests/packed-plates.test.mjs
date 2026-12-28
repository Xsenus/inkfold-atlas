import assert from 'node:assert/strict';
import test from 'node:test';
import {makeCampaign} from '../.test-build/campaign.js';
import {validate,won} from '../.test-build/core.js';
import {decodeOrders} from '../.test-build/decode-orders.js';
import {createMastery,MASTERY_KEY} from '../.test-build/mastery.js';
import {fresh} from '../.test-build/save.js';

// Exercise the production byte stream without expanding any text page.
// Both masks share a pose dictionary entry and cover just the first cell.
function order({id=1,bits=1,turns=[0],history={},ids=['mark','copy']}={}){
  const bytes=[id,0,0x22,1,0, 0,0,bits,bits>>>8,bits>>>16,bits>>>24, 1,0,1,0,0,0];
  return decodeOrders(JSON.stringify({
    ids,poses:[turns],history,data:Buffer.from(bytes).toString('base64')
  }))[0];
}
const pending=l=>typeof Object.getOwnPropertyDescriptor(l,'plates').get==='function';

test('initial validation leaves masks packed, play restores independent writable arrays once',()=>{
  const l=order({history:{1:[2,[{fromRevision:1,plateIds:{old:'mark'}}]]}});
  validate(l);
  assert.ok(pending(l));
  assert.ok(won(l,[{id:'mark',turn:0}]));
  assert.equal(pending(l),false);
  const plates=l.plates;
  assert.equal(l.plates,plates);
  plates[0].mask[0]='..';
  plates[0].turns.push(1);
  assert.deepEqual(plates[1].mask,['#.','..']);
  assert.deepEqual(plates[1].turns,[0]);
  assert.throws(()=>validate(l),/mask/);
  const frozen=Object.freeze(order());
  assert.equal(frozen.plates,frozen.plates);
  assert.ok(won(frozen,[{id:'copy',turn:0}]));
});

test('empty and out-of-bounds masks and invalid turns, plate IDs and migrations fail before play',()=>{
  for(const [fields,reason] of [
    [{bits:0},/mask/],[{bits:16},/mask/],[{bits:0x80000001},/mask/],
    [{turns:[]},/turn/],[{turns:[0,1,0]},/turn/],[{turns:[4]},/turn/],[{turns:['1']},/turn/],
    [{ids:['copy','copy']},/plate/],[{history:{1:[2,[{fromRevision:1,plateIds:{old:'lost'}}]]}},/migration plates/]
  ]){
    const l=order(fields);
    assert.throws(()=>validate(l),reason);
    assert.ok(pending(l));
  }
});

test('replacing the sheet or plates before first use cannot validate stale geometry',()=>{
  const resized=order(),replaced=order(),redefined=order(),live=order();
  resized.target=['B..','...','...'];
  assert.throws(()=>validate(resized),/mask/);
  replaced.plates=[];
  assert.throws(()=>validate(replaced),/count/);
  Object.defineProperty(redefined,'plates',{value:[]});
  assert.throws(()=>validate(redefined),/count/);
  live.plates[0].mask=1;
  assert.throws(()=>validate(live),/mask/);
});

test('a mastery marker expands only the order with a proof and verifies it normally',()=>{
  const levels=[order(),order({id:2})];
  const catalog=makeCampaign([{id:'a',title:'A',first:1,last:2}],levels);
  const data=new Map([[MASTERY_KEY,'1'],[MASTERY_KEY+'.IA-0002.1',JSON.stringify([{id:'mark',turn:0}])]]);
  const storage={getItem:k=>data.get(k)??null,setItem:()=>assert.fail('unexpected write')};
  const game=createMastery(catalog,fresh(levels),storage);
  game.refresh();
  assert.equal(game.count(),1);
  assert.ok(game.has(levels[1]));
  assert.equal(game.notice,'');
  assert.ok(pending(levels[0]));
  assert.equal(pending(levels[1]),false);
});
