import {inks,type Cell,type Level,type Move,type Plate,type Turn} from './core.js';
import {inspectStack} from './guidance.js';

// Nothing is stamped by the light table. Both the slider and the proof
// dialog continue to read the original print, even while it is lit.
export function lightTable(){
  const lamp=document.getElementById('light-switch')!;
  const panel=document.getElementById('light-report')!;
  const count=document.getElementById('light-count')!;
  const note=document.getElementById('light-note')!;
  const sheet=document.getElementById('sheet')!;
  const marks:HTMLElement[]=[];
  let enabled=false;
  let layer:Level|undefined,last:readonly Move[]|undefined;
  let inspect:ReturnType<typeof inspectStack>;
  let pose:Plate|undefined,angle:Turn|undefined;
  function clear(){
    while(marks.length)marks.pop()!.remove();
    pose=undefined;
  }
  function toggle(){
    enabled=!enabled;
    lamp.setAttribute('aria-pressed',String(enabled));
    panel.hidden=!enabled;
    sheet.classList.toggle('lit-sheet',enabled);
    if(!enabled)clear();
    return enabled;
  }
  function show(level:Level,stack:readonly Move[],plate:Plate|undefined,turn:Turn,overlay:number[],
      before:readonly Cell[],matched:number,min:number|null,budget:number,finished:boolean){
    if(!enabled)return;
    if(!plate){
      clear();
      panel.dataset.outcome=finished?'final':'idle';
      count.textContent=matched+' из '+before.length;
      note.textContent=finished?'Оттиск совпал с образцом.':stack.length>=budget?
        'Слои закончились. Попробуйте отменить последний ход.':'Выберите пластину. На листе появится пробный слой.';
      return;
    }
    if(level===layer&&last===stack&&pose===plate&&angle===turn)return;
    clear();
    if(level!==layer||last!==stack){
      inspect=inspectStack(level,stack);
      layer=level;last=stack;
    }
    pose=plate;angle=turn;
    const {matched:next,left,stain}=inspect({id:plate.id,turn});
    const {ink}=plate,pigment=inks[ink],side=level.target.length;
    const target=level.target.join('');
    for(const i of overlay){
      const mark=document.createElement('span');
      mark.className='test-ink '+pigment.cls;
      mark.setAttribute('aria-hidden','true');
      mark.dataset.symbol=pigment.symbol;
      mark.dataset.change=target[i]==='.'?'stain':before[i]===ink?'same':target[i]===ink?'right':'cover';
      sheet.firstElementChild!.children[i].append(mark);
      marks.push(mark);
    }
    const total=stack.length+1+(left??0);
    const longer=min!==null&&total>min;
    const challenge=min!==null&&min<level.plates.length;
    count.textContent='Совпадения · '+matched+' → '+next+' из '+before.length;
    let kind='open',tip='';
    if(left===null){
      kind='blocked';
      tip=stain>=0?'Здесь нужна чистая бумага. Ряд '+(Math.floor(stain/side)+1)+', столбец '+(stain%side+1)+'.':
        'После этого слоя оставшихся пластин не хватит. Понадобится отмена.';
    }else if(total>budget){
      kind='blocked';
      tip='После печати нужно ещё слоёв — '+left+'. В запасе останется '+(budget-stack.length-1)+'.';
    }else if(left===0){
      kind='final';
      tip='Рисунок будет готов.'+(challenge?(longer?' Для звезды нужно меньше слоёв.':' ★ Точно в минимум!'):'');
    }else{
      tip='До готовности после печати — '+left+' '+(left===1?'слой.':left<5?'слоя.':'слоёв.');
      if(challenge)tip+=longer?' Минимум уже недостижим без отмены.':' ★ Минимум достижим.';
    }
    panel.dataset.outcome=kind;
    note.textContent=tip;
  }
  return {toggle,show};
}
