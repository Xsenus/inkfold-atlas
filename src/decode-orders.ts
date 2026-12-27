import {inflateSync} from 'fflate';
import type {Ink,Level,ReplayMigration,Turn} from './core.js';

type PackedPlate = [id:string,title:string,ink:Ink,mask:number,turns:Turn[]];
type PackedOrder = [id:string,revision:number,title:string,brief:string,note:string,
  targetSize:number,flatTarget:string,plates:PackedPlate[],migrations?:ReplayMigration[]];
type PlateShape = [id:string,ink:Ink,mask:number,turns:Turn[]];
type OrderShape = [id:string,revision:number,n:number,target:string,plates:PlateShape[],migrations?:ReplayMigration[]];

// The build plugin puts the text table into the same chunk as the order data.
// The opening series can be drawn without inflating any later series.
declare const __INKFOLD_TEXT__:{first:string[][];size:number;pages:string[]};
const decodedPages:string[][][]=[];
function readPage(encoded:string){
  const binary=atob(encoded),data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(inflateSync(data))) as string[][];
}
function orderText(index:number){
  const {first,size,pages}=__INKFOLD_TEXT__;
  if(index<first.length)return first[index];
  index-=first.length;
  const page=Math.floor(index/size);
  return (decodedPages[page]??=readPage(pages[page]))[index%size];
}

// One shared descriptor per field instead of a new closure for each plate.
// Each order has three strings and up to six plate names. The position lives
// outside the public Level object, so JSON, clones and saves get plain text.
const stride=9,positions=new WeakMap<object,number>();
function textField(name:string,offset:number):PropertyDescriptor{
  return {
    enumerable:true,configurable:true,
    get(this:object){
      const position=positions.get(this)!;
      return orderText(Math.floor(position/stride))[position%stride+offset];
    },
    set(this:object,value:string){
      Object.defineProperty(this,name,{value,writable:true,configurable:true,enumerable:true});
    }
  };
}
const fields={title:textField('title',0),brief:textField('brief',1),note:textField('note',2)};

// There are just 60 possible rows across the four legal mask sizes.
// Share immutable strings, keeping each mutable array local to its plate.
const rows=Array.from({length:6},(_,n)=>Array.from({length:1<<n},(_,bits)=>{
  let row='';
  for(let x=0;x<n;x++)row+=bits&(1<<x)?'#':'.';
  return row;
}));
function unpackMask(n:number,bits:number){
  const table=rows[n],mask=new Array<string>(n),limit=(1<<n)-1;
  for(let y=0;y<n;y++){mask[y]=table[bits&limit];bits>>>=n;}
  return mask;
}
function unpackTarget(n:number,flat:string){
  const target=new Array<string>(n);
  for(let y=0;y<n;y++)target[y]=flat.slice(y*n,(y+1)*n);
  return target;
}

function decodeShapes([id,revision,n,flat,plates,migrations]:OrderShape):Level{
  const position=(Number(id.slice(3))-1)*stride;
  const decoded={id,revision,target:unpackTarget(n,flat),plates:plates.map(([id,ink,bits,turns],i)=>{
    const plate={id,ink,mask:unpackMask(n,bits),turns};
    positions.set(plate,position+3+i);
    return Object.defineProperty(plate,'title',fields.title);
  })} as Level;
  positions.set(decoded,position);
  Object.defineProperties(decoded,fields);
  if(migrations!==undefined)decoded.replayMigrations=migrations;
  return decoded;
}

export function decodeOrders(payload:string):Level[]{
  const packed=JSON.parse(payload) as PackedOrder[]|{rows:OrderShape[]};
  if(!Array.isArray(packed))return packed.rows.map(decodeShapes);
  // Standalone packOrder/packOrderModule retain their self-contained format.
  return packed.map(([id,revision,title,brief,note,n,flat,plates,migrations])=>{
    const decoded:Level={id,revision,title,brief,note,target:unpackTarget(n,flat),
      plates:plates.map(([id,title,ink,bits,turns])=>({id,title,ink,mask:unpackMask(n,bits),turns}))};
    if(migrations!==undefined)decoded.replayMigrations=migrations;
    return decoded;
  });
}
