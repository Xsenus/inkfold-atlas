import test from 'node:test';
import assert from 'node:assert/strict';
import {lessons} from '../.test-build/lessons.js';
import {catalog} from '../.test-build/levels.js';
import {replay, won} from '../.test-build/core.js';
import {guide, inspectStack, minimumLayers} from '../.test-build/guidance.js';
import {createMastery} from '../.test-build/mastery.js';
import {referencePaint} from '../.test-build/solver.js';

const orders = [[3,206,14,84,100], [2,15,16,32,48], [248,139,717,911,365]];

test('three walks with distinct orders and individual instructions', () => {
  assert.deepEqual(lessons.map(l => l.stops.map(s => s.order)), orders);
  assert.equal(new Set(orders.flat()).size, 15);
  const copy = lessons.flatMap(l => [l.title, l.intro, ...l.stops.map(s => s.tip)]);
  assert.equal(new Set(copy).size, copy.length);
  for (const text of copy) {
    assert.match(text, /[а-яё]/i);
    assert.doesNotMatch(text, /[:;]/);
    assert.equal(text.trim(), text);
  }
});

// One-based row and column, then the possible ink histories at the cells
// in each tip. Include repeated strikes even if their colour is unchanged.
const samples = {
  3: [[22], ['']],
  206: [[13,23,33], ['B/B/O']],
  14: [[41,42], ['B/BK']],
  84: [[31,32], ['BK/OK']],
  100: [[43,53], ['OK/KB']],
  2: [[22], ['BO']],
  15: [[34], ['BOK']],
  16: [[33], ['BOKB']],
  32: [[24,25], ['KBK/K']],
  48: [[54,55], ['BO/OO']],
  248: [[13], ['K']],
  139: [[42], ['BK','K']],
  717: [[21,23], ['B/KB','KB/B']],
  911: [[23], ['OBO','OKBO']],
  365: [[32], ['BK','BOK','OBK']],
};

function inspect(level, minimum, sample) {
  const [positions, expected] = sample;
  const cells = positions.map(rc => (Math.floor(rc/10)-1)*level.target.length + rc%10 - 1);
  const target = level.target.join('');
  const poses = level.plates.flatMap(p => p.turns.map(turn => ({id:p.id, turn})));
  const ink = new Map(poses.map(m => [m, referencePaint(level, [m])]));
  const traces = new Set(), shortest = [];
  let longer, paths = 0, wins = 0;
  function visit(path, previous, changed) {
    paths++;
    const sheet = referencePaint(level, path);
    assert.equal(replay(level, path).join(''), sheet, level.id);
    const visible = changed && sheet !== previous;
    if (sheet === target) {
      wins++;
      assert.ok(path.length >= minimum, level.id);
      if (path.length === minimum) {
        shortest.push(path);
        traces.add(cells.map(i => path.map(m => ink.get(m)[i]).filter(c => c !== '.').join('')).join('/'));
      } else if (visible) longer = path;
      return;
    }
    for (const pose of poses) {
      if (!path.some(m => m.id === pose.id)) visit([...path, pose], sheet, visible);
    }
  }
  visit([], '', true);
  assert.deepEqual([...traces].sort(), expected, level.id);
  return {shortest, longer, paths, wins};
}

test('forward printing verifies every tip, skill, shortest plan and optional longer win', () => {
  const data = new Map();
  const store = {getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v)};
  const mastery = createMastery(catalog, {album:{}, held:[], moves:[]}, store);
  let paths = 0, wins = 0, shortest = 0, presses = 0;
  for (const [walk, lesson] of lessons.entries()) {
    for (const [index, {order}] of lesson.stops.entries()) {
      const {level} = catalog.orders[order-1];
      const minimum = index + (walk === 1 ? 2 : 1);
      assert.equal(minimumLayers(level), minimum, level.id);
      const proof = inspect(level, minimum, samples[order]);
      paths += proof.paths;
      wins += proof.wins;
      shortest += proof.shortest.length;
      const rotated = m => level.plates.find(p => p.id === m.id).turns[0] !== m.turn;
      if (walk === 0) assert.ok(proof.shortest.every(path => path.some(rotated)), level.id);
      if (walk === 1) {
        assert.equal(proof.wins, 1, level.id);
        assert.ok(!proof.shortest[0].some(rotated), level.id);
        for (const move of proof.shortest[0].slice(0,-1)) {
          const target = level.target.join('');
          assert.ok([...referencePaint(level, [move])].some((c,i) => c !== '.' && c !== target[i]), level.id);
        }
      }
      if (walk === 2) {
        assert.ok(proof.longer && minimum < level.plates.length, level.id);
        mastery.earn(level, proof.longer);
        assert.equal(mastery.has(level), false);
      }
      const path = [];
      while (path.length < minimum) {
        const hint = guide(level, path, true, undefined, minimum);
        assert.ok(hint?.move && !hint.undo, level.id);
        assert.equal(inspectStack(level, path)(hint.move).left, minimum - path.length - 1);
        path.push(hint.move);
      }
      assert.ok(won(level, path), level.id);
      presses += path.length;
      mastery.earn(level, path);
      assert.equal(mastery.has(level), walk === 2);
    }
  }
  assert.equal(mastery.count(), 5);
  assert.deepEqual([paths, wins, shortest, presses], [24509, 294, 39, 50]);
});
