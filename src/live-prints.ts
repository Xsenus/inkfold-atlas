import {engravings} from './engravings.js';
import {folioArt} from './folio-art.js';
import type {createWorkshopSound} from './sound.js';
import type {workshopMotion} from './print.js';

// All coordinates are in the print's own viewBox. Seek and playback use exactly
// the same clock, so a paused print doesn't drift when the tab is hidden.
const captions=[
  'Луч маяка скользит над заливом. У дальней скалы качается парус.',
  'Трамвай катится по утренней улице под гулкими проводами.',
  'Над полями поднимаются два шара. За ними по небу тянется стая.',
  'У самого берега паруса ловят ветер. На воде дрожит солнечная дорожка.',
  'Экспресс проходит над ущельем. След пара тянется через весь мост.',
  'На башне идёт время. За крышей плывёт последний воздушный шар.',
  'Ветер берётся за крылья мельницы. Над полем пролетают птицы.',
  'В просвете купола телескоп ловит свет далёкой звезды.',
  'Воздушный шар поднимается к вершинам. Под мостом блестит вода.',
  'Большой парус ложится на волну. Второй корабль меняет курс вслед за ним.',
  'Снег кружит между елями. Стрелки на башне отсчитывают зимний вечер.',
  'За тёмными склонами переливается полярное сияние.',
  'За рекой покачиваются кабинки колеса. Мимо пристани идёт лодка.',
  'Над проливом кружат чайки. На секунду из воды показывается хвост кита.',
  'Ветер подхватывает змея. За ним летит узорный хвост.',
  'Дирижабль выходит из порта. На ветру тают клубы дыма.',
  'Черепаха скользит над рифом. Сквозь кораллы проходит стайка рыб.',
  'На взмахе крыльев вспыхивают искры и уносятся в небо.'
];
type Pose={move?:string; opacity?:number};
const shift=(x:number,y:number)=>`translate(${x} ${y})`;
const turn=(angle:number,x=0,y=0)=>`rotate(${angle} ${x} ${y})`;

// The still illustration is the first frame. Move objects behind their own
// foreground masks, keeping pivots in the coordinate space of the parent.
function pose(role:string,t:number,i:number):Pose {
  const a=2*Math.PI*t, b=Math.sin(a), c=Math.sin(2*a), lift=(1-Math.cos(a))/2;
  const u=t*t*(3-2*t);
  switch(role){
    case 'cloud':return {move:shift((25+i*8)*u,0)};
    case 'birds':return {move:shift(70*u,-24*u+5*c)};
    case 'beam':return {move:turn(34*lift,227,117),opacity:.63*lift};
    case 'balloon':return {move:shift(14*b,-22*u+5*c)};
    case 'glint':return {move:shift(12*c,1.8*b),opacity:1-.45*c*c};
    case 'sail':return {move:shift((i?-16:20)*u,3*Math.sin(2*a+i*a))};
    case 'tram':return {move:shift(62*u,-3*u)};
    case 'train':return {move:shift(68*u,0)};
    case 'clock':return {move:turn(90*u,-7,-206)};
    case 'blades':return {move:turn(270*u)};
    case 'scope':return {move:turn(-19*lift,267,249)};
    case 'stars':return {opacity:1-.67*c*c};
    case 'aurora':return {move:shift(13*b,14*c),opacity:1-.48*lift};
    case 'snow':return {move:shift(10*b,53*t)};
    case 'wheel':return {move:turn(45*u,301,270)};
    // The carrier rotates with the rim. Each suspended cabin stays upright.
    case 'cabin':return {move:turn(-45*u)};
    case 'wing':return {move:turn(7*Math.sin(3*a))};
    case 'flipper':return {move:i?turn(-10*c,106,36):turn(10*c,62,-73)};
    case 'boat':return {move:shift(24*u,2*c)};
    case 'fluke':return {move:shift(0,16*u-4*b)+' '+turn(-4*b,308,391)};
    case 'gulls':return {move:shift(24*u,-9*b)};
    case 'kite':return {move:shift(9*b,8*c)+' '+turn(-6*b,319,168)};
    case 'airship':return {move:shift(24*u,-9*b)};
    case 'smoke':return {move:shift(14*t,-6*t),opacity:1-.7*u};
    case 'turtle':return {move:shift(20*u,-11*b)};
    case 'fish':return {move:shift(-23*u,3*c)};
    case 'firebird':return {move:shift(0,-9*b)};
    case 'sparks':return {move:shift(0,-35*u),opacity:1-.76*lift};
    default:return {};
  }
}

export function livePrints(sound:ReturnType<typeof createWorkshopSound>,motion:ReturnType<typeof workshopMotion>){
  const el=(id:string)=>document.getElementById(id)!;
  const stage=el('folio-live'),art=el('live-image'),toggle=el('live-play') as HTMLButtonElement;
  const track=el('live-track') as HTMLInputElement;
  // Isolate the print's gradients, <use> targets and paint servers from the
  // document and from artwork on another page of the album.
  const frame=art.attachShadow({mode:'open'});
  const duration=6400;
  let actors:{node:Element;role:string;i:number}[]=[];
  let time=0,request=0;
  function label(){
    toggle.hidden=!motion.enabled();
    toggle.textContent=request?'Пауза':time>=duration?'Сначала':'Пуск';
  }
  function seek(ms:number){
    time=Math.max(0,Math.min(duration,ms));
    track.value=String(Math.round(time));
    track.setAttribute('aria-valuetext',Math.round(time*100/duration)+' %');
    for(const {role,node,i} of actors){
      const p=pose(role,time/duration,i);
      if(p.move)node.setAttribute('transform',p.move);
      if(p.opacity!==undefined)node.setAttribute('opacity',String(p.opacity));
    }
  }
  function pause(){
    if(request)cancelAnimationFrame(request);
    request=0;
    label();
  }
  function play(){
    if(!motion.enabled()||stage.hidden){label();return}
    if(time>=duration)seek(0);
    const start=performance.now()-time;
    function tick(now:number){
      if(!motion.enabled()||stage.hidden){pause();return}
      seek(now-start);
      if(time<duration)request=requestAnimationFrame(tick);
      else pause();
    }
    request=requestAnimationFrame(tick);
    label();
  }
  function show(index:number,best:number){
    pause();
    const image=new DOMParser().parseFromString(folioArt(index),'image/svg+xml').documentElement;
    image.setAttribute('width','100%');
    image.setAttribute('height','100%');
    frame.replaceChildren(image);
    art.setAttribute('aria-label',engravings[index].title);
    const counts=new Map<string,number>();
    actors=Array.from(image.querySelectorAll('[data-actor]'),node=>{
      const role=node.getAttribute('data-actor')!;
      const i=counts.get(role)??0;
      counts.set(role,i+1);
      return {node,role,i};
    });
    stage.hidden=false;
    el('live-record').textContent='№ '+String(index+1).padStart(2,'0')+'  ·  Рекорд '+best+
      (best===engravings[index].minimum?'  ★':'');
    el('live-story').textContent=captions[index];
    seek(0);
    play();
    void sound.play('reveal');
  }
  toggle.onclick=()=>{if(request)pause();else play()};
  track.max=String(duration);
  track.onpointerdown=pause;
  track.oninput=()=>{pause();seek(track.valueAsNumber);label()};
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',pause);
  window.addEventListener('pagehide',pause);
  return {
    show,pause,
    get open(){return !stage.hidden},
    close(){pause();stage.hidden=true;actors=[];frame.replaceChildren()}
  };
}
