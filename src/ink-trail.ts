import {coverage, replay, type Level, type Move} from './core.js';

// A pass of the same colour is invisible in a frame-to-frame diff. Record
// actual contact with the plate, including marks hidden by later ink.
export function inkTrail(level:Level,moves:readonly Move[],fixed:number){
  if(!Number.isInteger(fixed)||fixed<0||fixed>moves.length)throw Error('Invalid base');
  const sheet=replay(level,moves);
  const hits=sheet.map(()=>new Array<number>());
  const layers=moves.map((move,index)=>{
    const plate=level.plates.find(p=>p.id===move.id)!;
    const marks=coverage(plate.mask,move.turn);
    const ink=plate.ink;
    for(const cell of marks)hits[cell].push(index);
    return {plate,marks,ink,turn:move.turn,locked:index<fixed};
  });
  // Start at a visible error if possible, then the deepest overlap.
  const target=level.target.join('');
  let focus=0,score=-1;
  hits.forEach((path,i)=>{
    const weight=path.length+(path.length&&sheet[i]!==target[i]?moves.length+1:0);
    if(weight>score){score=weight;focus=i}
  });
  return {hits,layers,sheet,focus};
}

// Redo pops the next move from the end. Pushing this reversed tail also
// preserves any previously undone layers underneath it.
export function liftLayers(moves:readonly Move[],fixed:number,from:number){
  if(!Number.isInteger(from)||!Number.isInteger(fixed)||fixed<0||from<fixed||from>=moves.length)return;
  return {keep:moves.slice(0,from),redo:moves.slice(from).reverse()};
}
