import test from 'node:test';
import assert from 'node:assert/strict';
import {readLessons} from '../.test-build/lessons.js';
import {routes} from '../.test-build/routes.js';
import {catalog} from '../.test-build/levels.js';
import {replay, won} from '../.test-build/core.js';
import {guide, inspectStack, minimumLayers} from '../.test-build/guidance.js';
import {createMastery} from '../.test-build/mastery.js';
import {referencePaint} from '../.test-build/solver.js';

const lessons = readLessons();
const orders = [
  [3,206,14,84,100], [2,15,16,32,48], [248,139,717,911,365],
  [276,25,82,62,748], [251,889,279,266,416], [243,66,463,615,588]
];
const minima = [
  [1,2,3,4,5], [2,3,4,5,6], [1,2,3,4,5],
  [2,3,4,5,6], [2,3,4,5,6], [2,3,4,5,5]
];

test('six walks with distinct orders and individual instructions', () => {
  assert.deepEqual(lessons.map(l => l.stops.map(s => s.order)), orders);
  assert.equal(new Set(orders.flat()).size, 30);
  assert.deepEqual(lessons.map(l => l.star), [false,false,true,false,false,true]);
  const onMap = new Set(routes.flatMap(r => r.stops.map(s => s.order)));
  assert.ok(orders.slice(3).flat().every(n => !onMap.has(n)));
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
  276: [[13,32], ['/']],
  25: [[11,22], ['/BK']],
  82: [[11,54], ['/']],
  62: [[13,21,31], ['//']],
  748: [[43,53], ['/BO']],
  251: [[21], ['BB']],
  889: [[33], ['KK']],
  279: [[13,33], ['BB/BOB']],
  266: [[52,53], ['KKB/KK']],
  416: [[24,44], ['BB/BBO','KBB/BBO']],
  243: [[12,14], ['B/B','KB/KB']],
  66: [[24], ['BK','K']],
  463: [[22], ['BO','O']],
  615: [[31], ['BK','K']],
  588: [[15,42], ['KB/OKO','KOB/KO']],
};

function inspect(level, minimum, sample) {
  const [positions, expected] = sample;
  const cells = positions.map(rc => (Math.floor(rc/10)-1)*level.target.length + rc%10 - 1);
  const target = level.target.join('');
  const poses = level.plates.flatMap(p => p.turns.map(turn => ({id:p.id, turn})));
  const ink = new Map(poses.map(m => [m, referencePaint(level, [m])]));
  const traces = new Set(), shortest = [], winners = [];
  let longer, paths = 0;
  function visit(path, previous, changed) {
    paths++;
    const sheet = referencePaint(level, path);
    assert.equal(replay(level, path).join(''), sheet, level.id);
    const visible = changed && sheet !== previous;
    if (sheet === target) {
      winners.push(path);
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
  return {shortest, longer, paths, wins:winners.length, winners, ink, cells};
}

test('forward printing verifies every tip, skill, shortest plan and optional longer win', () => {
  const data = new Map();
  const store = {getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v)};
  const mastery = createMastery(catalog, {album:{}, held:[], moves:[]}, store);
  let paths = 0, wins = 0, shortest = 0, presses = 0;
  for (const [walk, lesson] of lessons.entries()) {
    for (const [index, {order}] of lesson.stops.entries()) {
      const {level} = catalog.orders[order-1];
      const minimum = minima[walk][index];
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
      for (const path of proof.shortest) {
        for (const [step, move] of path.entries()) {
          const cursor = path.slice(0,step);
          assert.equal(inspectStack(level,cursor)(move).left, minimum-step-1, level.id);
          assert.deepEqual(guide(level,cursor,true,move,minimum).move, move, level.id);
        }
      }
      if (walk === 3) {
        // Initially at least one named white landmark is stained. Every
        // successful path has to rotate at least one offending plate.
        const white = proof.cells.filter(i => level.target.join('')[i] === '.');
        const risky = m => white.some(i => proof.ink.get(m)[i] !== '.');
        const bad = [...proof.ink.keys()].filter(m => !rotated(m) && risky(m)).map(m => m.id);
        assert.ok(bad.length > 0, level.id);
        for (const path of proof.winners) {
          assert.ok(path.some(m => bad.includes(m.id) && rotated(m)), level.id);
          assert.ok(!path.some(risky), level.id);
        }
      }
      if (walk === 4) {
        // This also holds for long solutions accepted without a star.
        for (const path of proof.winners) {
          for (const i of proof.cells) {
            const history = path.map(m => proof.ink.get(m)[i]).filter(c => c !== '.');
            assert.ok(new Set(history).size < history.length, level.id);
          }
        }
      }
      if (walk === 5) {
        const recipes = new Set(proof.shortest.map(path => path.map(m => m.id).sort().join(',')));
        assert.equal(recipes.size, 2, level.id);
        const target = level.target.join('');
        const repainted = proof.shortest.map(path => path.filter(m =>
          [...proof.ink.get(m)].some((c,i) => c !== '.' && c !== target[i])).length);
        assert.equal(Math.min(...repainted), index, level.id);
      }
      if (lesson.star) {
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
      assert.equal(mastery.has(level), minimum < level.plates.length);
    }
    if (walk === 2) {
      assert.equal(mastery.count(), 5);
      assert.deepEqual([paths, wins, shortest, presses], [24509, 294, 39, 50]);
    }
  }
  assert.equal(mastery.count(), 13);
  assert.deepEqual([paths, wins, shortest, presses], [66124, 564, 195, 109]);
});
