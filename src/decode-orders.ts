import type {Ink,Level,ReplayMigration,Turn} from './core.js';

type PackedPlate = [id:string,title:string,ink:Ink,mask:number,turns:Turn[]];
type PackedOrder = [id:string,revision:number,title:string,brief:string,note:string,
  targetSize:number,flatTarget:string,plates:PackedPlate[],migrations?:ReplayMigration[]];

// Bundled content is generated from readable, validated authored orders at build time.
export function decodeOrders(payload:string):Level[]{
  const packed=JSON.parse(payload) as PackedOrder[];
  return packed.map(([id,revision,title,brief,note,n,flat,plates,migrations])=>{
    const target:string[]=[];
    for(let y=0;y<n;y++)target.push(flat.slice(y*n,(y+1)*n));
    const decoded:Level={id,revision,title,brief,note,target,plates:plates.map(([id,title,ink,bits,turns])=>{
      const mask:string[]=[];
      for(let y=0;y<n;y++){
        let row='';
        for(let x=0;x<n;x++)row+=(bits >>> (y*n+x))&1?'#':'.';
        mask.push(row);
      }
      return {id,title,ink,mask,turns};
    })};
    if(migrations!==undefined)decoded.replayMigrations=migrations;
    return decoded;
  });
}
