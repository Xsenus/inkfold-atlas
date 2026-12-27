import assert from 'node:assert/strict';
import test from 'node:test';
import {replay, won} from '../.test-build/core.js';
import {guide, minimumLayers, workshopBrief} from '../.test-build/guidance.js';
import {levels} from '../.test-build/levels.js';
import {referencePaint} from '../.test-build/solver.js';

const order = n => levels[n-1];
const move = (id,turn=0) => ({id,turn});

test('every order has a distinct label and a workshop brief', () => {
  assert.equal(new Set(levels.map(l => l.title.trim().toLowerCase())).size, levels.length);
  for (const level of levels) {
    assert.ok(workshopBrief(level).trim(), level.id);
    assert.doesNotMatch(workshopBrief(level), /другой другой/, level.id);
  }
  assert.match(workshopBrief(order(1)), /Опустить пресс/);
  assert.match(workshopBrief(order(2)), /Отменить ход/);
  assert.match(workshopBrief(order(3)), /Повернуть/);
  assert.equal(workshopBrief(order(8)), order(8).brief);
});

test('a hint points to a mismatch and reveals one playable step only on request', () => {
  const level = order(3);
  const hint = guide(level, []);
  assert.equal(hint.move, null);
  assert.match(hint.message, /строку/);
  assert.ok(hint.message.endsWith(level.note));
  const help = guide(level, [], true, move('step'));
  assert.equal(help.cell, hint.cell);
  assert.deepEqual(help.move, move('step',3));
  assert.match(help.message, /270°/);
  assert.equal(guide(level,[help.move]), null);
});

test('a wrong order undoes only the lost suffix and points at the actual conflict', () => {
  const tower = guide(order(2), [move('square'),move('tower')]);
  assert.equal(tower.undo, 2);
  assert.equal(tower.cell, 4);
  assert.match(tower.message, /В образце: кирпичный круг\./);
  const safe = Object.freeze([Object.freeze(move('lanterns')),Object.freeze(move('street'))]);
  assert.equal(guide(order(5),safe,true).undo, 1);
  assert.equal(guide(order(5),safe.slice(0,1),true).undo, 0);
  const stain = guide(order(600),[move('f',2)]);
  assert.equal(stain.cell, 19);
  assert.equal(stain.undo, 1);
  assert.equal(stain.move, null);
  assert.match(stain.message, /чистая бумага/);
});

test('any equally short selected placement wins ties, including symmetric rotations', () => {
  for (const candidate of [move('posts'), move('lintels')]) {
    assert.deepEqual(guide(order(4),[],true,candidate).move, candidate);
  }
  for (const angle of [1,3]) {
    const candidate = move('arch-pillars',angle);
    assert.deepEqual(guide(order(6),[],true,candidate).move, candidate);
  }
  assert.deepEqual(guide(order(2),[],true,move('square')).move, move('tower'));
});

test('the optional target allows longer valid solutions and repair of a prior layer', () => {
  assert.equal(minimumLayers(order(248)),1);
  const alternate = [move('part-a'),move('part-b',1)];
  assert.deepEqual(guide(order(248),alternate.slice(0,1),true,alternate[1]).move, alternate[1]);
  assert.equal(guide(order(248),alternate),null);
  const repaired = [move('reversible',2),move('ground')];
  const hint = guide(order(57),repaired,true,move('correction'));
  assert.equal(hint.undo,0);
  assert.deepEqual(hint.move,move('correction'));
  assert.ok(won(order(57),[...repaired,hint.move,move('index')]));
});

test('each of the 1,000 boards finishes at its target length without a stored recipe', () => {
  let spare = 0;
  for (const level of levels) {
    const target = level.target.join('');
    const length = minimumLayers(level);
    assert.ok(length > 0 && length <= level.plates.length, level.id);
    if (length < level.plates.length) spare++;
    const path = [];
    for (let i=0; i<length; i++) {
      const hint = guide(level,path);
      assert.equal(hint.move,null,level.id);
      if (!i) assert.ok(hint.message.endsWith(level.note),level.id);
      const step = guide(level,path,true);
      assert.equal(step.cell,hint.cell,level.id);
      assert.notEqual(replay(level,path)[step.cell],target[step.cell],level.id);
      assert.equal(step.undo,0,level.id);
      path.push(step.move);
      assert.equal(replay(level,path)[step.cell],target[step.cell],level.id);
    }
    assert.ok(won(level,path),level.id);
    assert.equal(referencePaint(level,path),target,level.id);
    assert.equal(guide(level,path,true),null,level.id);
  }
  assert.equal(spare,691);
});
