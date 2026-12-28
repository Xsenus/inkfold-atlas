import {inflateSync} from 'fflate';
import type {routes} from './routes.js';
import type {Ink,Level,Plate,ReplayMigration,Turn} from './core.js';
import {deferPlates,type BitPlate} from './packed-plates.js';

type PackedPlate = [id:string,title:string,ink:Ink,mask:number,turns:Turn[]];
type PackedOrder = [id:string,revision:number,title:string,brief:string,note:string,
  targetSize:number,flatTarget:string,plates:PackedPlate[],migrations?:ReplayMigration[]];
type Geometry={
  ids:string[];
  poses:Turn[][];
  history:Partial<Record<number,[revision:number,migrations?:ReplayMigration[]]>>;
  data:string;
};
type TextPage=[alphabet:string,encoded:string,radix?:85,size?:number,expanded?:number];

// The build plugin puts the text table into the same chunk as the order data.
// The opening series can be drawn without inflating any later series.
declare const __INKFOLD_TEXT__:{first:string[][];size:number;pages:TextPage[]};
const decodedPages:string[][][]=[];
function unbase64(encoded:string){
  const bytes=Uint8Array as typeof Uint8Array&{fromBase64?:(s:string)=>Uint8Array};
  if(bytes.fromBase64)return bytes.fromBase64(encoded);
  const binary=atob(encoded),data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  return data;
}

// Pad a partial group with the largest digit and keep just the high bytes.
// Invalid ASCII yields NaN and non-ASCII yields undefined, so either makes
// the whole word fail its range check without branching on each digit.
export function decode85(encoded:string){
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#%()*+,-.:;=?@[]^_{|}~';
  const digit=new Float32Array(128).fill(NaN);
  for(let i=0;i<alphabet.length;i++)digit[alphabet.charCodeAt(i)]=i;
  if(encoded.length%5===1)throw Error('Truncated base85 group');
  const padded=encoded.padEnd(Math.ceil(encoded.length/5)*5,'~');
  const bytes=new Uint8Array(padded.length/5*4);
  const view=new DataView(bytes.buffer);
  for(let i=0,j=0;i<padded.length;i+=5,j+=4){
    const word=(((digit[padded.charCodeAt(i)]*85+digit[padded.charCodeAt(i+1)])*85+
      digit[padded.charCodeAt(i+2)])*85+digit[padded.charCodeAt(i+3)])*85+digit[padded.charCodeAt(i+4)];
    if(!(word<=0xffffffff))throw Error('Invalid base85 word');
    view.setUint32(j,word);
  }
  return bytes.subarray(0,Math.floor(encoded.length*4/5));
}

export function decodePage([alphabet,encoded,radix,size,expanded]:TextPage):unknown{
  if(expanded!==undefined&&(!alphabet||alphabet.length>=256||size===undefined||
    !Number.isSafeInteger(expanded)||expanded<1))throw Error('Invalid word page');
  const bytes=radix===85?decode85(encoded):unbase64(encoded);
  // One extra byte detects undersized metadata even when inflateSync
  // truncates to the supplied buffer. Older pages have no size hint.
  const raw=size===undefined?inflateSync(bytes):inflateSync(bytes,{out:new Uint8Array(size+1)});
  if(size!==undefined&&raw.length!==size)throw Error('Incorrect text page size');
  if(!alphabet)return JSON.parse(new TextDecoder().decode(raw));

  // Keep UTF-16 code units (including surrogate pairs) in native byte order.
  const table=new Uint16Array(alphabet.length);
  for(let i=0;i<alphabet.length;i++)table[i]=alphabet.charCodeAt(i);
  let utf16:Uint16Array;
  if(expanded===undefined){
    utf16=new Uint16Array(raw.length);
    for(let i=0;i<raw.length;i++)utf16[i]=table[raw[i]];
  }else{
    // Each word starts with one byte giving its number of code units.
    const offsets=new Uint16Array(256);
    if(!raw[0]||raw[0]+table.length>256)throw Error('Invalid word count');
    let i=1,out=0,longest=1;
    for(let n=0;n<raw[0];n++){
      offsets[table.length+n]=i;
      const length=raw[i++];
      if(!(length>=2&&i+length<=raw.length))throw Error('Invalid word length');
      longest=Math.max(longest,length);
      for(let j=0;j<length;j++)if(raw[i++]>=table.length)throw Error('Invalid word letter');
    }
    const tokens=raw.length-i;
    if(expanded<tokens||expanded>tokens*longest)throw Error('Invalid word page size');
    utf16=new Uint16Array(expanded);
    while(i<raw.length){
      const code=raw[i++];
      if(code<table.length)utf16[out++]=table[code];
      else{
        const start=offsets[code];
        if(!start)throw Error('Invalid word reference');
        const end=start+raw[start];
        for(let j=start+1;j<=end;j++)utf16[out++]=table[raw[j]];
      }
    }
    if(out!==expanded)throw Error('Incorrect expanded page size');
  }
  const little=new Uint8Array(Uint16Array.of(1).buffer)[0];
  return JSON.parse(new TextDecoder(little?'utf-16le':'utf-16be').decode(utf16));
}

