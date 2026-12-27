import {packedPlates} from './packed-plates.js';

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
  const packed=packedPlates(level),plates=packed??level.plates;
  if (!plates.length || plates.length > 6) fail('count');
  for (const p of plates) {
    if (!/^[a-z][a-z0-9-]*$/.test(p.id) || ids.has(p.id) || !['B','O','K'].includes(p.ink)) fail('plate');
    ids.add(p.id);
    // A packed mask is exactly n² bits in row order. At least one mark
    // must fit on the sheet. Public masks still require the actual strings.
    if (typeof p.mask==='number') {
      if (!packed || !Number.isSafeInteger(p.mask) || p.mask<=0 || p.mask>=(1<<(n*n))) fail('mask');
    } else if (packed || p.mask.length !== n || p.mask.some(s => s.length !== n || /[^.#]/.test(s)) || !p.mask.some(s => s.includes('#'))) fail('mask');
    if (!p.turns.length || p.turns.length>4) fail('turn');
    let turns=0;
    for (const turn of p.turns) {
      if ((turn!==0 && turn!==1 && turn!==2 && turn!==3) || (turns & (1<<turn))) fail('turn');
      turns|=1<<turn;
    }
  }
  if (level.replayMigrations==null) return;
  const from=new Set<number>();
  for (const m of level.replayMigrations) {
    if (!Number.isSafeInteger(m.fromRevision)||m.fromRevision<1||m.fromRevision>=level.revision||from.has(m.fromRevision)) fail('migration revision');
    from.add(m.fromRevision);
    const pairs=Object.entries(m.plateIds);
    if (!pairs.length||new Set(pairs.map(([,id])=>id)).size!==pairs.length||pairs.some(([old,id])=>!(/^[a-z][a-z0-9-]*$/).test(old)||!ids.has(id))) fail('migration plates');
  }
}

// Work in the original scan order, rotating inside the fixed square frame.
// A replay can stamp the cells directly instead of allocating one index list
// per layer. A preview still owns its returned list, including for empty masks.
function stamp(mask:readonly string[],turn:Turn,dx:number,dy:number,
    cells:(number|Cell)[], plate?:Plate){
  if (!Number.isInteger(dx) || !Number.isInteger(dy) || ![0,1,2,3].includes(turn)) throw new RangeError('invalid transform');
  const n=mask.length;
  for(let y=0;y<n;y++){
    const row=mask[y];
    for(let x=0;x<n;x++)if(row[x]==='#'){
      let a=x,b=y;
      if(turn===1){a=n-1-y;b=x;}
      else if(turn===2){a=n-1-x;b=n-1-y;}
      else if(turn===3){a=y;b=n-1-x;}
      a+=dx;b+=dy;
      if(a<0||a>=n||b<0||b>=n)throw new RangeError('plate outside sheet');
      const index=b*n+a;
      if(plate)cells[index]=plate.ink;
      else cells.push(index);
    }
  }
}

export function coverage(mask: readonly string[], turn: Turn, dx = 0, dy = 0): number[] {
  const indices:number[]=[];
  stamp(mask,turn,dx,dy,indices);
  return indices;
}

function paint(level: Level, moves: readonly Move[], stopOnWin: boolean): Cell[]|null {
  const result: Cell[] = Array(level.target.length ** 2).fill('.');
  // Six plates fit in one word. Keep the public replay function usable on
  // larger, unvalidated orders without aliasing plates 0 and 32.
  let used=0;
  let extra:Set<string>|undefined;
  for (const m of moves) {
    const plates=level.plates;
    let i=0;
    while(i<plates.length && plates[i].id!==m.id)i++;
    const p=plates[i],flag=1<<i;
    if (!p || (i<32?used&flag:extra?.has(p.id)) || !p.turns.includes(m.turn)) throw new Error('illegal move');
    if(i<32)used|=flag;
    else (extra??=new Set()).add(p.id);
    stamp(p.mask,m.turn,0,0,result,p);
    if(stopOnWin && matches(result,level.target))return null;
  }
  return result;
}

// A mismatch between two single characters cannot be repaired by later
// cells. Keep join semantics for non-string rows and unusual ink values.
function matches(cells: Cell[], target: string[]): boolean {
  let i=0;
  for (const row of target) {
    if (typeof row !== 'string') return cells.join('')===target.join('');
    for (let x=0;x<row.length;x++) {
      const cell=cells[i++];
      if(cell!==row[x]){
        if(typeof cell==='string' && cell.length===1)return false;
        return cells.join('')===target.join('');
      }
    }
  }
  return i===cells.length || cells.join('')===target.join('');
}
export function replay(level: Level, moves: readonly Move[]): Cell[] {
  return paint(level,moves,false)!;
}
export function won(level: Level, moves: readonly Move[]): boolean {
  return matches(replay(level,moves),level.target);
}
// The press stops at its first win. A later layer hiding that win cannot
// turn the transcript back into an unfinished sheet.
export function unfinished(level: Level, moves: readonly Move[]): boolean {
  return moves.length>0 && paint(level,moves,true)!==null;
}
export const inks: Record<Cell,{label:string; symbol:string; cls:string}> = {
  '.':{label:'бумага',symbol:'·',cls:'paper'}, B:{label:'синяя полоса',symbol:'≋',cls:'blue'},
  O:{label:'кирпичный круг',symbol:'●',cls:'orange'}, K:{label:'тёмный крест',symbol:'×',cls:'black'}
};
