import {createPuzzleBook,tiles,type Attempt,type Store} from './puzzle-book.js';
import {SLOTS} from './save.js';

export type Shift = {axis: 'row' | 'column'; line: number; dir: 1 | -1};
export type Engraving = {
  id: string;
  title: string;
  size: number;
  minimum: number;
  initial: readonly number[];
};

// One character per press. A–D move rows right, W–Z move columns down.
// Lowercase letters reverse the direction. Lines and tile numbers start at 0.
const directions = {row: 'ABCD', column: 'WXYZ'};
const moves = new Map<string, Shift>();
for (const axis of ['row', 'column'] as const) {
  for (const [line, letter] of [...directions[axis]].entries()) {
    moves.set(letter, {axis, line, dir: 1});
    moves.set(letter.toLowerCase(), {axis, line, dir: -1});
  }
}
function inverse(c: string) {
  return c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase();
}
function moveAt(c: string): Shift | undefined {
  const m = moves.get(c);
  if (m) return {...m};
}
function encode(size: number, m: Shift) {
  if (!m || (m.axis !== 'column' && m.axis !== 'row') || (m.dir !== 1 && m.dir !== -1) ||
      !Number.isInteger(m.line) || m.line < 0 || m.line >= size) return;
  const letter = directions[m.axis][m.line];
  return m.dir === 1 ? letter : inverse(letter);
}

// A tile's identity is its original offset in the artwork. Compact board keys
// allow the hint to recognise loops without storing mutable copies of the grid.
const target = (size: number) => '0123456789abcdef'.slice(0, size*size);
const boardKey = (p: Engraving) => p.initial.map(i => i.toString(16)).join('');
function slide(key: string, size: number, letter: string) {
  const {axis, line, dir} = moves.get(letter)!;
  const start = axis === 'row' ? line*size : line;
  const step = axis === 'row' ? 1 : size;
  const next = [...key];
  for (let i=0; i<size; i++)
    next[start + (i + dir + size) % size * step] = key[start + i*step];
  return next.join('');
}

export function shift(board: readonly number[], move: Shift): number[] {
  const n = Math.sqrt(board.length);
  if (!Number.isInteger(n) || n < 2 || n > 4 || new Set(board).size !== board.length ||
      [...board].some(i => !Number.isInteger(i) || i < 0 || i >= board.length))
    throw new RangeError('Invalid tile permutation');
  const letter = encode(n, move);
  if (!letter) throw new RangeError('Invalid shift');
  return tiles(slide(board.map(i => i.toString(16)).join(''), n, letter));
}

// Authored from the finished picture. Each prefix is a waypoint at a known
// distance. Independent enumeration checks all eighteen minima.
const layouts = [
  ['01', 'Маяк на рассвете', 2, 'A'],
  ['02', 'Красный трамвай', 2, 'BX'],
  ['03', 'Облачный шар', 2, 'AWB'],
  ['04', 'Тихая бухта', 3, 'aCY'],
  ['05', 'Северный экспресс', 3, 'XwAb'],
  ['06', 'Над крышами', 3, 'BYbx'],
  ['07', 'У старой мельницы', 3, 'ACwBy'],
  ['08', 'Лунная обсерватория', 3, 'BxayC'],
  ['09', 'Мост в ущелье', 4, 'BDwXaC'],
  ['10', 'Белые паруса', 4, 'BXczDx'],
  ['11', 'Зимний город', 4, 'XBzAcwD'],
  ['12', 'Полярное сияние', 4, 'AwBXcyDz'],
  ['13', 'Колесо у реки', 4, 'AwBxdCyZ'],
  ['14', 'Китовый пролив', 4, 'AxcZBwDy'],
  ['15', 'Бумажный змей', 4, 'AdwYcxBzW'],
  ['16', 'Воздушный порт', 4, 'XbWcYdZax'],
  ['17', 'Пёстрый риф', 4, 'XbWAzyCdXB'],
  ['18', 'Жар-птица', 4, 'DwAxCyBzDx'],
] as const;

export const engravings: readonly Engraving[] = layouts.map(([id, title, size, path]) => {
  const key = [...path].reduce((board, letter) => slide(board, size, letter), target(size));
  return {id: 'engraving-' + id, title, size, minimum: path.length, initial: Object.freeze(tiles(key))};
});

type Advice = {distance: number; letter: string};
const tables = new Map<number, Map<string, Advice>>();

// Built once on first request for a size. Keep every waypoint, its immediate
// neighbours and the three rings around the goal. No search over all permutations.
function table(size: number) {
  const ready = tables.get(size);
  if (ready) return ready;
  const known = new Map<string, Advice>();
  function remember(key: string, distance: number, letter: string) {
    if ((known.get(key)?.distance ?? Infinity) > distance) known.set(key, {distance, letter});
  }
  remember(target(size), 0, '');
  for (const [, , n, path] of layouts) {
    if (n !== size) continue;
    let board = target(n), distance = 0;
    for (const letter of path) {
      board = slide(board, n, letter);
      remember(board, ++distance, inverse(letter));
    }
  }
  for (let pass=0; pass<3; pass++) {
    for (const [board, {distance}] of [...known]) {
      if (pass && distance !== pass) continue;
      for (const [letter, m] of moves) if (m.line < size)
        remember(slide(board, size, letter), distance + 1, inverse(letter));
    }
  }
  tables.set(size, known);
  return known;
}

function suggest(p: Engraving, a: Attempt): Shift | null {
  const board = a.boards[a.at];
  if (board === target(p.size)) return null;
  const known = table(p.size);
  let best = known.get(board);
  for (const [letter, m] of moves) {
    if (m.line >= p.size) continue;
    const neighbour = known.get(slide(board, p.size, letter));
    if (neighbour && (!best || neighbour.distance + 1 < best.distance))
      best = {distance: neighbour.distance + 1, letter};
  }
  if (best) return moveAt(best.letter)!;
  // Retrace the FIRST visit to this board. Even when the player executes the
  // inverse as a new press, the first visit index decreases until a known board.
  const first = a.boards.indexOf(board);
  return moveAt(inverse(a.path[first-1]))!;
}

export const ENGRAVING_KEY = SLOTS[0] + '.engravings.v1.';

export function createEngravings(storage: Store, tab: Store) {
  return createPuzzleBook<Engraving,Shift>(storage,tab,{
    puzzles: engravings, key: ENGRAVING_KEY, boardKey, moveAt, suggest,
    target: p => target(p.size),
    encode: (p, m) => encode(p.size, m),
    apply: (p, board, c) => slide(board, p.size, c),
    unavailable: 'Не удалось подтвердить сохранение гравюры. После перезагрузки изменения могут исчезнуть.',
    damaged: 'Некоторые записи гравюр не распознаны и оставлены без изменений.'
  });
}
