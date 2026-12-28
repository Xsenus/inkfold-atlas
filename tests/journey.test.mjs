import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../.test-build/levels.js';
import {createJourney} from '../.test-build/journey.js';
import {routes} from '../.test-build/routes.js';
import {guide, minimumLayers} from '../.test-build/guidance.js';
import {won} from '../.test-build/core.js';

const entry = n => catalog.orders[n-1];
const id = n => entry(n).level.id;
function createTab(initial = null) {
  let value = initial;
  return {getItem: () => value, setItem: (_, next) => { value = next; }};
}

test('route resumes on this tab only, wraps and skips existing receipts', () => {
  const tab = createTab(), s = {levelId: id(5), album: {}};
  const load = t => createJourney(catalog, s, () => false, t);
  const map = load(tab);
  map.select(0);
  assert.equal(map.current().number, 7);
  assert.equal(map.current().next, entry(8));
  assert.equal(load(tab).current().number, 7);
  assert.equal(load(createTab()).current(), undefined);
  for (const {order} of routes[0].stops) if (order !== 3) s.album[id(order)] = [];
  assert.equal(map.current().next, entry(3));
  assert.equal(map.current().count, 7);
  s.levelId = id(3);
  assert.equal(map.current().next, undefined);
  assert.equal(map.current().met, false);
  s.album[id(3)] = [];
  assert.equal(map.current().done, true);
  assert.equal(load(tab).progress(0).count, 8);
  map.select();
  assert.equal(load(tab).current(), undefined);
  assert.equal(map.progress(0).count, 8);
});

test('a longer win counts in the album while a starred stop still needs a medal', () => {
  const s = {levelId: id(248), album: {[id(248)]: [{id:'part-a', turn:0}, {id:'part-b', turn:1}]}};
  const medals = new Set();
  const map = createJourney(catalog, s, l => medals.has(l.id), createTab());
  map.select(2);
  assert.equal(map.current().met, false);
  assert.equal(map.progress(2).count, 0);
  medals.add(id(248));
  assert.equal(map.current().met, true);
  assert.equal(map.current().next, entry(291));
  assert.equal(map.progress(2).count, 1);
  assert.equal(s.album[id(248)].length, 2);
});

test('stale or unavailable tab storage never selects an unrelated route', () => {
  const s = {levelId: id(1), album: {}};
  for (const value of ['2', 'unknown', '-1', '88', '0.5', ' ', '']) {
    const map = createJourney(catalog, s, () => false, createTab(value));
    assert.equal(map.current(), undefined);
  }
  const fail = () => { throw Error('Storage blocked'); };
  const map = createJourney(catalog, s, () => false, {getItem:fail, setItem:fail});
  map.select(0);
  assert.equal(map.current().number, 1);
  s.levelId = id(248);
  assert.equal(map.current(), undefined);
  map.select(2);
  assert.equal(map.current().number, 1);
});

test('star hints distinguish a recoverable longer solution from a minimum', () => {
  const l = entry(248).level;
  const path = [{id:'part-a', turn:0}];
  const ordinary = guide(l, path, true);
  assert.ok(won(l, [...path, ordinary.move]));
  const shorter = guide(l, path, true, undefined, minimumLayers(l));
  assert.equal(shorter.move, null);
  assert.equal(shorter.undo, 1);
  assert.match(shorter.message, /знака мастера/);
  const miss = [...path, {id:'part-b', turn:0}];
  assert.equal(guide(l, miss, true, undefined, 1).undo, 2);
});

// Check every possible first impression, including the wrong orientations.
// An imperfect start either needs exactly one undo, or still has a shortest win.
test('every first move on all starred sheets has a path back to the goal', () => {
  const starred = routes.flatMap(r => r.stops).filter(stop => stop.master);
  assert.equal(starred.length, 49);
  for (const stop of starred) {
    const l = entry(stop.order).level, goal = minimumLayers(l);
    for (const plate of l.plates) for (const turn of plate.turns) {
      const path = [{id:plate.id, turn}];
      let undone = false;
      while (!won(l, path)) {
        const hint = guide(l, path, true, undefined, goal);
        if (hint.undo) {
          assert.ok(!undone && path.length === 1 && hint.undo === 1, l.id);
          path.pop();
          undone = true;
        } else {
          assert.ok(hint.move && path.length < goal, l.id);
          path.push(hint.move);
        }
      }
      assert.equal(path.length, goal);
    }
  }
});

test('album navigation after another tab switched orders clears the old route', () => {
  const tab = createTab('0'), s = {levelId: id(11), album: {}};
  const load = () => createJourney(catalog, s, () => false, tab);
  const map = load();
  assert.equal(map.current(), undefined);
  s.levelId = id(1);
  map.select();
  assert.equal(load().current(), undefined);
});

test('second-page itineraries resume midway, wrap and count the right proofs', () => {
  for (const [index, route] of routes.entries()) {
    if (index < 8) continue;
    const tab = createTab(), medals = new Set();
    const first = route.stops[0], middle = route.stops[4];
    const s = {levelId: id(middle.order), album: {}};
    for (const stop of route.stops) {
      if (stop !== first || stop.master) s.album[id(stop.order)] = [];
      if (stop !== first && stop.master) medals.add(id(stop.order));
    }
    const load = () => createJourney(catalog, s, l => medals.has(l.id), tab);
    load().select(index);
    const active = load().current();
    assert.equal(active.index, index);
    assert.equal(active.number, 5);
    assert.equal(active.count, 7);
    assert.equal(active.next, entry(first.order));
    s.levelId = id(first.order);
    assert.equal(load().current().met, false);
    if (first.master) medals.add(s.levelId);
    else s.album[s.levelId] = [];
    assert.equal(load().current().done, true);
    assert.equal(load().progress(0).count, 0);
  }
});
