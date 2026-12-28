import assert from 'node:assert/strict';
import test from 'node:test';
import {createEngravings, engravings, ENGRAVING_KEY, shift} from '../.test-build/engravings.js';
import {SLOTS} from '../.test-build/save.js';
import {folioArt} from '../.test-build/folio-art.js';

const goal = n => Array.from({length:n*n}, (_,i) => i);
const key = board => board.join(',');
const reverse = m => ({...m, dir:-m.dir});
function memory() {
  const data = new Map();
  return {data, getItem:k => data.get(k) ?? null, setItem:(k,v) => data.set(k,v)};
}
function choices(n) {
  const list = [];
  for (const axis of ['row','column']) for (let line=0; line<n; line++) {
    for (const dir of [1,-1]) list.push({axis,line,dir});
  }
  return list;
}

// Independent moves use a matrix transpose and rotate a copied row. No engine
// shifts, scramble letters or hint waypoints enter the minimum calculation.
function reference(board, {axis, line, dir}) {
  const n = Math.sqrt(board.length);
  const transpose = rows => rows[0].map((_,i) => rows.map(row => row[i]));
  let rows = Array.from({length:n}, (_,i) => board.slice(i*n, i*n+n));
  if (axis === 'column') rows = transpose(rows);
  const row = rows[line];
  if (dir === 1) row.unshift(row.pop());
  else row.push(row.shift());
  return (axis === 'column' ? transpose(rows) : rows).flat();
}

function search(start, depth) {
  const n = Math.sqrt(start.length);
  // On a two-tile line both directions give the same transition.
  const actions = choices(n).filter(m => n !== 2 || m.dir === 1);
  const root = {board:start, distance:0};
  const seen = new Map([[key(start), root]]);
  let frontier = [root];
  for (let distance=1; distance<=depth; distance++) {
    const next = [];
    for (const state of frontier) for (const action of actions) {
      const board = reference(state.board, action), code = key(board);
      const known = seen.get(code);
      if (!known) {
        const reached = {board, distance};
        seen.set(code, reached);
        next.push(reached);
      }
    }
    frontier = next;
  }
  return seen;
}

// From an optimal midpoint, walk towards either root along strictly shorter
// distances. This recovers all shortest solutions, including different starts.
function* towards(root, state) {
  if (!state.distance) { yield []; return; }
  const n = Math.sqrt(state.board.length);
  for (const move of choices(n)) {
    if (n === 2 && move.dir < 0) continue;
    const next = root.get(key(reference(state.board, move)));
    if (next?.distance !== state.distance-1) continue;
    for (const path of towards(root, next)) yield [move, ...path];
  }
}

function finish(game, limit) {
  let steps = 0;
  while (!game.solved) {
    assert.ok(++steps <= limit, game.puzzle.title + ' hint loop');
    const move = game.hint(), before = game.board;
    assert.deepEqual(game.hint(), move);
    assert.ok(game.play(move));
    assert.deepEqual(game.board, reference(before, move));
  }
  assert.deepEqual(game.board, goal(game.puzzle.size));
  assert.equal(game.hint(), null);
  return steps;
}

// Meet at one fixed depth to avoid counting a shortest path twice.
function meet(initial, n, limit) {
  const fromStart = search(initial, Math.floor(limit/2));
  const fromGoal = search(goal(n), Math.ceil(limit/2));
  let min = Infinity;
  const paths = [];
  for (const [board, a] of fromStart) {
    const b = fromGoal.get(board);
    if (!b) continue;
    const d = a.distance + b.distance;
    if (d < min) {min = d; paths.length = 0;}
    if (d === min && a.distance === Math.floor(d/2)) {
      for (const left of towards(fromStart, a)) for (const right of towards(fromGoal, b))
        paths.push([...left].reverse().map(reverse).concat(right));
    }
  }
  return {min,paths};
}

