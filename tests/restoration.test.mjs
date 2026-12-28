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

test('48 original pictures, including underprints that must be partly retained and partly covered', () => {
  assert.equal(series.length, 48);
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
  assert.equal(series.slice(0,32).filter(r => r.fixed.length === 2).length, 6);
  assert.equal(series.slice(32).filter(r => r.fixed.length === 2).length, 4);
  assert.throws(() => restorations({get:id => id === 'IA-1032'}), /collides/);
  assert.throws(() => restorations({get:id => id === 'IA-1048'}), /collides/);
});

// Enumerate moves forwards from the fixed impression, without consulting the
// backwards hint search. Keep histories distinct because undo is order-sensitive.
function inspect(order) {
  const {level, fixed, budget} = order;
  const target = level.target.join('');
  const poses = level.plates.filter(p => !fixed.some(m => m.id === p.id))
    .flatMap(p => p.turns.map(turn => move(p.id, turn)));
  const histories = [], openings = new Set();
  let wins = 0, overBudget = 0, attempts = 0, withoutRotation = 0;
  function visit(path) {
    attempts++;
    const sheet = referencePaint(level, [...fixed,...path]);
    if (path.length <= budget) histories.push({path, sheet});
    if (sheet === target) {
      assert.ok(path.length >= budget, 'A cheaper restoration exists for ' + level.id);
      if (path.length > budget) overBudget++;
      else {
        wins++;
        if (path.every(m => m.turn === 0)) withoutRotation++;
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
  const starts = poses.filter(m => openings.has(encode([m]))).length;
  return {counts:[wins,overBudget], stats:[starts,poses.length,histories.length,attempts], withoutRotation};
}

// Distinct first wins within the limit and slower wins ruled out by it.
const counts = [
  [1,0],[1,1],[1,0],[1,16],[1,3],[1,12],[2,3],[2,42],
  [1,12],[4,8],[1,3],[2,3],[7,58],[2,3],[7,18],[4,0],
  [1,14],[1,3],[5,40],[2,106],[2,39],[5,9],[3,0],[11,0],
  [1,30],[2,16],[5,7],[2,0],[7,12],[16,20],[3,12],[10,0],
  [2,48],[2,3],[3,15],[1,0],[8,14],[4,24],[2,0],[1,0],
  [2,8],[3,0],[6,18],[1,0],[6,11],[9,0],[2,0],[1,0],
];
// Viable openings, all openings, attempts within the budget and all attempts
// to first victory or exhaustion of plates, including the initial position.
const newAttempts = [
  [2,9,326,1962],[2,10,317,699],[2,10,1717,3629],[1,8,375,375],
  [5,7,580,1051],[2,7,580,1054],[2,10,3637,3637],[1,9,2006,2006],
  [1,11,1880,3798],[2,8,375,375],[3,10,1717,3617],[1,9,666,666],
  [4,9,1046,1991],[4,10,3637,3637],[1,8,1919,1919],[1,10,3637,3637],
];
for (const [index, order] of series.entries()) {
  test(order.level.id + ' optimal budget, playable hints and minimum rollback for every attempt', () => {
    const report = inspect(order);
    assert.deepEqual(report.counts, counts[index]);
    if (index>=32) {
      assert.deepEqual(report.stats, newAttempts[index-32]);
      assert.equal(report.withoutRotation>0, order.level.id==='IA-1037');
    }
  });
}

test('the coast and the pass add 67 presses with choices of both tools and angles', () => {
  assert.deepEqual(restorationChapters.slice(4),['Берег огней','Над перевалом']);
  assert.deepEqual(series.slice(32).map(r=>r.budget),[3,3,4,4,4,4,5,5,4,4,4,4,4,5,5,5]);
  assert.equal(series.reduce((sum,r)=>sum+r.budget,0),165);
  for (const {level,fixed} of series.slice(32)) {
    const target = level.target.join('');
    for (const p of level.plates.slice(fixed.length)) {
      const traces = p.turns.map(turn => referencePaint(level,[move(p.id,turn)]));
      assert.equal(new Set(traces).size,p.turns.length,level.id+' '+p.id);
      assert.ok(traces.some(sheet=>[...sheet].every((c,i)=>c==='.'||target[i]!=='.')),level.id);
    }
  }
});

test('the order of the cliff and the surf determines the final ink and angle', () => {
  const island = series[34], birds = [...island.fixed,move('c',2)];
  const cliff = [...birds,move('a'),move('e')];
  const surf = [...birds,move('e'),move('a')];
  assert.deepEqual(restorationHint(island,cliff,true).move,move('d',3));
  assert.deepEqual(restorationHint(island,surf,true).move,move('b',1));
  assert.equal(restorationHint(island,[...surf,move('d',3)]).undo,1);
  const flag = series[37];
  assert.deepEqual(restorationHint(flag,[...flag.fixed,move('c',1),move('a'),move('d')],true).move,move('e',1));
  assert.deepEqual(restorationHint(flag,[...flag.fixed,move('d'),move('a'),move('c',1)],true).move,move('e',0));
});

test('a temporary loss of matches is required at the lighthouse, and the telescope accepts three eyepiece angles', () => {
  const beacon = series[39], telescope = series[45];
  const goal = beacon.level.target.join(''), path = [...beacon.fixed];
  const correct = () => replay(beacon.level,path).filter((v,i)=>v===goal[i]).length;
  const scores = [correct()];
  for (let i=0;i<beacon.budget;i++) {
    path.push(restorationHint(beacon,path,true).move);
    scores.push(correct());
  }
  assert.deepEqual(scores,[12,18,16,22,23,25]);
  for (const turn of [0,1,2]) {
    const selected = move('b',turn);
    assert.deepEqual(restorationHint(telescope,telescope.fixed,true,selected).move,selected);
  }
  assert.equal(restorationHint(telescope,[...telescope.fixed,move('b',3)]).undo,1);
});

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
