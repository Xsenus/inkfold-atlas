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
const tiles = (key: string) => [...key].map(c => parseInt(c, 16));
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
// distance. Independent, bidirectional enumeration checks all twelve minima.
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

type Attempt = {path: string; at: number; boards: string[]};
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

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const ENGRAVING_KEY = SLOTS[0] + '.engravings.v1.';
const selection = ENGRAVING_KEY + 'selection';
const proofKey = (p: Engraving) => ENGRAVING_KEY + p.id;
const draftKey = (p: Engraving) => proofKey(p) + '.draft';
// Limit untrusted input and storage work, never a player's number of moves.
const maxSaved = 16384;
const fresh = (p: Engraving): Attempt => ({path: '', at: 0, boards: [boardKey(p)]});

function replay(p: Engraving, path: string) {
  if (path.length > maxSaved) return;
  const boards = [boardKey(p)], goal = target(p.size);
  for (const c of path) {
    const board = boards[boards.length-1], move = moves.get(c);
    if (!move || move.line >= p.size || board === goal) return;
    boards.push(slide(board, p.size, c));
  }
  return boards;
}
function validProof(p: Engraving, path: string) {
  const boards = replay(p, path);
  return boards && boards[boards.length-1] === target(p.size);
}

function decode(p: Engraving, raw: string) {
  // Older drafts contain only cursor/path. A third field carries a verified
  // win when storage rejected it and the new attempt no longer proves it.
  if (raw.length > maxSaved * 2 + 7) return;
  const fields = raw.split('/', 4);
  if (fields.length !== 2 && fields.length !== 3) return;
  const [cursor, path, pending] = fields, at = Number(cursor);
  if (String(at) !== cursor || !Number.isInteger(at) || at < 0 || at > path.length) return;
  if (pending !== undefined && !validProof(p, pending)) return;
  const boards = replay(p, path);
  if (boards) return {attempt:{path, at, boards}, pending};
}

export function createEngravings(storage: Store, tab: Store) {
  let notice = '';
  const unavailable = 'Не удалось подтвердить сохранение гравюры. После перезагрузки изменения могут исчезнуть.';
  const damaged = 'Некоторые записи гравюр не распознаны и оставлены без изменений.';
  const attempts = new Map<Engraving, Attempt>();
  const records = new Map<Engraving, string>();
  const checked = new Map<Engraving, string>();
  const protectedKeys = new Set<string>();
  function protect(key: string) {
    protectedKeys.add(key);
    notice = damaged;
  }
  function read(store: Store, key: string) {
    try { return store.getItem(key); }
    catch {
      notice = unavailable;
      return undefined;
    }
  }
  function write(store: Store, key: string, value: string) {
    if (protectedKeys.has(key)) return false;
    try { store.setItem(key, value); } catch { /* Some stores throw after committing. */ }
    if (read(store, key) === value) return true;
    notice = unavailable;
    return false;
  }
  const selected = read(tab, selection);
  let index = Math.max(0, engravings.findIndex(p => p.id === selected));
  const puzzle = () => engravings[index];

  function remember(p: Engraving, path: string) {
    if ((records.get(p)?.length ?? Infinity) > path.length) records.set(p, path);
  }
  function attempt(p: Engraving) {
    const cached = attempts.get(p);
    if (cached) return cached;
    const key = draftKey(p), raw = read(tab, key);
    const saved = raw == null ? undefined : decode(p, raw);
    if (raw === undefined) protectedKeys.add(key);
    if (raw != null && !saved) protect(key);
    const a = saved?.attempt ?? fresh(p);
    if (saved?.pending) remember(p, saved.pending);
    // If persistent writes failed, a complete replay in this tab still proves
    // a win, including when the player has just undone the last move.
    if (a.boards[a.path.length] === target(p.size)) remember(p, a.path);
    attempts.set(p, a);
    return a;
  }
  function solved() {
    const p = puzzle(), a = attempt(p);
    return a.boards[a.at] === target(p.size);
  }
  // A later, slower win in another tab must not replace a better proof.
  // Recheck the actual record before every write. Never trust a stored score.
  function stored(p: Engraving) {
    const key = proofKey(p);
    if (protectedKeys.has(key)) return;
    const raw = read(storage, key);
    if (raw === undefined) return;
    if (raw === null) return Infinity;
    if (checked.get(p) !== raw) {
      if (!validProof(p, raw)) {
        protect(key);
        return;
      }
      checked.set(p, raw);
    }
    remember(p, raw);
    return raw.length;
  }
  function best(i: number) {
    const p = engravings[i];
    if (!p) return null;
    stored(p);
    attempt(p);
    return records.get(p)?.length ?? null;
  }
  function save() {
    const p = puzzle(), a = attempt(p);
    if (solved()) remember(p, a.path);
    // Retry the best proof independently of the current cursor. Reset and
    // branching after undo can otherwise erase the tab's sole copy of a win.
    const current = records.has(p) ? stored(p) : undefined;
    const shortest = records.get(p);
    let draft = a.at + '/' + a.path;
    if (shortest && shortest.length <= maxSaved) {
      const confirmed = current !== undefined && (current <= shortest.length ||
        write(storage, proofKey(p), shortest));
      if (!confirmed && shortest !== a.path) draft += '/' + shortest;
    }
    if (a.path.length <= maxSaved) write(tab, draftKey(p), draft);
    else notice = unavailable;
    return true;
  }
  function select(i: number) {
    if (!Number.isInteger(i) || !engravings[i]) return false;
    index = i;
    attempt(puzzle());
    write(tab, selection, puzzle().id);
    return true;
  }
  function play(move: Shift) {
    const p = puzzle(), letter = encode(p.size, move);
    if (!letter || solved()) return false;
    const a = attempt(p);
    a.path = a.path.slice(0, a.at) + letter;
    a.boards.length = a.at + 1;
    a.boards.push(slide(a.boards[a.at], p.size, letter));
    a.at++;
    return save();
  }
  function undo() {
    const a = attempt(puzzle());
    if (!a.at) return false;
    a.at--;
    return save();
  }
  function redo() {
    const a = attempt(puzzle());
    if (a.at === a.path.length) return false;
    a.at++;
    return save();
  }
  function reset() {
    const p = puzzle();
    if (!attempt(p).path) return false;
    attempts.set(p, fresh(p));
    return save();
  }
  return {
    select, play, undo, redo, reset, best,
    hint: () => suggest(puzzle(), attempt(puzzle())),
    count: () => engravings.filter((_, i) => best(i) !== null).length,
    started: (i: number) => !!engravings[i] && attempt(engravings[i]).at > 0,
    get puzzle() {return puzzle();},
    get index() {return index;},
    get board(): readonly number[] {
      const a = attempt(puzzle());
      return tiles(a.boards[a.at]);
    },
    get moves() {return attempt(puzzle()).at;},
    get solved() {return solved();},
    get last() {const a = attempt(puzzle()); return moveAt(a.path[a.at-1]);},
    get nextRedo() {const a = attempt(puzzle()); return moveAt(a.path[a.at]);},
    get canUndo() {return attempt(puzzle()).at > 0;},
    get canRedo() {const a = attempt(puzzle()); return a.at < a.path.length;},
    get notice() {return notice;},
  };
}
