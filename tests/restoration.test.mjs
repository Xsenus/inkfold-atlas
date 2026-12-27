import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog, levels} from '../.test-build/levels.js';
import {replay, validate, won} from '../.test-build/core.js';
import {guide} from '../.test-build/guidance.js';
import {restorationChapters, restorationHint, restorations} from '../.test-build/restoration.js';
import {referencePaint} from '../.test-build/solver.js';
import {canonical} from '../scripts/canonical.mjs';

const series = restorations(catalog);
const move = (id, turn=0) => ({id, turn});
const encode = path => path.map(m => m.id + m.turn).join('/');

test('32 original pictures, including underprints that must be partly retained and partly covered', () => {
  assert.equal(series.length, 32);
  assert.equal(restorationChapters.length * 8, series.length);
  const pictures = new Set(levels.map(level => canonical({...level, plates:[]})));
  const titles = new Set(levels.map(level => level.title.toLowerCase()));
  for (const [i,{level, title, brief, fixed, budget}] of series.entries()) {
    validate(level);
    assert.equal(level.id, 'IA-' + (1001+i));
    assert.equal(catalog.get(level.id), undefined);
    assert.ok(brief && level.note && title);
    assert.equal(brief, level.brief);
    assert.equal(title, level.title);
    assert.ok(!titles.has(title.toLowerCase()), title);
    titles.add(title.toLowerCase());
    const signature = canonical({...level, plates:[]});
    assert.ok(!pictures.has(signature), level.id);
    pictures.add(signature);
    assert.ok(fixed.length > 0 && budget > 0 && fixed.length + budget <= level.plates.length);
    const goal = level.target.join('');
    const start = replay(level, fixed);
    assert.ok(start.some((ink,c) => ink !== '.' && ink === goal[c]), level.id);
    assert.ok(start.some((ink,c) => ink !== '.' && ink !== goal[c]), level.id);
  }
  assert.equal(series.filter(r => r.fixed.length === 2).length, 6);
  assert.throws(() => restorations({get:id => id === 'IA-1032'}), /collides/);
});

// Enumerate moves forwards from the fixed impression, without consulting the
// backwards hint search. Keep histories distinct because undo is order-sensitive.
function inspect(order) {
  const {level, fixed, budget} = order;
  const target = level.target.join('');
  const poses = level.plates.filter(p => !fixed.some(m => m.id === p.id))
    .flatMap(p => p.turns.map(turn => move(p.id, turn)));
  const histories = [], openings = new Set();
  let wins = 0, overBudget = 0;
  function visit(path) {
    const sheet = referencePaint(level, [...fixed,...path]);
    if (path.length <= budget) histories.push({path, sheet});
    if (sheet === target) {
      assert.ok(path.length >= budget, 'A cheaper restoration exists for ' + level.id);
      if (path.length > budget) overBudget++;
      else {
        wins++;
        for (let i=0; i<=path.length; i++) openings.add(encode(path.slice(0,i)));
      }
      return;
    }
    for (const m of poses) if (!path.some(other => m.id === other.id)) visit([...path,m]);
  }
  visit([]);
  assert.ok(wins > 0, level.id);
  for (const {path, sheet} of histories) {
    const moves = Object.freeze([...fixed, ...path]);
    assert.equal(replay(level, moves).join(''), sheet);
    const hint = restorationHint(order, moves, true);
    if (sheet === target) {
      assert.equal(hint, null);
      continue;
    }
    let keep = path.length;
    while (!openings.has(encode(path.slice(0,keep)))) keep--;
    assert.equal(hint.undo, path.length - keep, encode(path));
    assert.notEqual(sheet[hint.cell], target[hint.cell]);
    if (hint.undo) {
      assert.equal(hint.move, null);
      continue;
    }
    const soft = restorationHint(order, moves);
    assert.equal(soft.move, null);
    assert.equal(soft.cell, hint.cell);
    const next = [...path, hint.move];
    assert.ok(openings.has(encode(next)), encode(next));
    assert.equal(referencePaint(level, [...fixed, ...next])[hint.cell], target[hint.cell]);
    for (const choice of poses) {
      if (openings.has(encode([...path,choice])))
        assert.deepEqual(restorationHint(order, moves, true, choice).move, choice);
    }
  }
  return [wins,overBudget];
}

// Distinct first wins within the limit and slower wins ruled out by it.
const counts = [
  [1,0],[1,1],[1,0],[1,16],[1,3],[1,12],[2,3],[2,42],
  [1,12],[4,8],[1,3],[2,3],[7,58],[2,3],[7,18],[4,0],
  [1,14],[1,3],[5,40],[2,106],[2,39],[5,9],[3,0],[11,0],
  [1,30],[2,16],[5,7],[2,0],[7,12],[16,20],[3,12],[10,0],
];
for (const [index, order] of series.entries()) {
  test(order.level.id + ' optimal budget, playable hints and minimum rollback for every attempt', () => {
    assert.deepEqual(inspect(order), counts[index]);
  });
}

test('a ticket can still be printed with a third layer, so the limited press suggests an undo', () => {
  const order = series[3], path = [...order.fixed,move('b')];
  assert.equal(guide(order.level, path, true).undo, 0);
  const hint = restorationHint(order, path);
  assert.equal(hint.undo, 1);
  assert.match(hint.message, /Запаса не хватит/);
  assert.equal(restorationHint(order, [...path,move('a')]).undo, 2);
  assert.ok(won(order.level, [...order.fixed,move('c'),move('a')]));
});

test('both directions of the knot require the corresponding repair plate and angle', () => {
  const order = series[19];
  const blue = [...order.fixed,move('a'),move('b')];
  const brick = [...order.fixed,move('b'),move('a')];
  assert.deepEqual(restorationHint(order,blue,true).move, move('c'));
  assert.deepEqual(restorationHint(order,brick,true).move, move('d',2));
  assert.equal(restorationHint(order,[...brick,move('c')]).undo, 1);
});

test('missing, reversed and over-budget prefixes are rejected', () => {
  const order = series[5];
  assert.throws(() => restorationHint(order, []), /Invalid restoration/);
  assert.throws(() => restorationHint(order, [...order.fixed].reverse()), /Invalid restoration/);
  assert.throws(() => restorationHint(order, [...order.fixed,move('b'),move('c'),move('a')]), /Invalid restoration/);
});
