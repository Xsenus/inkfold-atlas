import {miniature} from './print.js';
import type {Cell} from './core.js';
import type {Campaign,Order} from './campaign.js';

export const ALBUM_PAGE_SIZE=8;

function element<T extends keyof HTMLElementTagNameMap>(tag:T,text?:string){
  const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;
}
function button(id:string,text:string,click:()=>void){
  const b=element('button',text);b.id=id;b.type='button';b.addEventListener('click',click);return b;
}

export function mountAlbum(host:HTMLElement,catalog:Campaign,progress:readonly string[],active:Order,open:(entry:Order)=>void, onPage:()=>void,hasMedal:(order:Order)=>boolean=()=>false){
  const completed=new Set<string>(),tallies=Array<number>(catalog.chapters.length).fill(0);
  for(const id of progress){
    const order=catalog.get(id);
    if(order&&!completed.has(id)){completed.add(id);tallies[order.chapterIndex]++;}
  }
  let chapter=active.chapterIndex,page=Math.floor(active.indexInChapter/ALBUM_PAGE_SIZE),current=active;
  const items=element('section'), heading=element('h3');
  const navigation=element('div'), chapterControls=element('div'), pages=element('div'), announce=element('p','');
  const wall=jumpForm('series','Номер серии','Перейти',catalog.chapters.length,index=>{
    browse(index,0);
    heading.focus();
  });
  const jump=jumpForm('order','Номер заказа','Открыть',catalog.orders.length,index=>open(catalog.orders[index]));
  const back=button('album-prev-series','← Предыдущая серия',()=>browse(chapter-1,0));
  const forward=button('album-next-series','Следующая серия →',()=>browse(chapter+1,0));
  const prevPage=button('album-prev-page','← Предыдущие заказы',()=>browse(chapter,page-1));
  const nextPage=button('album-next-page','Следующие заказы →',()=>browse(chapter,page+1));
  const pageStatus=element('p');
  heading.id='album-series-title';heading.tabIndex=-1;items.setAttribute('aria-labelledby',heading.id);
  navigation.className='album-navigation';chapterControls.className='album-series-controls';
  pages.className='album-pages';items.className='chapter-orders';items.id='album-orders';
  announce.className='album-sr';announce.setAttribute('role','status');announce.setAttribute('aria-live','polite');
  for(const b of [back,forward,prevPage,nextPage])b.setAttribute('aria-controls',items.id);
  chapterControls.append(back,forward);
  let firstOpen=0;
  const unfinished=button('album-continue','К первому открытому заказу',()=>{
    const entry=catalog.orders[firstOpen];
    if(entry)open(entry);
  });
  function progressLabel(){
    const count=completed.size;
    const meter=document.getElementById('progress') as HTMLProgressElement;
    meter.max=catalog.orders.length;
    meter.value=count;
    document.getElementById('total')!.textContent='Принято '+count+' из '+catalog.orders.length;
    unfinished.hidden=count===catalog.orders.length;
    while(firstOpen<catalog.orders.length&&completed.has(catalog.orders[firstOpen].level.id))firstOpen++;
    const first=catalog.orders[firstOpen];
    if(first)unfinished.textContent='Продолжить с № '+(first.index+1)+' →';
  }
  navigation.append(chapterControls,wall.form,jump.form);
  document.querySelector('.album-head')!.append(unfinished);
  pages.append(prevPage,pageStatus,nextPage);
  host.replaceChildren(navigation,heading,items,pages,announce);

  function jumpForm(kind:'series'|'order',title:string,action:string,count:number,submitIndex:(index:number)=>void){
    const form=element('form'),label=element('label',title),input=element('input'),submit=element('button',action);
    form.className=kind==='series'?'album-jump':'order-jump';
    input.id='album-'+kind+'-number';
    label.htmlFor=input.id;
    input.type='number';
    input.inputMode='numeric';
    input.min='1';
    input.step='1';
    input.max=String(count);
    input.required=true;
    input.value=String((kind==='series'?chapter:current.index)+1);
    submit.type='submit';
    submit.setAttribute('aria-controls',kind==='series'?'album-orders':'workspace');
    form.append(label,input,submit);
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const index=input.valueAsNumber-1;
      if(Number.isInteger(index)&&index>=0&&index<count)submitIndex(index);
    });
    return {form,input};
  }
  const pageCount=()=>Math.ceil(catalog.chapters[chapter].orders.length/ALBUM_PAGE_SIZE);
  function updateHeading(){
    const item=catalog.chapters[chapter];
    const text=item.definition.title+' · '+tallies[chapter]+'/'+item.orders.length;
    if(heading.textContent!==text)heading.textContent=text;
  }
  const visible=new Map<string,HTMLButtonElement>();
  function mark(b:HTMLButtonElement,order:Order){
    const label=(completed.has(order.level.id)?'✓ ':'')+String(order.index+1).padStart(2,'0')+' · '+order.level.title;
    if(b.textContent!==label){
      const {target}=order.level;
      if(!b.firstChild)b.append(miniature(target.length,target.join('').split('') as Cell[]),label);
      else b.lastChild!.textContent=label;
      b.classList.toggle('finished',completed.has(order.level.id));
    }
    const gold=hasMedal(order);
    b.classList.toggle('mastered',gold);
    if(gold)b.setAttribute('aria-label',label+'. Знак мастера');
    else b.removeAttribute('aria-label');
    if(order===current){if(!b.hasAttribute('aria-current'))b.setAttribute('aria-current','page');}
    else if(b.hasAttribute('aria-current'))b.removeAttribute('aria-current');
  }
  function drawPage(){
    updateHeading();
    const first=page*ALBUM_PAGE_SIZE, group=catalog.chapters[chapter];
    const nodes=document.createDocumentFragment();
    visible.clear();
    for(const order of group.orders.slice(first,first+ALBUM_PAGE_SIZE)){
      const b=button('album-'+order.level.id,'',()=>open(order));
      visible.set(order.level.id,b);mark(b,order);nodes.appendChild(b);
    }
    // Rebuild only a bounded slice and only when moving between pages or series.
    items.replaceChildren(nodes);
    wall.input.value=String(chapter+1);
    back.disabled=chapter===0;forward.disabled=chapter===catalog.chapters.length-1;
    prevPage.disabled=page===0;nextPage.disabled=page===pageCount()-1;
    pages.hidden=pageCount()===1;
    pageStatus.textContent='Страница '+(page+1)+' из '+pageCount();
    navigation.hidden=catalog.chapters.length===1;
  }
  function browse(c:number,p:number){
    if(chapter===c&&page===p)return;
    const focused=document.activeElement;
    chapter=c;page=p;drawPage();onPage();
    announce.textContent=heading.textContent+'. '+pageStatus.textContent;
    if(focused instanceof HTMLButtonElement&&focused.disabled)heading.focus();
  }
  function select(order:Order){
    if(order===current)return;
    const previous=current;current=order;
    jump.input.value=String(order.index+1);
    const wanted=Math.floor(order.indexInChapter/ALBUM_PAGE_SIZE);
    if(chapter!==order.chapterIndex||page!==wanted){
      chapter=order.chapterIndex;page=wanted;drawPage();return;
    }
    for(const entry of [previous,order]){
      const b=visible.get(entry.level.id);if(b)mark(b,entry);
    }
  }
  function complete(order:Order){
    if(completed.has(order.level.id))return;
    completed.add(order.level.id);tallies[order.chapterIndex]++;progressLabel();
    if(order.chapterIndex===chapter){
      updateHeading();
      const b=visible.get(order.level.id);if(b)mark(b,order);
    }
  }
  progressLabel();drawPage();
  function awards(){
    for(const [id,b] of visible)mark(b,catalog.get(id)!);
  }
  return {select,complete,awards};
}
