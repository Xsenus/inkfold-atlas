import type {Campaign} from './campaign.js';
import {replay,type Level,type Cell} from './core.js';
import {createPuzzleBook,tiles,type Store} from './puzzle-book.js';
import {SLOTS} from './save.js';

export const CLOCK_KEY=SLOTS[0]+'.clock.v1.';
export const sections=['От ступени до грозы','Вращение листа','Сцепление колёс'];
// Bottom to top. Each digit is an index in a plate's legal stops, not an
// angle. From section two the first digit belongs to the turntable itself.
// Section three also backs up the next wheel by one stop on every click.
type Setup=[order:number,stack:string,start:string,minimum:number];
const chapters:Setup[][]=[
  [
    [3,'step','2',1],
    [9,'frame corners','01',2],
    [17,'water pier boat','000',3],
    [14,'left-corner right-corner cap','00',2],
    [842,'b d c a','0',2],
    [756,'c a b f d','00',2],
    [728,'a b c d e f','00',2],
    [720,'a d f e b c','000',3]
  ],
  [
    [143,'a cap z','21',2],
    [155,'rail road mark gate','21',2],
    [315,'b a','30',2],
    [767,'a c e d','21',2],
    [169,'pivot stop plain','11',3],
    [75,'nap edge dot','10',4],
    [81,'brace latch serial','10',4],
    [99,'hook pin note','10',4],
    [105,'mark north stem south','10',4],
    [339,'tail tip','10',4],
    [331,'wide lit a','11',4]
  ],
  [
    [267,'lamp-a lamp-b','100',1],
    [170,'b a cover top','31',2],
    [182,'regulator body refine','31',2],
    [248,'whole','10',2],
    [782,'a b c e d','31',2],
    [788,'a c d e f','31',2],
    [116,'pair serial','11',2],
    [173,'a b','201',2],
    [206,'orange blue','101',2],
    [286,'b blue a','101',2],
    [149,'tag small','100',2],
    [897,'b a c','2000',2],
    [730,'c b d e a','20',3],
    [964,'a b e','20',3],
    [752,'d e b f c','11',3],
    [110,'pivot-a pivot-b tag guide screw','301',3],
    [154,'we ea down upper','211',3],
    [164,'base frame hook cap','200',3],
    [204,'a b dot','110',3],
    [230,'b a tile index','201',3],
    [708,'a b c e d','11',4],
    [738,'a c b d f','11',4],
    [750,'a c d b e','11',4],
    [972,'a d e','11',4],
    [6,'arch-pillars bridge-lamps','13',4],
    [82,'serial arm-b arm-a bar','201',4],
    [141,'b-b b-a gate floor','101',4],
    [199,'cap divider a b edge','211',4],
    [700,'e d a b c','101',4],
    [772,'a e b c d','101',4],
    [784,'b a f d c e','211',4],
    [996,'d a c b','110',4],
    [50,'steps edge mark','110',4],
    [764,'a c b f d','112',4],
    [768,'b e a f c d','110',4],
    [776,'a b e d f c','221',4],
    [792,'b a d e f c','110',4],
    [53,'guide rail notch point','1112',4],
    [276,'red blue','12',5],
    [354,'mark line','12',5],
    [33,'left right split','110',5],
    [108,'pin-a pin-b letter','110',5],
    [186,'a b meta edge','110',5],
    [255,'dark blue line id','110',5],
    [100,'top marker cap wood base','210',5],
    [109,'label cut ring latch accent','211',5],
    [712,'f a b e d','101',5],
    [736,'a b c e d f','101',5],
    [748,'e d a b c f','101',5],
    [760,'a b d c e f','102',5],
    [7,'rails stop','221',5],
    [18,'wall cone lamp','100',6],
    [189,'b a pin','110',6],
    [744,'b f e a d c','111',6],
    [780,'b a c e d','120',6],
    [25,'mist pier buoy','101',6],
    [49,'slots stripe arrow','101',6],
    [704,'a c b e d','131',6],
    [112,'base stop-one stop-two tag-b tag-a stop-three','1201',6],
    [20,'curtain light rail','3010',6],
    [84,'arc lock hinge tip','3221',6],
    [12,'wire sprout pin','103',7],
    [120,'shape mark rim shade onetip band','1101',7],
    [22,'header ledger ties ribbon','2121',7],
    [70,'note sleeve stem clasp-a clasp-b','110',8],
    [87,'path name pawl wheel pin','1021',8],
    [62,'rim-a rim-c number rim-b tick','3311',8]
  ]
];

