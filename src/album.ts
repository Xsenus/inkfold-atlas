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

// Number and series lookups never build the title index. A cancelled
// word search keeps the titles it has already read for the next query.
function makeSearch(catalog:Campaign,show:(rows:readonly Order[]|undefined,busy:boolean)=>void){
  const fold=(s:string)=>s.toLowerCase().normalize().replace(/ё/g,'е');
  const titles:string[]=[];
  const orders=catalog.orders;
  let timer:number|undefined;
  function index(count:number){
    const end=Math.min(orders.length,titles.length+count);
    while(titles.length<end){
      const o=orders[titles.length];
      titles.push(fold(o.level.title+' '+catalog.chapters[o.chapterIndex].definition.title));
    }
  }
  function search(raw:string,now=false){
    clearTimeout(timer);
    const q=fold(raw.trim());
    if(!q)return show(undefined,false);
    const order=/^(?:ia\s*[-‐‑–—]?|(?:заказ\s*)?[№#]?)\s*(\d+)$/.exec(q);
    if(order){
      const hit=orders[Number(order[1])-1];
      return show(hit?[hit]:[],false);
    }
    const series=/^серия\s*[№#]?\s*(\d+)$/.exec(q);
    if(series)return show(catalog.chapters[Number(series[1])-1]?.orders??[],false);
    const prefix=/^серия(?:\s|$)/;
    const words=q.replace(prefix,'').match(/[а-яa-z0-9]+/g);
    if(!words||/^ia\s*[-‐‑–—]?$/.test(q))return show([],false);
    const match=(s:string)=>words.every(w=>s.includes(w));
    if(prefix.test(q)){
      return show(catalog.chapters.flatMap(c=>match(fold(c.definition.title))?c.orders:[]),false);
    }
    function scan(){
      index(now?orders.length:128);
      if(titles.length<orders.length)timer=window.setTimeout(scan,0);
      else show(orders.filter(o=>match(titles[o.index])),false);
    }
    if(now||titles.length===orders.length)scan();
    else{
      show([],true);
      timer=window.setTimeout(scan,90);
    }
  }
  return search;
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
  let results:readonly Order[]|undefined,resultPage=0,busy=false;
  const atPage=()=>results?resultPage:page;
  const prevPage=button('album-prev-page','← Предыдущие заказы',()=>browse(chapter,atPage()-1));
  const nextPage=button('album-next-page','Следующие заказы →',()=>browse(chapter,atPage()+1));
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

  // The normal album and the search share the same eight card slots and
  // open callback. Leave the campaign draft and confirmation to startGame.
  const form=element('form'),label=element('label','Найти заказ'),field=element('input');
  const clear=button('album-search-clear','Сбросить',reset);
  const help=element('span','Введите название, номер заказа или серию. Стрелка вниз переводит к результатам. Enter открывает единственное совпадение. Esc сбрасывает поиск.');
  form.id='album-filter';
  form.setAttribute('role','search');
  form.setAttribute('aria-label','Поиск по альбому');
  help.id='album-search-help';help.className='album-sr';
  field.type='search';field.id='album-search';field.maxLength=100;
  field.autocomplete='off';field.spellcheck=false;field.enterKeyHint='search';
  field.placeholder='Башня, № 42, IA-0042, серия 7';
  field.setAttribute('aria-describedby',help.id);
  field.setAttribute('aria-controls',items.id);
  label.htmlFor=field.id;
  clear.hidden=true;
  form.append(label,field,clear,help);
  host.before(form);

  const search=makeSearch(catalog,(rows,loading)=>{
    results=rows;resultPage=0;busy=loading;
    clear.hidden=field.value.length===0;
    items.setAttribute('aria-busy',String(busy));
    drawPage();
    announce.textContent=busy?'':heading.textContent;
  });
  function reset(){
    field.value='';
    search('');
    field.focus();
  }
  function enter(submit:boolean){
    // Complete a pending query synchronously only on explicit intent. No
    // delayed focus or order opening after tabbing away or pausing the game.
    if(busy)search(field.value,true);
    if(!results?.length)return;
    if(submit&&results.length===1)open(results[0]);
    else items.querySelector('button')?.focus();
  }
  field.addEventListener('input',()=>search(field.value));
  form.onsubmit=e=>{e.preventDefault();enter(true)};
  function keys(e:KeyboardEvent){
    if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return;
    if(e.key==='Escape'&&field.value){e.preventDefault();reset();return}
    if(!results)return;
    if(e.target===field){
      if(e.key==='Enter'){e.preventDefault();if(!e.repeat)enter(true)}
      if(e.key==='ArrowDown'){e.preventDefault();enter(false)}
      return;
    }
    if(!(e.target instanceof HTMLButtonElement)||e.target.parentElement!==items)return;
    const delta=e.key==='ArrowDown'||e.key==='ArrowRight'?1:e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:0;
    if(!delta)return;
    e.preventDefault();
    const index=resultPage*ALBUM_PAGE_SIZE+Array.from(items.children).indexOf(e.target)+delta;
    if(index<0){field.focus();return}
    const next=results[index];
    if(!next)return;
    const p=Math.floor(index/ALBUM_PAGE_SIZE);
    if(p!==resultPage)browse(chapter,p,false);
    visible.get(next.level.id)?.focus();
  }
  form.addEventListener('keydown',keys);
  host.addEventListener('keydown',keys);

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
  const entries=()=>results??catalog.chapters[chapter].orders;
  const pageCount=()=>Math.ceil(entries().length/ALBUM_PAGE_SIZE);
  function updateHeading(){
    if(results){
      heading.textContent=busy?'Ищем заказы…':results.length?'Найдено заказов · '+results.length:
        'Ничего не найдено. Попробуйте другое слово или номер.';
      return;
    }
    const item=catalog.chapters[chapter];
    const text=item.definition.title+' · '+tallies[chapter]+'/'+item.orders.length;
    if(heading.textContent!==text)heading.textContent=text;
  }
  const visible=new Map<string,HTMLButtonElement>();
  function mark(b:HTMLButtonElement,order:Order){
    const title=(completed.has(order.level.id)?'✓ ':'')+String(order.index+1).padStart(2,'0')+' · '+order.level.title;
    const context=results?' Серия '+(order.chapterIndex+1)+' · '+catalog.chapters[order.chapterIndex].definition.title:'';
    const label=title+context;
    if(b.textContent!==label){
      const {target}=order.level;
      if(!b.firstChild)b.append(miniature(target.length,target.join('').split('') as Cell[]),title);
      else if(!context)b.lastChild!.textContent=title;
      if(context){
        const caption=element('span',title);
        caption.append(element('small',context));
        b.lastChild!.replaceWith(caption);
      }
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
    const at=atPage(),first=at*ALBUM_PAGE_SIZE;
    const nodes=document.createDocumentFragment();
    visible.clear();
    for(const order of entries().slice(first,first+ALBUM_PAGE_SIZE)){
      const b=button('album-'+order.level.id,'',()=>open(order));
      visible.set(order.level.id,b);mark(b,order);nodes.appendChild(b);
    }
    // Rebuild only the visible slice on page change or search.
    items.replaceChildren(nodes);
    wall.input.value=String(chapter+1);
    back.disabled=chapter===0;forward.disabled=chapter===catalog.chapters.length-1;
    prevPage.disabled=at===0;nextPage.disabled=at>=pageCount()-1;
    pages.hidden=pageCount()<=1;
    pageStatus.textContent=pages.hidden?'':'Страница '+(at+1)+' из '+pageCount();
    navigation.hidden=!!results||catalog.chapters.length===1;
  }
  function browse(c:number,p:number,focus=true){
    const focused=document.activeElement;
    if(results){
      if(resultPage===p||p<0||p>=pageCount())return;
      resultPage=p;
    }else{
      if(chapter===c&&page===p)return;
      chapter=c;page=p;
    }
    drawPage();onPage();
    announce.textContent=heading.textContent+(pages.hidden?'':'. '+pageStatus.textContent);
    if(focus&&(results||focused instanceof HTMLButtonElement&&focused.disabled))heading.focus();
  }
  function select(order:Order){
    if(order===current)return;
    const previous=current;current=order;
    jump.input.value=String(order.index+1);
    const wanted=Math.floor(order.indexInChapter/ALBUM_PAGE_SIZE);
    if(chapter!==order.chapterIndex||page!==wanted){
      chapter=order.chapterIndex;page=wanted;
      if(!results){drawPage();return;}
    }
    for(const entry of [previous,order]){
      const b=visible.get(entry.level.id);if(b)mark(b,entry);
    }
  }
  function complete(order:Order){
    if(completed.has(order.level.id))return;
    completed.add(order.level.id);tallies[order.chapterIndex]++;progressLabel();
    if(results||order.chapterIndex===chapter){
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
