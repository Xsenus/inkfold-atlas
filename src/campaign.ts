import type {Level} from './core.js';

export type Chapter={readonly id:string;readonly title:string;readonly first:number;readonly last:number};
export type Order={readonly level:Level;readonly index:number;readonly chapterIndex:number;readonly indexInChapter:number};
export type Campaign={
  readonly orders:readonly Order[];
  readonly chapters:readonly {readonly definition:Chapter;readonly orders:readonly Order[]}[];
  get(id:string):Order|undefined;
};

export function makeCampaign(definitions:readonly Chapter[],levels:readonly Level[]):Campaign{
  const ids=new Set<string>();
  let next=1;
  for(const d of definitions){
    if(!/^[a-z][a-z0-9-]*$/.test(d.id)||!d.title.trim()||ids.has(d.id))throw Error('Invalid or duplicate series identity: '+d.id);
    if(!Number.isInteger(d.first)||!Number.isInteger(d.last)||d.first!==next||d.last<d.first||d.last>9999)
      throw Error('Campaign series ranges must be contiguous and ordered: '+d.id);
    ids.add(d.id);next=d.last+1;
  }
  if(!levels.length||levels.length>=next)throw Error('Campaign IDs must be covered by declared series');
  const chapters:{definition:Chapter;orders:Order[]}[]=[], index=new Map<string,Order>(), orders:Order[]=[];
  let d=0;
  for(const [i,level] of levels.entries()){
    const ordinal=i+1, expected='IA-'+String(ordinal).padStart(4,'0');
    if(level.id!==expected)throw Error('Expected ordered campaign ID '+expected+', got '+level.id);
    if(ordinal>definitions[d].last)d++;
    const definition=definitions[d];
    const entry={level,index:i,chapterIndex:d,indexInChapter:ordinal-definition.first};
    (chapters[d]??={definition,orders:[]}).orders.push(entry);index.set(level.id,entry);orders.push(entry);
  }
  return {orders,chapters,get:id=>index.get(id)};
}