// At depth 5 a full second frontier is expensive. Instead, each tile has
// a horizontal and vertical wrap distance. A row shift can reduce only the
// horizontal sum by at most n. Column shifts have the opposite restriction.
// Enumerate all paths that could still fit, preserving every optimal prefix.
function bounded(initial, n, limit) {
  const actions = choices(n), paths = [], path = [];
  let min = limit;
  function visit(board) {
    let x = 0, y = 0;
    for (const [i,tile] of board.entries()) {
      const dx = Math.abs(i % n - tile % n), dy = Math.abs(Math.floor(i/n) - Math.floor(tile/n));
      x += Math.min(dx, n-dx);
      y += Math.min(dy, n-dy);
    }
    if (path.length + Math.ceil(x/n) + Math.ceil(y/n) > min) return;
    if (!x && !y) {
      if (path.length < min) {min = path.length; paths.length = 0;}
      paths.push([...path]);
      return;
    }
    for (const move of actions) {
      path.push(move);
      visit(reference(board,move));
      path.pop();
    }
  }
  visit(initial);
  return {min:paths.length ? min : Infinity, paths};
}

test('eighteen layouts, independent shortest distances, number of shortest paths and full hint playthrough', () => {
  const game = createEngravings(memory(), memory());
  assert.equal(engravings.length, 18);
  for (const field of ['id','title','initial']) {
    assert.equal(new Set(engravings.map(p => String(p[field]))).size, 18);
  }
  const distances = [], counts = [];
  let total = 0;
  for (const [i,p] of engravings.entries()) {
    const {size:n, initial} = p;
    assert.deepEqual([...initial].sort((a,b) => a-b), goal(n));
    const {min,paths} = p.minimum <= 8 ? meet(initial, n, p.minimum) : bounded(initial, n, p.minimum);
    assert.equal(min, p.minimum, p.title);
    distances.push(min);
    counts.push(paths.length);
    assert.ok(game.select(i));
    assert.equal(game.puzzle, p);
    assert.deepEqual(game.board, initial);
    total += finish(game, min);
    assert.equal(game.best(i), min);
    assert.equal(game.play(game.last), false);
    for (const path of paths) for (let cut=1; cut<=path.length; cut++) {
      game.reset();
      for (const move of path.slice(0, cut)) assert.ok(game.play(move));
      assert.equal(finish(game, min-cut), min-cut);
    }
  }
  assert.deepEqual(distances, [1,2,3,3,4,4,5,5,6,6,7,8,8,8,9,9,10,10]);
  assert.deepEqual(counts, [1,1,4,2,4,1,4,1,8,1,2,1,4,1,8,1,4,1]);
  assert.equal(total, 108);
  assert.equal(game.count(), 18);
});

test('shifts wrap exactly one line, invert and leave the original board untouched', () => {
  for (const {size,initial} of engravings) for (const move of choices(size)) {
    const result = shift(initial, move);
    assert.deepEqual(result, reference(initial, move));
    assert.deepEqual(shift(result, reverse(move)), initial);
  }
  const game = createEngravings(memory(), memory());
  const move = game.hint();
  for (const bad of [null, {}, {...move,line:-1}, {...move,line:2}, {...move,line:0.5},
      {...move,dir:0}, {...move,dir:'1'}, {...move,axis:'diagonal'}]) {
    assert.throws(() => shift(goal(2), bad), RangeError);
    assert.equal(game.play(bad), false);
  }
  for (const board of [[0,0,1,2], [0,1,2,4], goal(5), goal(1), [0,1,2]])
    assert.throws(() => shift(board, move), RangeError);
  assert.equal(game.moves, 0);
  assert.equal(game.select(18), false);
  assert.equal(game.select(-1), false);
});

test('hints converge after every opening pair, including wrong shifts and immediate reversals', () => {
  const game = createEngravings(memory(), memory());
  for (const [i,p] of engravings.entries()) {
    game.select(i);
    const actions = choices(p.size);
    for (const first of actions) for (const second of actions) {
      game.reset();
      game.play(first);
      game.play(second);
      finish(game, p.minimum + 2);
    }
  }
});

