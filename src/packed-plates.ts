import type {Level,Plate,Turn} from './core.js';

export type BitPlate=Readonly<Pick<Plate,'id'|'ink'>&{mask:number;turns:readonly Turn[]}>;
type Pending={
  n:number;
  plates:BitPlate[];
  expand:(level:Level,n:number,plates:BitPlate[])=>Plate[];
};
const pending=new WeakMap<Level,Pending|Plate[]>();

const deferred:PropertyDescriptor={
  enumerable:true,configurable:true,
  get(this:Level){
    const data=pending.get(this)!;
    if(Array.isArray(data))return data;
    const plates=data.expand(this,data.n,data.plates);
    // Restore a plain, writable property on the hot path. A level frozen
    // before first use still exposes a stable array through its accessor.
    if(Object.getOwnPropertyDescriptor(this,'plates')?.configurable)this.plates=plates;
    else pending.set(this,plates);
    return plates;
  },
  set(this:Level,value:Plate[]){
    Object.defineProperty(this,'plates',{value,writable:true,configurable:true,enumerable:true});
    pending.delete(this);
  }
};

export function deferPlates(level:Level,plates:BitPlate[],expand:Pending['expand']){
  pending.set(level,{n:level.target.length,plates,expand});
  Object.defineProperty(level,'plates',deferred);
}

// Validation must see the live arrays after any access or replacement,
// including direct property definitions and a changed sheet size.
export function packedPlates(level:Level):readonly BitPlate[]|undefined{
  const data=pending.get(level);
  if(data&&!Array.isArray(data)&&data.n===level.target.length&&
    Object.getOwnPropertyDescriptor(level,'plates')?.get===deferred.get)return data.plates;
}
