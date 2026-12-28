import type {createWorkshopSound} from './sound.js';
import type {workshopMotion} from './print.js';
import {SLOTS} from './save.js';

export function preferences(sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>,
    storage:Pick<Storage,'getItem'|'setItem'>,update:()=>void){
  const key=SLOTS[0]+'.preferences.v1';
  const input=(id:string)=>document.getElementById(id)! as HTMLInputElement;
  const dialog=document.getElementById('preferences') as HTMLDialogElement;
  const effects=input('effects-volume'),room=input('room-volume');
  const still=input('still'),symbols=input('big-symbols');
  const value=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=100?String(v):'100';
  try{
    const saved=JSON.parse(storage.getItem(key)??'{}');
    effects.value=value(saved.effects);
    room.value=value(saved.room);
    still.checked=saved.still===true;
    symbols.checked=saved.symbols===true;
  }catch{ /* missing or invalid settings leave the defaults intact */ }
  function apply(){
    const e=effects.valueAsNumber,r=room.valueAsNumber;
    document.getElementById('effects-value')!.textContent=e+' %';
    document.getElementById('room-value')!.textContent=r+' %';
    sound.setMix(e/100,r/100);
    motion.reduce(still.checked);
    document.body.classList.toggle('big-symbols',symbols.checked);
  }
  function change(){
    try{
      storage.setItem(key,JSON.stringify({effects:effects.valueAsNumber,room:room.valueAsNumber,
        still:still.checked,symbols:symbols.checked}));
    }catch{document.getElementById('pref-note')!.textContent='Изменения действуют до перезагрузки.'}
    apply();
  }
  for(const control of [effects,room,still,symbols])control.oninput=change;
  effects.onchange=room.onchange=()=>void sound.play('toggle');
  document.getElementById('mix-open')!.onclick=()=>{dialog.showModal();update()};
  document.getElementById('preferences-close')!.onclick=()=>dialog.close();
  dialog.onclose=update;
  apply();
}
