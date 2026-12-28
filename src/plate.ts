import {coverage, type Cell, type Plate, type Turn} from './core.js';

// The tray, the handle on the plate and the lifted die share a stencil.
// Never infer a rotation from the position of its button in the tray.
export function stencil(plate:Plate,angle:Turn):readonly Cell[]{
  if(!plate.turns.includes(angle))throw Error('Angle unavailable');
  const cells=Array<Cell>(plate.mask.length**2).fill('.');
  for(const i of coverage(plate.mask,angle))cells[i]=plate.ink;
  return cells;
}

export function rotationArc(before:Turn,after:Turn){
  const clockwise=(after-before+4)%4;
  return (clockwise===3?-1:clockwise)*90;
}

// Retain a normal click inside the initial dead zone. Choose the sheet by
// the release coordinate, never by the drawing, which can cover two sheets.
export function clearGrip(dx:number,dy:number){
  return dx*dx+dy*dy>=64;
}

export function onSheet(x:number,y:number,sheet:{left:number;top:number;right:number;bottom:number}){
  return x>=sheet.left&&x<sheet.right&&y>=sheet.top&&y<sheet.bottom;
}
