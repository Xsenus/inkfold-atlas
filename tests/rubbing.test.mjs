import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog, levels} from '../.test-build/levels.js';
import {replay} from '../.test-build/core.js';
import {restorations} from '../.test-build/restoration.js';
import {referencePaint} from '../.test-build/solver.js';
import {rubbing, tactic} from '../.test-build/rubbing.js';

const move = (id, turn=0) => ({id, turn});
const campaign = levels.map(level => ({level, fixed:[], budget:level.plates.length}));
const repairs = restorations(catalog);

test('covered cells and identical colours remain distinguishable, even at a net change of zero', () => {
  const level = {
    target:['BOK','KBB','...'],
    plates:[{id:'edge', ink:'B', turns:[0], mask:['###','##.','...']}],
  };
  const before = Object.freeze([...'.OOBBB...']);
  const result = rubbing(level, before, move('edge'));
  assert.notEqual(result.cells, before);
  assert.deepEqual(result.cells, [...'BBBBBB...']);
  assert.deepEqual(result.changes, ['fixed','spoiled','changed','wrong','same','outside','outside','outside','outside']);
  assert.equal(result.previous, 6);
  assert.equal(result.matched, 6);
  assert.match(result.summary, /Исправлений — 1.*Потеряно совпадений — 1/);
  result.cells[0] = 'K';
  assert.equal(before[0], '.');
});

test('a better count can still ruin the tower, and a printed gap cannot be restored by another colour', () => {
  const tower = levels[1], step = levels[2];
  const bad = rubbing(tower, replay(tower,[move('square')]), move('tower'));
  assert.deepEqual([bad.previous,bad.matched], [7,8]);
  assert.equal(bad.changes[4], 'spoiled');
  assert.doesNotMatch(bad.summary, /Полное совпадение/);
  const good = rubbing(tower, replay(tower,[move('tower')]), move('square'));
  assert.equal(good.matched, 9);
  assert.match(good.summary, /Полное совпадение/);
  const stain = rubbing(step, replay(step,[]), move('step'));
  assert.equal(stain.changes[3], 'spoiled');
  assert.match(stain.summary, /просвет/);
  const unchanged = rubbing(step, stain.cells, move('step'));
  assert.match(unchanged.summary, /не изменится/);
  assert.equal(unchanged.changes[3], 'wrong');
  const different = rubbing(tower, [...'.B.KKK.B.'], move('tower'));
  assert.match(different.summary, /число ошибок останется прежним/);
});

test('bad sheet dimensions, cells, plate IDs and unsupported angles are rejected', () => {
  const l = levels[0], board = replay(l,[]);
  assert.throws(() => rubbing(l, [], move('stamp')), /sheet/);
  assert.throws(() => rubbing(l, [...'B.?.'], move('stamp')), /cell/);
  assert.throws(() => rubbing(l, board, move('missing')), /pose/);
  assert.throws(() => rubbing(l, board, move('stamp', 1)), /pose/);
  assert.throws(() => tactic(l, [move('missing')]), /illegal/);
});

// One independent inverse-coordinate rendering per legal plate position.
// The actual sheet (including the wrong inks) and the consumed plate set
// determine every possible next move, including restoration budget use.
function inspect(orders) {
  const counts = {sheets:0, transitions:0, poses:0, wins:0};
  const kinds = new Set();
  for (const {level,fixed,budget} of orders) {
    const goal = level.target.join(''), seen = new Set();
    const options = level.plates.flatMap((p,i) => fixed.some(m => m.id === p.id) ? [] :
      p.turns.map(turn => {
        const action = move(p.id, turn);
        return {action, bit:1<<i, mask:referencePaint(level,[action])};
      }));
    counts.poses += options.length;
    function visit(sheet, used, left) {
      const key = used + sheet;
      if (seen.has(key)) return;
      seen.add(key);
      if (sheet === goal) {counts.wins++; return;}
      if (!left) return;
      const before = [...sheet];
      for (const {action, bit, mask} of options) {
        if (used & bit) continue;
        const probe = rubbing(level, before, action);
        counts.transitions++;
        let previous = 0, matched = 0, next = '';
        for (let i=0; i<sheet.length; i++) {
          const touches = mask[i] !== '.';
          const after = touches ? mask[i] : sheet[i];
          const was = sheet[i] === goal[i], now = after === goal[i];
          previous += Number(was);
          matched += Number(now);
          next += after;
          const kind = !touches ? 'outside' : was ? (now ? 'same' : 'spoiled') :
            now ? 'fixed' : after === sheet[i] ? 'wrong' : 'changed';
          kinds.add(kind);
          if (probe.cells[i] !== after || probe.changes[i] !== kind || before[i] !== sheet[i])
            assert.fail(JSON.stringify({id:level.id,sheet,action,i,after,kind,probe}));
        }
        if (probe.matched !== matched || probe.previous !== previous || probe.cells.length !== sheet.length ||
            probe.changes.length !== sheet.length || !probe.summary.includes(matched+' из '+sheet.length))
          assert.fail(JSON.stringify({id:level.id,sheet,action,previous,matched,probe}));
        visit(next, used|bit, left-1);
      }
    }
    visit(referencePaint(level, fixed), 0, budget);
    counts.sheets += seen.size;
  }
  assert.equal(kinds.size, 6);
  return counts;
}

test('all reachable impressions of 1,000 campaign orders, including wrong turns and dead ends', () => {
  assert.equal(campaign.length, 1000);
  assert.deepEqual(inspect(campaign), {sheets:408321, transitions:771815, poses:6591, wins:3860});
});

test('all reachable impressions of 48 restorations with fixed layers and finite ink', () => {
  assert.equal(repairs.length, 48);
  assert.deepEqual(inspect(repairs.slice(0,32)), {sheets:4389, transitions:8324, poses:218, wins:39});
  assert.deepEqual(inspect(repairs.slice(32)), {sheets:4885, transitions:9806, poses:145, wins:22});
  const {level,fixed} = repairs[39];
  const shot = rubbing(level,replay(level,[...fixed,move('e')]),move('b'));
  assert.deepEqual([shot.previous,shot.matched],[18,16]);
  assert.equal(shot.changes.filter(v=>v==='fixed').length,3);
  assert.equal(shot.changes.filter(v=>v==='spoiled').length,5);
});

test('tactics use the actual drawing and available plates, without taking answers from the brief or hint', () => {
  for (const {level,fixed} of [...campaign, ...repairs]) {
    const unreadable = () => assert.fail('Spoiler field read in ' + level.id);
    const copy = Object.defineProperties({...level}, {brief:{get:unreadable}, note:{get:unreadable}});
    const text = tactic(copy, fixed);
    assert.equal(tactic(level,fixed), text);
    assert.match(text, /[а-яё]/i);
    assert.ok(text.length < 150, level.id);
    assert.doesNotMatch(text, /[°:;]/);
    for (const [,name] of text.matchAll(/«([^»]+)»/g))
      assert.ok(level.plates.some(p => p.title === name && !fixed.some(m => m.id === p.id)), level.id);
  }
  assert.match(tactic(levels[0]), /Чистая бумага/);
  assert.match(tactic(levels[1]), /В центре.*Площадь.*Башня/);
  assert.match(tactic(levels[2]), /нижнем правом углу.*просвет/);
  assert.match(tactic(levels[3]), /общую метку/);
  assert.match(tactic(levels[168]), /совпасть весь след/);
  assert.match(tactic(levels[290]), /совпасть контуры/);
  assert.match(tactic(levels[999]), /двух точках разного цвета/);
  assert.match(tactic(repairs[0].level, repairs[0].fixed), /сохраните знак основы/);
});
