import {miniature} from './print.js';
import type {Cell} from './core.js';
import {restorationChapters} from './restoration.js';
import type {createStudio} from './studio.js';

export function mountPicker(studio:ReturnType<typeof createStudio>,select:(index:number)=>void,update:()=>void,page:()=>void){
  const button=(id:string)=>document.getElementById(id) as HTMLButtonElement;
  const dialog=document.getElementById('studio') as HTMLDialogElement;
  const list=document.getElementById('studio-list')!;
  const heading=document.getElementById('studio-chapter')!;
  const prev=button('studio-prev'),next=button('studio-next');
  let chapter=0;
  function display(){
    const orders=studio.orders(),progress=studio.progress();
    const start=chapter*8;
    prev.disabled=start===0;
    next.disabled=start+8>=orders.length;
    heading.textContent=(chapter+1)+' / '+restorationChapters.length+' · '+restorationChapters[chapter];
    document.getElementById('studio-progress')!.textContent='Восстановлено '+progress.filter(p=>p.done).length+' из '+orders.length;
    list.replaceChildren(...orders.slice(start,start+8).map(({level,title,budget},i)=>{
      const index=start+i, {done,started}=progress[index];
      const b=document.createElement('button'),label=document.createElement('span'),meta=document.createElement('small');
      b.id='restore-'+(index+1);
      if(index===studio.active?.index)b.setAttribute('aria-current','true');
      b.classList.toggle('finished',done);
      label.textContent=(index+1)+'. '+title;
      meta.textContent=(done?'✓ Готово · ':started?'В работе · ':'')+budget+(budget===1?' слой':budget<5?' слоя':' слоёв');
      label.append(meta);
      b.append(miniature(level.target.length,level.target.join('').split('') as Cell[]),label);
      b.onclick=()=>{dialog.close();select(index)};
      return b;
    }));
  }
  function browse(delta:number){
    chapter+=delta;
    display();
    if((delta<0?prev:next).disabled)(delta<0?next:prev).focus();
    page();
  }
  prev.onclick=()=>browse(-1);
  next.onclick=()=>browse(1);
  button('close-studio').onclick=()=>dialog.close();
  dialog.onclose=update;
  return ()=>{
    if(studio.active)chapter=Math.floor(studio.active.index/8);
    display();
    dialog.showModal();
    dialog.scrollTop=0;
    update();
    page();
  };
}