test('long walks and repeated loops remain recoverable after undo, reload and a new branch', () => {
  const storage = memory(), tab = memory();
  const game = createEngravings(storage, tab);
  game.select(11);
  const actions = choices(4);
  let seed = 427;
  for (let i=0; i<180; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const move = actions[seed >>> 28];
    assert.ok(game.play(move));
    if (i%5 === 0) {
      game.play(reverse(move));
      game.play(move);
    }
  }
  const before = game.board, last = game.last;
  assert.ok(game.undo());
  assert.deepEqual(game.nextRedo, last);
  const restored = createEngravings(storage, tab);
  assert.equal(restored.index, 11);
  assert.deepEqual(restored.board, game.board);
  assert.deepEqual(restored.last, game.last);
  assert.ok(restored.canRedo && restored.redo());
  assert.deepEqual(restored.board, before);
  assert.ok(restored.undo());
  assert.ok(restored.play(actions[0]));
  assert.equal(restored.canRedo, false);
  assert.equal(restored.redo(), false);
  finish(restored, restored.moves + 8);
  assert.ok(restored.reset());
  assert.equal(restored.moves, 0);
  assert.equal(restored.canUndo || restored.canRedo, false);
  assert.equal(restored.last, undefined);
  assert.equal(restored.nextRedo, undefined);
  assert.equal(restored.undo(), false);
});

test('drafts are per puzzle and per tab, records keep the best verified win across tabs and resets', () => {
  const storage = memory(), tab = memory();
  for (const key of SLOTS) storage.setItem(key, 'unrelated');
  const first = createEngravings(storage, tab);
  const other = createEngravings(storage, memory());
  first.select(7);
  first.play(first.hint());
  const partial = first.board;
  first.select(2);
  const start = first.hint();
  first.play(start);
  first.play(reverse(start));
  finish(first, 3);
  assert.equal(first.best(2), 5);
  assert.equal(other.best(2), 5);
  assert.equal(other.started(7), false);
  other.select(2);
  finish(other, 3);
  assert.equal(first.best(2), 3);
  first.undo();
  first.redo();
  first.reset();
  assert.equal(first.best(2), 3);
  const reloaded = createEngravings(storage, tab);
  assert.equal(reloaded.index, 2);
  assert.equal(reloaded.moves, 0);
  assert.equal(reloaded.best(2), 3);
  assert.equal(reloaded.count(), 1);
  assert.ok(reloaded.started(7));
  reloaded.select(7);
  assert.deepEqual(reloaded.board, partial);
  finish(reloaded, 4);
  for (const key of SLOTS) assert.equal(storage.getItem(key), 'unrelated');
});

test('invalid sequences, out-of-range lines, fabricated records and shifts after victory are preserved but ignored', () => {
  const storage = memory(), tab = memory();
  const key = ENGRAVING_KEY + engravings[0].id;
  for (const invalid of ['', 'not moves', '1', 'C', 'z', 'B', 'AA', 'a'.repeat(18000)]) {
    storage.setItem(key, invalid);
    const game = createEngravings(storage, memory());
    assert.equal(game.best(0), null);
    assert.ok(game.notice);
    game.reset();
    finish(game, 1);
    assert.equal(game.best(0), 1);
    assert.equal(storage.getItem(key), invalid);
  }
  for (const invalid of ['', '9/B', '0/AA', '1/Y', '0//B', '0//A/A', '0//', '-1/B', '1.1/B', '0/' + 'B'.repeat(18000)]) {
    const draft = key + '.draft';
    tab.setItem(draft, invalid);
    const game = createEngravings(memory(), tab);
    assert.deepEqual(game.board, game.puzzle.initial);
    assert.ok(game.notice);
    assert.equal(game.canRedo, false);
    finish(game, 1);
    assert.equal(tab.getItem(draft), invalid);
  }
});

test('blocked storage, discarded writes and exceptions after commit never prevent play', () => {
  const denied = () => {throw Error('blocked');};
  for (const store of [{getItem:denied,setItem:denied}, {getItem:()=>null,setItem:()=>{}}]) {
    const game = createEngravings(store, store);
    game.select(5);
    finish(game, 4);
    assert.ok(game.notice);
    assert.equal(game.best(5), 4);
    assert.ok(game.undo() && game.redo());
  }
  const storage = memory();
  storage.setItem = (key, value) => {storage.data.set(key, value); denied();};
  const game = createEngravings(storage, storage);
  finish(game, 1);
  assert.equal(game.notice, '');
  assert.equal(createEngravings(storage, memory()).count(), 1);
});