// Only workshopBrief reads this private index, by campaign ID. Orders
// without a custom prompt simply fall through to their catalog brief.
export function readBriefs(first:Record<string,string>,rest:TextPage){
  let later:Record<string,string>|undefined;
  return new Proxy(first,{
    get(table,key){
      if(typeof key!=='string'||!key.startsWith('IA-')||key<='IA-0008')return Reflect.get(table,key);
      return (later??=decodePage(rest) as Record<string,string>)[key];
    }
  });
}

// Reading a route title during map setup must not inflate a single tip.
export function decodeRoutes(titles:string[],page:TextPage){
  type Stops=(typeof routes)[number]['stops'];
  type Row=[string,Stops];
  let data:Row[]|undefined;
  const row=(i:number)=>(data??=decodePage(page) as Row[])[i];
  return titles.map((title,i)=>({
    title,
    get intro(){return row(i)[0]},
    set intro(value:string){row(i)[0]=value},
    get stops(){return row(i)[1]},
    set stops(value:Stops){row(i)[1]=value}
  }));
}

function orderText(index:number){
  const {first,size,pages}=__INKFOLD_TEXT__;
  if(index<first.length)return first[index];
  index-=first.length;
  const page=Math.floor(index/size);
  return (decodedPages[page]??=decodePage(pages[page]) as string[][])[index%size];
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

// Cache only rows actually used. A target row fits in at most ten bits.
const targetRows=Array.from({length:6},(_,n)=>new Array<string>(1<<(n*2)));
function targetRow(n:number,bits:number){
  let row=targetRows[n][bits];
  if(row===undefined){
    row='';
    for(let i=0;i<n;i++)row+='.BOK'[(bits>>>(2*i))&3];
    targetRows[n][bits]=row;
  }
  return row;
}

function expand(level:Level,n:number,plates:BitPlate[]):Plate[]{
  const start=positions.get(level)!;
  return plates.map(({id,ink,mask,turns},i)=>{
    const p={id,ink,mask:unpackMask(n,mask),turns:turns.slice()} as Plate;
    positions.set(p,start+3+i);
    return Object.defineProperty(p,'title',fields.title);
  });
}

function buildOrder(ordinal:number,target:string[],plates:BitPlate[],history:Geometry['history']){
  const id='IA-'+String(ordinal).padStart(4,'0');
  const position=(ordinal-1)*stride;
  const record=history[ordinal],revision=record?.[0]??1;
  const decoded={id,revision,target} as Level;
  deferPlates(decoded,plates,expand);
  positions.set(decoded,position);
  Object.defineProperty(decoded,'title',fields.title);
  Object.defineProperty(decoded,'brief',fields.brief);
  Object.defineProperty(decoded,'note',fields.note);
  if(record?.[1]!==undefined)decoded.replayMigrations=record[1];
  return decoded;
}

declare const __INKFOLD_GEOMETRY__:{
  ids:string;idBits:number;poses:Turn[][];poseBits:number;history:Geometry['history'];
  offsets:Record<number,number>;data:string;
};
function openBlocks(){
  const {data,ids,offsets}=__INKFOLD_GEOMETRY__;
  const raw=unbase64(data);
  return {view:new DataView(raw.buffer,raw.byteOffset,raw.byteLength),names:ids.split(' '),
    remaining:Object.keys(offsets).length};
}
let blocks:ReturnType<typeof openBlocks>|undefined;

// Each generated module calls once per contiguous block. A 25-bit mask
// plus at most 7 leading bits fits in a single unaligned little-endian word.
export function decodeBlock(first:number,count:number):Level[]{
  const table=blocks??=openBlocks();
  const {view,names}=table;
  const {idBits,poses,poseBits,history,offsets}=__INKFOLD_GEOMETRY__;
  const cells=new Uint32Array(25);
  let cursor=offsets[first];
  function take(width:number){
    const start=cursor;
    cursor+=width;
    return (view.getUint32(start>>>3,true)>>>(start&7))&((1<<width)-1);
  }
  const orders:Level[]=[];
  for(let index=first;index<first+count;index++){
    const n=2+take(2),length=take(3);
    const target=new Array<string>(n),plates=new Array<BitPlate>(length);
    // Reuse one table per block, mapping compact bits to target cells.
    let used=0;
    for(let y=0;y<n;y++){
      const row=target[y]=targetRow(n,take(2*n));
      for(let x=0;x<n;x++)if(row[x]!=='.')cells[used++]=1<<(y*n+x);
    }
    const mixed=take(1);
    for(let i=0;i<length;i++){
      const key=take(take(1)?idBits:4),ink='BOK'[take(2)] as Ink;
      const turns=poses[take(1)?(take(1)?take(poseBits):1):0];
      let mask=0;
      if(mixed&&take(1))mask=take(n*n);
      else if(used){
        let bits=take(used);
        while(bits){
          const low=bits&-bits;
          mask|=cells[31-Math.clz32(low)];
          bits^=low;
        }
      }
      plates[i]={id:names[key],ink,mask,turns};
    }
    orders.push(buildOrder(index,target,plates,history));
  }
  if(!--table.remaining)blocks=undefined;
  return orders;
}

// Legacy byte-aligned blocks are independent of the production dictionary.
function decodeShapes({ids,poses,data,history}:Geometry):Level[]{
  const bytes=atob(data),orders:Level[]=[];
  let offset=0;
  while(offset<bytes.length){
    const ordinal=bytes.charCodeAt(offset++)|bytes.charCodeAt(offset++)<<8;
    const info=bytes.charCodeAt(offset++),n=info>>>4;
    const target=new Array<string>(n);
    for(let y=0;y<n;y++){
      let bits=bytes.charCodeAt(offset++);
      if(n===5)bits|=bytes.charCodeAt(offset++)<<8;
      target[y]=targetRow(n,bits);
    }
    const count=info&15,plates=new Array<BitPlate>(count);
    for(let i=0;i<count;i++){
      let key=bytes.charCodeAt(offset++);
      if(ids.length>256)key|=bytes.charCodeAt(offset++)<<8;
      const tag=bytes.charCodeAt(offset++);
      const bits=bytes.charCodeAt(offset++)|bytes.charCodeAt(offset++)<<8|
        bytes.charCodeAt(offset++)<<16|bytes.charCodeAt(offset++)<<24;
      plates[i]={id:ids[key],ink:'BOK'[tag&3] as Ink,mask:bits,turns:poses[tag>>>2]};
    }
    orders.push(buildOrder(ordinal,target,plates,history));
  }
  return orders;
}

export function decodeOrders(payload:string):Level[]{
  const packed=JSON.parse(payload) as PackedOrder[]|Geometry;
  if(!Array.isArray(packed))return decodeShapes(packed);
  // Standalone packOrder/packOrderModule retain their self-contained format.
  return packed.map(([id,revision,title,brief,note,n,flat,plates,migrations])=>{
    const decoded:Level={id,revision,title,brief,note,target:unpackTarget(n,flat),
      plates:plates.map(([id,title,ink,bits,turns])=>({id,title,ink,mask:unpackMask(n,bits),turns}))};
    if(migrations!==undefined)decoded.replayMigrations=migrations;
    return decoded;
  });
}
