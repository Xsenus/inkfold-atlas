import {coverage, replay, type Cell, type Level, type Move} from './core.js';

// Each entry describes the tile at the same offset in the original sheet.
// Even printing the same ink again counts as contact with the plate.
export type Change = 'fixed' | 'spoiled' | 'changed' | 'wrong' | 'same' | 'outside';
export type Rubbing = {
  cells: Cell[];
  changes: Change[];
  previous: number;
  matched: number;
  summary: string;
};

export function rubbing(level: Level, before: readonly Cell[], move: Move): Rubbing {
  const plate = level.plates.find(p => p.id === move.id);
  if (!plate || !plate.turns.includes(move.turn)) throw new Error('Invalid rubbing pose');
  const target = level.target.join('');
  if (before.length !== target.length) throw new Error('Invalid rubbing sheet');
  let previous = 0;
  for (let i=0; i<before.length; i++) {
    const cell = before[i];
    if (cell !== '.' && cell !== 'B' && cell !== 'O' && cell !== 'K') throw new Error('Invalid rubbing cell');
    if (cell === target[i]) previous++;
  }
  const cells = [...before], changes = Array<Change>(cells.length).fill('outside');
  let fixed = 0, spoiled = 0, changed = 0, stained = false;
  for (const i of coverage(plate.mask, move.turn)) {
    cells[i] = plate.ink;
    if (before[i] === cells[i]) {
      changes[i] = cells[i] === target[i] ? 'same' : 'wrong';
    } else if (cells[i] === target[i]) {
      changes[i] = 'fixed';
      fixed++;
    } else if (before[i] === target[i]) {
      changes[i] = 'spoiled';
      spoiled++;
      if (target[i] === '.') stained = true;
    } else {
      changes[i] = 'changed';
      changed++;
    }
  }
  const matched = previous + fixed - spoiled;
  let summary = 'Верных клеток — ' + matched + ' из ' + cells.length + '. ';
  if (stained) summary += 'Краска закроет просвет.';
  else if (!fixed && !spoiled) summary += changed ? 'Цвет изменится, число ошибок останется прежним.' : 'Рисунок не изменится.';
  else if (matched === cells.length) summary += 'Полное совпадение с образцом.';
  else if (!spoiled) summary += 'Новых совпадений — ' + fixed + '.';
  else summary += (fixed ? 'Исправлений — ' + fixed + '. ' : '') + 'Потеряно совпадений — ' + spoiled + '.';
  return {cells, changes, previous, matched, summary};
}

// Locations are in the same one-based coordinates as the workshop.
function spot(i: number, size: number) {
  if (i === (size*size-1)/2) return 'В центре';
  if (i === 0) return 'В верхнем левом углу';
  if (i === size-1) return 'В верхнем правом углу';
  if (i === size*(size-1)) return 'В нижнем левом углу';
  if (i === size*size-1) return 'В нижнем правом углу';
  return 'На пересечении строки ' + (Math.floor(i/size)+1) + ' и столбца ' + (i%size+1);
}

// Inspect only the artwork and printable masks. No solution or move order is
// consulted. A mark on a paper cell can never be erased by a later impression.
export function tactic(level: Level, fixed: readonly Move[] = []): string {
  const size = level.target.length, target = level.target.join('');
  const base = replay(level, fixed);
  const plates = level.plates.filter(p => !fixed.some(move => move.id === p.id));
  const poses = plates.flatMap(plate => plate.turns.map(turn => {
    const cells = coverage(plate.mask, turn);
    const paper = cells.find(i => target[i] === '.');
    const useful = cells.filter(i => target[i] === plate.ink);
    return {plate, cells, paper, useful};
  }));
  const safe = poses.filter(p => p.paper === undefined);
  const at = (i: number) => spot(i, size);
  if (fixed.length) {
    const retained = base.findIndex((v,i) => v !== '.' && v === target[i] &&
      safe.some(p => p.cells.includes(i)) && !safe.some(p => p.useful.includes(i)));
    if (retained >= 0)
      return at(retained) + ' сохраните знак основы. Если его перекрыть, вернуть без лишних следов не удастся.';
    for (const p of safe) {
      const risk = p.cells.find(i => base[i] === target[i] && target[i] !== p.plate.ink);
      if (risk !== undefined && p.useful.some(i => base[i] !== target[i]))
        return at(risk) + ' знак основы уже верен. Если его заденет пластина «' + p.plate.title + '», чем вернуть цвет?';
    }
  }
  if (plates.length === 1 && poses.length === 1 && target.includes('.'))
    return 'Сосчитайте просветы на образце. Чистая бумага в нужной клетке тоже считается совпадением.';

  for (const a of safe) for (const b of safe) {
    if (a.plate === b.plate || a.cells.length !== b.cells.length || !a.cells.every(i => b.cells.includes(i))) continue;
    const pair = 'У пластин «' + a.plate.title + '» и «' + b.plate.title + '» ';
    if (a.plate.ink !== b.plate.ink)
      return pair + 'могут совпасть контуры. Какая краска нужна в этих клетках?';
    if (safe.some(p => p.plate === a.plate && p.cells.some(i => !b.cells.includes(i))))
      return pair + 'может совпасть весь след. Сравните, куда ещё дотянется каждая.';
  }

  const centre = (size*size-1)/2;
  const pivot = safe.find(p => p.plate.turns.length > 1 && p.cells.includes(centre) &&
    safe.some(other => other.plate.ink !== p.plate.ink && other.cells.includes(centre)));
  if (pivot)
    return 'Пластина «' + pivot.plate.title + '» задевает центр при любом повороте. От чего зависит цвет этой клетки?';

  // A pair may disagree about the top colour at two different intersections.
  for (const a of safe) for (const b of safe) {
    if (a.plate.ink === b.plate.ink) continue;
    if (a.useful.some(i => b.cells.includes(i)) && b.useful.some(i => a.cells.includes(i)))
      return '«' + a.plate.title + '» и «' + b.plate.title + '» могут пересечься в двух точках разного цвета. Какой знак придётся вернуть?';
  }
  for (const p of poses) {
    if (p.paper !== undefined && safe.some(s => s.plate === p.plate))
      return at(p.paper) + ' нужен просвет. При повороте пластины «' + p.plate.title + '» следите, не заходит ли туда краска.';
  }
  for (const a of safe) for (const b of safe) {
    if (a.plate.ink !== b.plate.ink || a.plate === b.plate) continue;
    if (a.useful.some(i => b.useful.includes(i)) && a.useful.some(i => !b.useful.includes(i))) {
      const pair = '«' + a.plate.title + '» и «' + b.plate.title + '»';
      if (b.cells.every(i => a.cells.includes(i)))
        return pair + ' дают один цвет. Один след помещается в другом. Что добавит большая форма?';
      return pair + ' могут оставить общую метку. Сравните края, где их следы расходятся.';
    }
  }
  for (const p of safe) for (const i of p.useful) {
    const other = safe.find(s => s.cells.includes(i) && s.plate.ink !== p.plate.ink);
    if (other)
      return at(i) + ' могут встретиться «' + p.plate.title + '» и «' + other.plate.title + '». Чей след нужен сверху?';
  }
  const covered = safe.find(p => p.useful.length !== p.cells.length);
  if (covered)
    return 'Сравните все выступы пластины «' + covered.plate.title + '» с образцом. Какие из них оставят лишний след?';
  return 'Сравните рисунок с контурами пластин. Найдите метки, которые можно добавить одним нажатием.';
}
