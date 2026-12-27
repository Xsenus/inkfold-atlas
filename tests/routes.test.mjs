import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../.test-build/levels.js';
import {replay, won} from '../.test-build/core.js';
import {guide, minimumLayers} from '../.test-build/guidance.js';
import {routes} from '../.test-build/routes.js';
import {referencePaint} from '../.test-build/solver.js';

test('eight distinct itineraries, each with eight campaign orders and individual tips', () => {
  assert.equal(routes.length, 8);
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
  assert.equal(orders.size, 64);
  assert.equal(routes.at(-1).stops.at(-1).order, 1000);
});

// Exhaustive forward search, independent of the reverse search used by hints.
// Stop at the first match. Appending redundant moves to a finished sheet would
// otherwise make a master requirement look meaningful even on a trivial order.
function inspect(level) {
  const target = level.target.join('');
  const attempted = Array(level.plates.length+1).fill(0), wins = attempted.slice();
  const changedWins = attempted.slice();
  const poses = level.plates.flatMap(p => p.turns.map(turn => ({id: p.id, turn})));
  function visit(path, previous, changed = true) {
    attempted[path.length]++;
    const sheet = referencePaint(level, path);
    assert.equal(replay(level, path).join(''), sheet, level.id);
    const allVisible = changed && sheet !== previous;
    if (sheet === target) {
      wins[path.length]++;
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
  for (const route of routes) {
    let layers = 0, last = 0, share = 0, masters = 0;
    for (const stop of route.stops) {
      const {level} = catalog.orders[stop.order-1], result = inspect(level);
      assert.ok(result.min >= last, level.id);
      last = result.min;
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
  }
  assert.deepEqual(totals, [16,22,25,29,33,38,40,41]);
  assert.deepEqual(medals, [0,0,3,4,4,5,6,6]);
  assert.deepEqual([histories, victories, shortest], [205110, 3956, 704]);
});