test('a valid replay in the tab also recovers a win when the persistent write was lost', () => {
  const blocked = {getItem:()=>null, setItem:()=>{}};
  const tab = memory(), game = createEngravings(blocked, tab);
  game.select(11);
  finish(game, 8);
  assert.ok(game.notice);
  game.undo();
  const recovered = createEngravings(blocked, tab);
  assert.equal(recovered.count(), 1);
  assert.equal(recovered.best(11), 8);
  assert.ok(!recovered.solved && recovered.redo() && recovered.solved);
  assert.equal(createEngravings(blocked, memory()).count(), 0);
});

test('restart retries a recovered proof before clearing the winning draft', () => {
  const tab = memory(), storage = memory();
  const lost = {getItem:storage.getItem, setItem:()=>{}};
  const first = createEngravings(lost, tab);
  finish(first, 1);
  assert.ok(first.notice);
  const recovered = createEngravings(storage, tab);
  assert.equal(recovered.best(0), 1);
  assert.ok(recovered.reset());
  assert.equal(createEngravings(storage, memory()).best(0), 1);
  assert.equal(createEngravings(storage, tab).moves, 0);
});

test('a pending better proof survives persistent refusal, undo, branching and restarts', () => {
  const tab = memory(), storage = memory(), lost = {getItem:storage.getItem, setItem:()=>{}};
  // An older permanent record must not hide a shorter, recovered solution.
  const other = createEngravings(storage, memory());
  other.select(2);
  const move = other.hint();
  other.play(move);
  other.play(reverse(move));
  finish(other, 3);
  assert.equal(other.best(2), 5);
  const game = createEngravings(lost, tab);
  game.select(2);
  finish(game, 3);
  assert.ok(game.undo() && game.undo());
  assert.ok(game.play(reverse(move)));
  const restored = createEngravings(lost, tab);
  assert.equal(restored.best(2), 3);
  assert.deepEqual(restored.board, game.board);
  assert.equal(restored.canRedo, false);
  assert.ok(restored.reset() && restored.notice);
  const next = createEngravings(storage, tab);
  assert.equal(next.best(2), 3);
  assert.equal(next.moves, 0);
  assert.ok(next.play(next.hint()));
  assert.equal(other.best(2), 3);
  assert.equal(tab.getItem(ENGRAVING_KEY + engravings[2].id + '.draft').split('/').length, 2);
});

test('the original final record and draft coexist with the new final picture', () => {
  const storage = memory(), tab = memory();
  const old = ENGRAVING_KEY + 'engraving-12';
  storage.setItem(old, 'ZdYCxbWa');
  tab.setItem(old + '.draft', '4/ZdYCxbWa');
  const game = createEngravings(storage, tab);
  assert.equal(game.best(11), 8);
  game.select(11);
  assert.equal(game.moves, 4);
  const half = game.board;
  game.select(17);
  finish(game, 10);
  const again = createEngravings(storage, tab);
  assert.equal(again.count(), 2);
  assert.equal(again.best(17), 10);
  again.select(11);
  assert.deepEqual(again.board, half);
  for (let i=0; i<4; i++) assert.ok(again.redo());
  assert.ok(again.solved);
  assert.equal(storage.getItem(old), 'ZdYCxbWa');
});

test('the six new woodcuts are distinct self-contained SVGs with animatable parts', () => {
  const actors = [
    {wheel:1,cabin:16,boat:1}, {gulls:1,fluke:1}, {cloud:1,kite:1},
    {smoke:1,airship:1}, {turtle:1,flipper:2,fish:1}, {firebird:1,wing:2,sparks:1}
  ];
  const seen = new Set();
  for (const [i,expected] of actors.entries()) {
    const svg = folioArt(12+i);
    assert.match(svg, /^<svg [^>]+viewBox="0 0 600 600"/);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|<script|<image|href\s*=|url\((?!#)/);
    const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(match=>match[1]));
    for (const [,name] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(name));
    const parts = {};
    for (const [,name] of svg.matchAll(/<g data-actor="([^"]+)">/g))
      parts[name] = 1 + (parts[name] ?? 0);
    assert.deepEqual(parts, expected);
    seen.add(svg);
  }
  assert.equal(seen.size, 6);
});
