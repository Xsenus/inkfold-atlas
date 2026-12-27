import {readLessons} from './lessons.js';
import {miniature} from './print.js';
import type {Cell} from './core.js';
import type {Campaign,Order} from './campaign.js';

// A lesson is an ordinary album entry. Its record and first print are shared.
export function practiceDesk(catalog:Campaign,done:(entry:Order,star:boolean)=>boolean,
    visit:(entry:Order,enter:()=>void)=>void,turn:(card:HTMLElement)=>void){
  const el=(id:string)=>document.getElementById('practice-'+id)!;
  const book=document.getElementById('practice') as HTMLDetailsElement;
  const tabs=Array.from(el('tabs').children),list=el('list');
  const current=el('now'),next=el('next');
  let page=0,active=-1,index=-1;
  let bookData:ReturnType<typeof readLessons>|undefined;
  const topic=(i:number)=>(bookData??=readLessons())[i];
  const entry=(group:number,i:number)=>catalog.orders[topic(group).stops[i].order-1];
  const complete=(group:number,i:number)=>done(entry(group,i),topic(group).star);
  const cards:HTMLElement[]=[];
  function go(group:number,i:number){
    visit(entry(group,i),()=>{active=group;index=i});
  }
  function score(){
    if(!book.open)return;
    for(const [k,t] of tabs.entries()){
      const lesson=topic(k);
      const progress=lesson.stops.filter((_,i)=>complete(k,i)).length;
      t.querySelector('span')!.textContent=lesson.title+' · '+progress+'/'+lesson.stops.length;
    }
    cards.forEach((b,i)=>{
      const yes=complete(page,i);
      b.classList.toggle('passed',yes);
      b.querySelector('strong')!.textContent=(yes?'✓ ':'')+'№ '+(entry(page,i).index+1)+' · '+entry(page,i).level.title;
    });
  }
  function draw(k:number,animate:boolean){
    page=k;
    tabs.forEach((t,i)=>t.setAttribute('aria-pressed',String(i===k)));
    const lesson=topic(k);
    el('intro').textContent=lesson.intro;
    cards.length=0;
    for(const [i,stop] of lesson.stops.entries()){
      const {level}=entry(k,i);
      const b=document.createElement('button'),caption=document.createElement('span');
      b.id='lesson-'+stop.order;
      const tip=document.createElement('small');
      tip.textContent=stop.tip;
      caption.append(document.createElement('strong'),tip);
      b.append(miniature(level.target.length,level.target.join('').split('') as Cell[]),caption);
      b.onclick=()=>go(k,i);
      cards.push(b);
    }
    list.replaceChildren(...cards);
    score();
    if(animate)turn(tabs[k] as HTMLElement);
  }
  tabs.forEach((t,k)=>{(t as HTMLElement).onclick=()=>draw(k,true)});
  book.ontoggle=()=>{if(book.open)draw(page,true)};
  el('return').onclick=()=>{
    if(active<0)return;
    page=active;
    book.open=true;
    draw(page,false);
    // Focus a stable tab. The details toggle may refresh the list afterwards.
    (tabs[page] as HTMLElement).focus();
    book.scrollIntoView({block:'start',behavior:'instant'});
  };
  next.onclick=()=>{
    if(active>=0&&index+1<topic(active).stops.length&&complete(active,index))go(active,index+1);
  };
  function show(order:Order,studio:boolean,route:boolean){
    if(active>=0&&(entry(active,index)!==order||route))active=-1;
    current.hidden=studio||active<0;
    if(current.hidden)return;
    const lesson=topic(active);
    const passed=complete(active,index);
    const goal=lesson.star?(passed?'★ Знак получен. ':'★ Нужен минимум. '):'';
    const text=lesson.title+' · '+(index+1)+' из '+lesson.stops.length+'. '+goal+lesson.stops[index].tip;
    if(el('tip').textContent!==text)el('tip').textContent=text;
    next.hidden=index===lesson.stops.length-1||!passed;
  }
  return {show,score,passed:()=>active>=0&&complete(active,index)};
}
