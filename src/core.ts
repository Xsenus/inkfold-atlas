export type Ink = 'B' | 'O' | 'K';
export type Cell = Ink | '.';
export type Turn = 0 | 1 | 2 | 3;
export type Plate = { id: string; title: string; ink: Ink; mask: string[]; turns: Turn[] };
export type ReplayMigration = { fromRevision: number; plateIds: Readonly<Record<string,string>> };
export type Level = { replayMigrations?: readonly ReplayMigration[]; id: string; revision: number; title: string; brief: string; note: string; target: string[]; plates: Plate[] };
export type Move = { id: string; turn: Turn };

export function validate(level: Level): void {
  const n = level.target.length;
  const fail = (message: string): never => { throw new Error(level.id + ': ' + message); };
  if (!/^IA-\d{4}$/.test(level.id) || !Number.isSafeInteger(level.revision) || level.revision < 1) fail('identity');
  if (n < 2 || n > 5 || !level.target.some(s => /[BOK]/.test(s)) || level.target.some(s => s.length !== n || /[^.BOK]/.test(s))) fail('target');
  const ids = new Set<string>();
  if (!level.plates.length || level.plates.length > 6) fail('count');
  for (const p of level.plates) {
    if (!/^[a-z][a-z0-9-]*$/.test(p.id) || ids.has(p.id) || !['B','O','K'].includes(p.ink)) fail('plate');
    ids.add(p.id);
    if (p.mask.length !== n || p.mask.some(s => s.length !== n || /[^.#]/.test(s)) || !p.mask.some(s => s.includes('#'))) fail('mask');
    if (!p.turns.length || new Set(p.turns).size !== p.turns.length || p.turns.some(v => ![0,1,2,3].includes(v))) fail('turn');
  }
  const from=new Set<number>();
  for (const m of level.replayMigrations??[]) {
    if (!Number.isSafeInteger(m.fromRevision)||m.fromRevision<1||m.fromRevision>=level.revision||from.has(m.fromRevision)) fail('migration revision');
    from.add(m.fromRevision);
    const pairs=Object.entries(m.plateIds);
    if (!pairs.length||new Set(pairs.map(([,id])=>id)).size!==pairs.length||pairs.some(([old,id])=>!(/^[a-z][a-z0-9-]*$/).test(old)||!ids.has(id))) fail('migration plates');
  }
}

// Rotation takes place inside the plate's fixed square frame, not its cropped artwork.
export function coverage(mask: readonly string[], turn: Turn, dx = 0, dy = 0): number[] {
  if (!Number.isInteger(dx) || !Number.isInteger(dy) || ![0,1,2,3].includes(turn)) throw new RangeError('invalid transform');
  const n = mask.length, cells: number[] = [];
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) if (mask[y][x] === '#') {
    let a=x, b=y;
    for (let i=0;i<turn;i++) [a,b]=[n-1-b,a];
    a+=dx; b+=dy;
    if (a<0 || a>=n || b<0 || b>=n) throw new RangeError('plate outside sheet');
    cells.push(b*n+a);
  }
  return cells;
}

export function replay(level: Level, moves: readonly Move[]): Cell[] {
  const result: Cell[] = Array(level.target.length ** 2).fill('.');
  const seen = new Set<string>();
  for (const m of moves) {
    const p = level.plates.find(p => p.id === m.id);
    if (!p || seen.has(p.id) || !p.turns.includes(m.turn)) throw new Error('illegal move');
    seen.add(p.id);
    for (const idx of coverage(p.mask,m.turn)) result[idx]=p.ink;
  }
  return result;
}
export function won(level: Level, moves: readonly Move[]): boolean {
  return replay(level,moves).join('') === level.target.join('');
}
export const inks: Record<Cell,{label:string; symbol:string; cls:string}> = {
  '.':{label:'бумага',symbol:'·',cls:'paper'}, B:{label:'синяя полоса',symbol:'≋',cls:'blue'},
  O:{label:'кирпичный круг',symbol:'●',cls:'orange'}, K:{label:'тёмный крест',symbol:'×',cls:'black'}
};
