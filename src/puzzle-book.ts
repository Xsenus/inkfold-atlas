export type Attempt = {path: string; at: number; boards: string[]};
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

// The workshops use separate keys and rules. All keep one move per
// character and validate every draft and record by replay before trusting it.
// Some pictures accept several different arrangements of their layers.
type Goal = string | ((board: string) => boolean);
const matches = (goal: Goal, board: string) => typeof goal === 'string' ? board === goal : goal(board);

type Rules<P,M> = {
  puzzles: readonly P[];
  key: string;
  boardKey: (p: P) => string;
  target: (p: P) => Goal;
  moveAt: (letter: string) => M | undefined;
  encode: (p: P, m: M) => string | undefined;
  apply: (p: P, board: string, letter: string) => string;
  suggest: (p: P, a: Attempt) => M | null;
  unavailable: string;
  damaged: string;
};
export const tiles = (key: string) => [...key].map(c => parseInt(c, 16));

export function createPuzzleBook<P extends {id:string},M>(storage: Store, tab: Store, rules: Rules<P,M>) {
  const {puzzles,key,boardKey,target,moveAt,encode,apply,suggest,unavailable,damaged}=rules;
  const selection = key + 'selection';
  const proofKey = (p: P) => key + p.id;
  const draftKey = (p: P) => proofKey(p) + '.draft';
  // Limit untrusted input and storage work, never a player's number of moves.
  const maxSaved = 16384;
  const fresh = (p: P): Attempt => ({path: '', at: 0, boards: [boardKey(p)]});

  function replay(p: P, path: string) {
    if (path.length > maxSaved) return;
    const boards = [boardKey(p)], goal = target(p);
    for (const c of path) {
      const board = boards[boards.length-1], move = moveAt(c);
      if (!move || !encode(p, move) || matches(goal, board)) return;
      boards.push(apply(p, board, c));
    }
    return boards;
  }
  function validProof(p: P, path: string) {
    const boards = replay(p, path);
    return boards && matches(target(p), boards[boards.length-1]);
  }

  function decode(p: P, raw: string) {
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

  let notice = '';
  const attempts = new Map<P, Attempt>();
  const records = new Map<P, string>();
  const checked = new Map<P, string>();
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
  let index = Math.max(0, puzzles.findIndex(p => p.id === selected));
  const puzzle = () => puzzles[index];

  function remember(p: P, path: string) {
    if ((records.get(p)?.length ?? Infinity) > path.length) records.set(p, path);
  }
  function attempt(p: P) {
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
    if (matches(target(p), a.boards[a.path.length])) remember(p, a.path);
    attempts.set(p, a);
    return a;
  }
  function solved() {
    const p = puzzle(), a = attempt(p);
    return matches(target(p), a.boards[a.at]);
  }
  // A later, slower win in another tab must not replace a better proof.
  // Recheck the actual record before every write. Never trust a stored score.
  function stored(p: P) {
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
    const p = puzzles[i];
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
    if (!Number.isInteger(i) || !puzzles[i]) return false;
    index = i;
    attempt(puzzle());
    write(tab, selection, puzzle().id);
    return true;
  }
  function play(move: M) {
    const p = puzzle(), letter = encode(p, move);
    if (!letter || solved()) return false;
    const a = attempt(p);
    a.path = a.path.slice(0, a.at) + letter;
    a.boards.length = a.at + 1;
    a.boards.push(apply(p, a.boards[a.at], letter));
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
    count: () => puzzles.filter((_, i) => best(i) !== null).length,
    started: (i: number) => !!puzzles[i] && attempt(puzzles[i]).at > 0,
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
