import {createPuzzleBook,tiles,type Store} from './puzzle-book.js';
import {rosettes,spin,solveGlass,type Spin,type Rosette} from './rosettes.js';
import {SLOTS} from './save.js';

export const GLASS_KEY=SLOTS[0]+'.glass.v1.';
const moves='AaBbCcDd';
const pack=(values:readonly number[])=>values.map(n=>n.toString(16)).join('');
function moveAt(letter:string):Spin|undefined {
  if(!letter)return;
  const i=moves.indexOf(letter);
  if(i>=0)return {ring:i>>1,dir:i%2?-1:1};
}
export function createGlassBook(storage:Store,tab:Store){
  const puzzles=rosettes.map((p,i)=>({...p,id:'rose-'+(i+1)}));
  return createPuzzleBook<Rosette & {id:string},Spin>(storage,tab,{
    puzzles,key:GLASS_KEY,moveAt,
    boardKey:p=>pack(p.start),target:p=>'0'.repeat(p.start.length),
    encode:(p,m)=>{
      if(!m||!Number.isInteger(m.ring)||m.ring<0||m.ring>=p.start.length||(m.dir!==1&&m.dir!==-1))return;
      return moves[m.ring*2+Number(m.dir<0)];
    },
    apply:(p,board,c)=>pack(spin(p,tiles(board),moveAt(c)!)),
    suggest:(p,a)=>solveGlass(p,tiles(a.boards[a.at]))?.[0]??null,
    unavailable:'Не удалось подтвердить сохранение витража. После перезагрузки изменения могут исчезнуть.',
    damaged:'Некоторые записи витражей не распознаны и оставлены без изменений.'
  });
}
