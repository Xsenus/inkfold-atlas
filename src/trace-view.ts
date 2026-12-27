import {inks, replay, type Cell, type Level, type Move} from './core.js';
import {inkTrail} from './ink-trail.js';
import {describeSheet,miniature, type workshopMotion} from './print.js';
import type {createWorkshopSound} from './sound.js';

// The comparison may currently be showing an earlier receipt. Inspection
// always belongs to the full stack on the press, never the archived copy.
export function prepareTrace(level:Level,moves:Move[],fixed:number,
    motion:ReturnType<typeof workshopMotion>,sound:ReturnType<typeof createWorkshopSound>,
    pause:()=>void,cut:(step:number)=>void){
  const get=(name:string)=>document.getElementById('trace-'+name)!;
  const dialog=document.getElementById('proof')!;
  const toggle=get('open'),area=get('area'),board=get('board'),rows=get('rows');
  const remove=get('cut') as HTMLButtonElement;
  const label=get('label');
  function mode(active:boolean){
    toggle.setAttribute('aria-expanded',String(active));
    area.hidden=!active;
    label.textContent=active?'К сравнению':'След краски';
    dialog.classList.toggle('tracing',active);
    dialog.scrollTop=0;
  }
  mode(false);
  toggle.hidden=!moves.length;
  let built=false;
  toggle.onclick=()=>{
    if(!moves.length)return;
    pause();
    mode(area.hidden);
    if(!built){build();built=true}
    if(!area.hidden){
      motion.trace(board,rows,true);
      void sound.play('inspect');
    }else{
      motion.compare();
      void sound.play('leaf');
    }
  };

  function build(){
    const n=level.target.length;
    const {layers,hits,sheet,focus}=inkTrail(level,moves,fixed);
    let where=focus,selected=-1;
    const result=get('preview'),explain=get('explain');
    const target=level.target.join('').split('') as Cell[];
    const position=(i:number)=>'Ряд '+(1+Math.floor(i/n))+', столбец '+(1+i%n);
    board.style.setProperty('--side',String(n));
    const cells=sheet.map((ink,i)=>{
      const button=document.createElement('button');
      const color=inks[ink];
      button.className='cell '+color.cls;
      button.textContent=color.symbol;
      const count=hits[i].length;
      if(count>1)button.dataset.count=String(count);
      button.setAttribute('aria-label',position(i)+'. '+color.label+'. Слоёв краски — '+count);
      button.onclick=()=>pick(i,true);
      button.onkeydown=e=>{
        const x=i%n;
        let next=i;
        if(e.key==='ArrowLeft'&&x)next--;
        else if(e.key==='ArrowRight'&&x<n-1)next++;
        else if(e.key==='ArrowUp'&&i>=n)next-=n;
        else if(e.key==='ArrowDown'&&i+n<sheet.length)next+=n;
        else if(e.key==='Home')next=0;
        else if(e.key==='End')next=sheet.length-1;
        else return;
        e.preventDefault();
        pick(next,true);
        cells[next].focus();
      };
      return button;
    });
    board.replaceChildren(...cells);
    const buttons=layers.map(({plate,marks,ink,turn,locked},i)=>{
      const b=document.createElement('button');
      const stamp=miniature(n,sheet.map((_,idx)=>marks.includes(idx)?ink:'.'));
      const text=document.createElement('span'),title=document.createElement('strong');
      title.textContent=(locked?'Основа':String(i-fixed+1))+' · '+plate.title+' · '+turn*90+'°';
      text.append(title,document.createElement('small'));
      b.append(stamp,text);
      b.disabled=locked;
      b.onclick=()=>select(i,true);
      return b;
    });
    rows.replaceChildren(...buttons);
    function select(index:number,animate:boolean){
      selected=index;
      const canLift=index>=fixed;
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(canLift&&i===index)));
      remove.hidden=result.hidden=!canLift;
      if(!canLift){
        explain.textContent='На листе только основа. Её нельзя снять.';
        return;
      }
      const keep=replay(level,moves.slice(0,index));
      result.replaceChildren(miniature(n,keep));
      result.setAttribute('aria-label',describeSheet('Лист после снятия',keep,n));
      const left=index-fixed;
      const start=left?'Останется слоёв — '+left:fixed?'Останется основа':'Останется чистый лист';
      explain.textContent=start+'. В клетке — '+inks[keep[where]].label+'. Слои можно вернуть по одному.';
      remove.textContent=index===moves.length-1?'Снять слой '+(left+1):'Снять слои '+(left+1)+'–'+(moves.length-fixed);
      if(animate){
        motion.trace(buttons[index],result,false);
        void sound.play('trace',layers[index].ink);
      }
    }
    function pick(i:number,animate:boolean){
      where=i;
      cells.forEach((b,j)=>{
        b.setAttribute('aria-pressed',String(i===j));
        b.tabIndex=i===j?0:-1;
      });
      const path=hits[i];
      const story=path.map(k=>layers[k].plate.title+' ('+inks[layers[k].ink].label+')').join(' → ');
      get('report').textContent=position(i)+'. На листе — '+inks[sheet[i]].label+
        '. На образце — '+inks[target[i]].label+'. '+(story||'Здесь не было краски')+'.';
      buttons.forEach((b,k)=>{
        const at=path.indexOf(k);
        const same=at>0&&layers[path[at-1]].ink===layers[k].ink;
        b.classList.toggle('touches',at>=0);
        b.querySelector('small')!.textContent=inks[layers[k].ink].label+' · '+(at<0?'В стороне':
          (same?'Повтор цвета':at===0?'Первый цвет':'Другой цвет')+
          (at===path.length-1?' · виден':' · перекрыт'));
      });
      select(path.length&&path[path.length-1]>=fixed?path[path.length-1]:moves.length-1,false);
      if(animate){
        motion.trace(cells[i],get('report'),false);
        void sound.play('trace',sheet[i]==='.'?'K':sheet[i]);
      }
    }
    remove.onclick=()=>{if(selected>=fixed)cut(selected)};
    pick(focus,false);
  }
}
