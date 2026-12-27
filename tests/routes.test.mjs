import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../.test-build/levels.js';
import {replay, won} from '../.test-build/core.js';
import {guide, minimumLayers} from '../.test-build/guidance.js';
import {routes} from '../.test-build/routes.js';
import {referencePaint} from '../.test-build/solver.js';

test('twelve distinct itineraries, each with eight campaign orders and individual tips', () => {
  assert.equal(routes.length, 12);
  const orders = new Set(), texts = new Set();
  function checkText(text) {
    assert.match(text, /[а-яё]/i);
    assert.equal(text.trim(), text);
    assert.ok(!texts.has(text), text);
    texts.add(text);
  }
  for (const [index, route] of routes.entries()) {
    checkText(route.title);
    checkText(route.intro);
    assert.equal(route.stops.length, 8);
    for (const {order, tip, master} of route.stops) {
      assert.ok(Number.isInteger(order) && order >= 1 && order <= 1000);
      assert.equal(catalog.orders[order-1].level.id, 'IA-' + String(order).padStart(4, '0'));
      orders.add(order);
      checkText(tip);
      assert.equal(typeof master, 'boolean');
      if (index < 2) assert.equal(master, false);
    }
  }
  assert.equal(orders.size, 96);
  // Existing route indices, stop order and medal requirements are saved progress.
  const original = [
    [1,3,4,2,6,7,5,8],
    [11,9,881,10,593,649,13,12],
    [248,291,65,873,290,293,874,878],
    [354,57,253,115,249,355,353,254],
    [633,745,634,265,731,749,893,640],
    [865,389,866,386,390,872,973,391],
    [586,590,349,591,700,704,592,448],
    [996,991,982,503,454,450,456,1000],
  ];
  const firstPage = routes.slice(0,8);
  assert.deepEqual(firstPage.map(r => r.stops.map(s => s.order)), original);
  assert.deepEqual(firstPage.map(r => r.stops.map(s => Number(s.master)).join('')), [
    '00000000','00000000','11000001','11010010','00011110','11101100','11111100','11111100',
  ]);
  assert.equal(firstPage.at(-1).stops.at(-1).order, 1000);
});

// Exhaustive forward search, independent of the reverse search used by hints.
// Stop at the first match. Appending redundant moves to a finished sheet would
// otherwise make a master requirement look meaningful even on a trivial order.
function inspect(level) {
  const target = level.target.join('');
  const attempted = Array(level.plates.length+1).fill(0), wins = attempted.slice();
  const changedWins = attempted.slice();
  const poses = level.plates.flatMap(p => p.turns.map(turn => ({id: p.id, turn})));
  const paths = attempted.map(() => ({
    starts: new Set(), sets: new Set(), turns: Infinity, recolored: Infinity,
  }));
  const rotated = new Set(), recolored = new Set();
  for (const pose of poses) {
    const plate = level.plates.find(p => p.id === pose.id);
    if (pose.turn !== plate.turns[0]) rotated.add(pose);
    // Any stain that doesn't match the target must change colour in a win.
    const sheet = referencePaint(level, [pose]);
    if ([...sheet].some((ink,k) => ink !== '.' && ink !== target[k])) recolored.add(pose);
  }
  function visit(path, previous, changed = true) {
    attempted[path.length]++;
    const sheet = referencePaint(level, path);
    assert.equal(replay(level, path).join(''), sheet, level.id);
    const allVisible = changed && sheet !== previous;
    if (sheet === target) {
      wins[path.length]++;
      const traits = paths[path.length];
      traits.starts.add(path[0]);
      traits.sets.add(path.map(p => p.id).sort().join(','));
      traits.turns = Math.min(traits.turns, path.filter(p => rotated.has(p)).length);
      traits.recolored = Math.min(traits.recolored, path.filter(p => recolored.has(p)).length);
      if (allVisible) changedWins[path.length]++;
      return;
    }
    for (const pose of poses) {
      if (!path.some(move => move.id === pose.id)) visit([...path, pose], sheet, allVisible);
    }
  }
  visit([]);
  const min = wins.findIndex(n => n > 0);
  assert.ok(min > 0, level.id);
  assert.equal(minimumLayers(level), min, level.id);

  const path = [];
  while (path.length < min) {
    const hint = guide(level, path, true);
    assert.ok(hint?.move && !hint.undo, level.id);
    path.push(hint.move);
  }
  assert.ok(won(level, path), level.id);
  return {
    min,
    starts: paths[min].starts.size,
    sets: paths[min].sets.size,
    turns: paths[min].turns,
    recolored: paths[min].recolored,
    longer: changedWins.slice(min+1).some(n => n > 0),
    share: wins[min] / attempted[min],
    histories: attempted.reduce((a, b) => a + b),
    victories: wins.reduce((a, b) => a + b),
    shortest: wins[min],
  };
}

test('progressive complexity and a genuine longer win for every master stop', () => {
  const totals = [], medals = [];
  let previousShare = Infinity, histories = 0, victories = 0, shortest = 0;
  for (const [i, route] of routes.entries()) {
    let layers = 0, last = 0, share = 0, masters = 0;
    for (const [j, stop] of route.stops.entries()) {
      const {level} = catalog.orders[stop.order-1], result = inspect(level);
      assert.ok(result.min >= last, level.id);
      last = result.min;
      // Verify the lesson against every shortest win, not only the hint path.
      if (i === 8) assert.equal(result.turns, [1,1,2,1,2,2,2,3][j], level.id);
      if (i === 9) assert.equal(result.sets, [2,2,2,3,2,2,3,3][j], level.id);
      if (i === 10) assert.equal(result.starts, 1, level.id);
      if (i === 11) assert.equal(result.recolored, result.min - 1, level.id);
      if (stop.master) {
        assert.ok(result.min < level.plates.length && result.longer, level.id);
        masters++;
      }
      layers += result.min;
      share += result.share / route.stops.length;
      histories += result.histories;
      victories += result.victories;
      shortest += result.shortest;
    }
    assert.ok(share < previousShare, route.title);
    previousShare = share;
    totals.push(layers);
    medals.push(masters);
    if (i === 7) assert.deepEqual([histories, victories, shortest], [205110, 3956, 704]);
  }
  assert.deepEqual(totals, [16,22,25,29,33,38,40,41,34,35,37,44]);
  assert.deepEqual(medals, [0,0,3,4,4,5,6,6,3,8,7,3]);
  assert.deepEqual([histories, victories, shortest], [426868, 5408, 958]);
});
