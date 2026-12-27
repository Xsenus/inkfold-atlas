// Run after npm test. Forward oracle for the workshop's backward hint search.
import assert from 'node:assert/strict';
import {guide, minimumLayers} from '../.test-build/guidance.js';
import {levels} from '../.test-build/levels.js';
import {referencePaint} from '../.test-build/solver.js';

function audit(level) {
  const target = level.target.join('');
  const states = new Map();
  const choices = level.plates.flatMap(p => p.turns.map(turn => ({id:p.id, turn})));

  function visit(path, parent) {
    const sheet = referencePaint(level, path);
    // Future presses depend on available plates and which cells still differ.
    // Retain one real history per class to also check the minimum rollback.
    const key = path.map(m => m.id).sort().join(',') + ':' +
      [...sheet].map((ink,i) => ink === target[i] ? '=' : 'x').join('');
    if (states.has(key)) return states.get(key);
    const state = {path, parent, sheet, remaining: Infinity, options: []};
    states.set(key, state);
    if (sheet === target) state.remaining = 0;
    else for (const move of choices) {
      if (path.some(m => m.id === move.id)) continue;
      const after = visit([...path,move], state);
      state.options.push({move, after});
      state.remaining = Math.min(state.remaining, 1 + after.remaining);
    }
    return state;
  }

  const root = visit([], null);
  assert.ok(Number.isFinite(root.remaining), level.id);
  assert.equal(minimumLayers(level), root.remaining, level.id);
  let blocked = 0, complete = 0;
  for (const state of states.values()) {
    const hint = guide(level, state.path, true);
    if (!state.remaining) {
      assert.equal(hint, null, level.id);
      complete++;
      continue;
    }
    assert.ok(hint && hint.cell >= 0 && hint.cell < target.length, level.id);
    assert.notEqual(state.sheet[hint.cell], target[hint.cell], level.id);
    if (!Number.isFinite(state.remaining)) {
      let undo = 0;
      for (let s = state; !Number.isFinite(s.remaining); s = s.parent) undo++;
      assert.equal(hint.undo, undo, level.id);
      assert.equal(hint.move, null, level.id);
      blocked++;
    } else {
      assert.equal(hint.undo, 0, level.id);
      const result = state.options.find(({move}) => move.id === hint.move?.id && move.turn === hint.move.turn);
      assert.equal(result?.after.remaining, state.remaining - 1, level.id);
      assert.equal(result.after.sheet[hint.cell], target[hint.cell], level.id);
      for (const {move, after} of state.options) {
        if (after.remaining === state.remaining - 1)
          assert.deepEqual(guide(level, state.path, true, move).move, move, level.id);
      }
    }
  }
  const starts = root.options.filter(option => Number.isFinite(option.after.remaining));
  const optimal = starts.filter(option => option.after.remaining === root.remaining - 1);
  return {id:level.id, minimum:root.remaining, plates:level.plates.length, openings:choices.length, viable:starts.length,
    optimal:optimal.length, states:states.size, blocked, complete};
}

const rows = levels.map(audit);
const total = key => rows.reduce((s,r) => s+r[key], 0);
console.log(JSON.stringify({
  orders: rows.length,
  states: total('states'),
  blocked: total('blocked'),
  complete: total('complete'),
  minimumLayers: Object.fromEntries([1,2,3,4,5,6].map(n => [n, rows.filter(r => r.minimum === n).length])),
  sparePlates: rows.filter(r => r.minimum < r.plates).length,
  oneViableOpening: rows.filter(r => r.viable === 1).length,
  multipleOptimalOpenings: rows.filter(r => r.optimal > 1).length,
  ...(process.argv.includes('--details') ? {rows} : {})
}, null, 2));