export type Clock={
  id:string;order:number;section:number;level:Level;start:string;minimum:number;
  layers:string[];sizes:number[];
};

export function makeClocks(catalog:Campaign){
  return chapters.flatMap((rows,section)=>rows.map(([order,stack,start,minimum])=>{
    const level=catalog.orders[order-1].level;
    const layers=stack.split(' ');
    // Read the masks only on demand. Loading the gallery must not unpack
    // every order in a series or generate every possible print.
    let stops:number[]|undefined;
    return {id:level.id+'-'+level.revision,order,level,section,layers,start,minimum,
      get sizes(){
        return stops??=[...(section?[4]:[]),...layers.map(id=>level.plates.find(p=>p.id===id)!.turns.length).filter(n=>n>1)];
      }};
  }));
}

export function wheels(p:Clock){
  const plates=p.layers.map(id=>p.level.plates.find(plate=>plate.id===id)!).filter(plate=>plate.turns.length>1);
  return p.section?[null,...plates]:plates;
}

export function impression(p:Clock,board:readonly number[]){
  let wheel=p.section?1:0;
  const moves=p.layers.map(id=>{
    const plate=p.level.plates.find(q=>q.id===id)!;
    return {id,turn:plate.turns[plate.turns.length===1?0:board[wheel++]]};
  });
  let cells=replay(p.level,moves);
  const n=p.level.target.length;
  for(let j=0;p.section&&j<board[0];j++){
    const old:Cell[]=cells;
    cells=old.map((_,i)=>old[(n-1-i%n)*n+Math.floor(i/n)]);
  }
  return cells;
}

export function stepClock(p:Clock,board:string,at:number,by=1){
  return p.sizes.map((size,i)=>{
    const delta=i===at?by:p.section===2&&i===at+1?-by:0;
    return (Number(board[i])+delta+size)%size;
  }).join('');
}

const plans=new WeakMap<Clock,Map<string,number>>();
export function distances(p:Clock){
  const found=plans.get(p);
  if(found)return found;
  let states=[''];
  for(const n of p.sizes)states=states.flatMap(s=>Array.from({length:n},(_,i)=>s+i));
  const target=p.level.target.join('');
  const queue=states.filter(s=>impression(p,tiles(s)).join('')===target);
  const cost=new Map<string,number>();
  for(const s of queue)cost.set(s,0);
  // All winning orientations are sources. Traverse inverse clicks, including
  // the linked pawl, so distances are exact even on a three-stop plate.
  for(const s of queue){
    for(let i=0;i<p.sizes.length;i++){
      const previous=stepClock(p,s,i,-1);
      if(cost.has(previous))continue;
      cost.set(previous,cost.get(s)!+1);
      queue.push(previous);
    }
  }
  plans.set(p,cost);
  return cost;
}

export function clockHint(p:Clock,s:string){
  const cost=distances(p),left=cost.get(s);
  if(!left)return null;
  for(let at=0;at<p.sizes.length;at++){
    if(cost.get(stepClock(p,s,at))===left-1)return {at};
  }
  return null;
}

export function createClockBook(catalog:Campaign,store:Store,tab:Store){
  const puzzles=makeClocks(catalog);
  const letters='abcd';
  const book=createPuzzleBook<Clock,{at:number}>(store,tab,{
    puzzles,key:CLOCK_KEY,boardKey:p=>p.start,
    // Blank drafts are never winners. Looking up scores must not solve unused puzzles.
    target:p=>s=>s!==p.start&&distances(p).get(s)===0,
    moveAt:c=>c&&letters.includes(c)?{at:letters.indexOf(c)}:undefined,
    encode:(p,m)=>m&&Number.isInteger(m.at)&&m.at>=0&&m.at<p.sizes.length?letters[m.at]:undefined,
    apply:(p,s,c)=>stepClock(p,s,letters.indexOf(c)),
    suggest:(p,a)=>clockHint(p,a.boards[a.at]),
    unavailable:'Запись не подтверждена. После перезагрузки ходы могут исчезнуть.',
    damaged:'Нечитаемая запись часовой мастерской оставлена без изменений.'
  });
  return Object.assign(book,{puzzles});
}
