import assert from 'node:assert/strict';
import test from 'node:test';
import {guide, minimumLayers, workshopBrief} from '../.test-build/guidance.js';
import {levels} from '../.test-build/levels.js';
import {referencePaint} from '../.test-build/solver.js';

const order = n => levels[n - 1];

test('press clues are short, distinct and leave the archived briefs intact', () => {
  const selected = [
    6,9,10,12,14,16,17,19,20,22,32,38,40,48,53,62,82,84,
    89,100,105,120,132,177,206,219,233,267,354,479,615,720,736,931,950,987
  ];
  const clues = selected.map(n => {
    const level = order(n), original = level.brief, clue = workshopBrief(level);
    assert.equal(level.brief, original, level.id);
    assert.notEqual(clue, original, level.id);
    assert.ok(clue.length <= 96, level.id);
    assert.doesNotMatch(clue, /[:;°]/, level.id);
    return clue;
  });
  assert.equal(new Set(clues).size, selected.length);
});

test('the landmarks in the prompts occur on the sheet even when later layers hide them', () => {
  // Coordinates are one-based, as on the press. Paint each layer in isolation
  // to include repeat impressions of the same colour.
  for (const [n,row,column,inks] of [
    [9,1,2,'KB'], [10,2,2,'OB'], [10,3,2,'BO'], [12,2,3,'KBO'],
    [16,3,3,'BOKB'], [17,4,4,'KO'], [19,2,3,'BKO'], [22,5,5,'OB'],
    [32,2,4,'KBK'], [40,3,3,'KO'], [48,5,4,'BO'], [48,5,5,'OO'],
    [84,4,2,'BK'], [89,5,3,'OK'], [100,5,3,'KB'], [736,5,2,'BK']
  ]) {
    const level = order(n), path = [];
    const cell = (row - 1) * level.target.length + column - 1;
    for (let i = 0; i < minimumLayers(level); i++) path.push(guide(level,path,true).move);
    const history = path.map(move => referencePaint(level,[move])[cell]).filter(c => c !== '.');
    assert.equal(history.join(''), inks, level.id);
  }
});

test('paper, corners and decoys agree with the actual print', () => {
  for (const n of [6,14]) assert.equal(order(n).target[1], '....');
  assert.equal(order(62).target[0], '.....');
  assert.equal(order(62).target[2][2], '.');
  const sheet = order(120).target;
  assert.equal(sheet[0][0] + sheet[0][4] + sheet[4], 'KKO...K');
  assert.doesNotMatch(order(736).target[4], /B/);
  const level = order(132);
  const tests = level.plates.filter(p => p.ink === 'K');
  assert.doesNotMatch(level.target.join(''), /K/);
  assert.equal(tests.length, 2);
  const stains = tests.filter(p => [...referencePaint(level,[{id:p.id,turn:0}])]
    .some((cell,i) => cell === 'K' && level.target.join('')[i] === '.'));
  assert.equal(stains.length, 1);
});

test('each rotation clue distinguishes the available positions', () => {
  function prints(n, id) {
    const level = order(n);
    return level.plates.find(p => p.id === id).turns.map(turn =>
      referencePaint(level,[{id,turn}]));
  }
  assert.ok(prints(53,'point').every(sheet => sheet[12] === 'B'));
  assert.equal(prints(233,'b').filter(sheet => sheet[6] === 'B').length, 1);
  const diagonal = prints(931,'b').map(sheet =>
    [...sheet].filter((ink,i) => ink === 'B' && order(931).target.join('')[i] === 'B').length);
  assert.deepEqual(diagonal.sort(), [2,3]);
  for (const [n,id] of [[219,'proof'],[987,'a']]) {
    const target = order(n).target.join(''), sheets = prints(n,id);
    assert.equal(sheets.length, 3);
    assert.equal(sheets.filter(s => [...s].some((c,i) => c !== '.' && target[i] === '.')).length, 1);
  }
});
