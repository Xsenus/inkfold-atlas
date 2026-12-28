// Six small linocuts. Each uses the same sky, three inks and the colour of
// the paper. Wide enough for the open spread, cropped to a label on the cover.
import {chapterScenes} from './scenery.js';
import type {Campaign} from './campaign.js';
import type {Level} from './core.js';

const themes=[
  ['#ffebba','#e96439','#bd8462','#633d42','#243f49'],
  ['#ffedbd','#ef8b43','#9da968','#457265','#193f40'],
  ['#41577c','#ffdfa3','#67789d','#343b63','#182844'],
  ['#ffdba5','#eb633f','#96aca3','#4b7881','#223d50'],
  ['#fae5c6','#d55c34','#aeb4bb','#586884','#232f45'],
  ['#edbd91','#ed6745','#b87057','#783f42','#332d40'],
];
const cream='#ffeac0';
const path=(d:string,fill:string)=>'<path fill="'+fill+'" d="'+d+'"/>';
const line=(d:string,stroke:string,w=1)=>'<path stroke="'+stroke+'" stroke-width="'+w+'" fill="none" d="'+d+'"/>';
const circle=(x:number,y:number,r:number,fill:string)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const row=(n:number,draw:(i:number)=>string)=>Array.from({length:n},(_,i)=>draw(i)).join('');

export function bookplate(catalog:Campaign,level:Level){
  const chapter=catalog.get(level.id)!.chapterIndex;
  const scene=chapterScenes.get(catalog.chapters[chapter].definition.id)??0;
  const [sky,sun,far,mid,near]=themes[scene];
  let art=path('M0 0h400v110H0Z',sky);
  const x=scene===2?103:275;
  art+=circle(x,46,32,sun);
  if(scene===2){
    art+=circle(x+11,35,29,sky)+row(44,i=>circle(5+((i*79)%392),4+((i*41)%63),i%4?.75:1.4,cream));
    art+=path('M256 32 322 5 260 35 250 42 254 34 247 32Z',cream);
  }else{
    art+=path('M0 38H68q8-11 23-6 22-30 53-2 17-5 26 4l39 4ZM223 56l83-4q8-9 18-6 21-27 46-3 12-3 18 6l12 1v6Z',cream);
    art+=line('M180 21q6-2 10 4 2-7 10-7m7-5q4-1 7 3 2-5 7-6m-16 23q5-2 8 2 1-5 6-5',mid,1.6);
  }
  art+=path('M0 72 71 45 127 70 188 48 236 68 310 54 400 80V110H0Z',far);
  if(scene===0||scene===5){
    art+=row(18,i=>{
      const y=56+i*7%19;
      return path('M'+(23*i)+' '+y+'l13-10 13 10v40h-26Z',mid)+line('M'+(23*i+6)+' '+(y+4)+'v6m6-6v6m6-6v6',cream,2);
    });
    if(!scene){
      art+=path('M118 107V36h-4l16-24 16 24h-4v71Z',near)+circle(130,46,8,cream)+line('M130 40v6l5 2M130 4v12',near,2);
      art+=path('M0 70 40 59 80 81 171 92 200 62 244 88 330 78 379 55 400 72V110H0Z',near);
      art+=row(11,i=>line('M'+(13+i*36)+' 91v7m7-7v7',sun,3));
    }else{
      art+=line('M0 14Q85 54 162 27Q254 53 353 26L400 35M60 22V105M46 32h29M350 11v94M332 26h37',near,2);
      art+=path('M0 87H400v23H0ZM110 87V51l5-6h136l10 9v33Z',near);
      art+=line('M190 45l-22-15 18-8 19 10-12 13',near,2)+line('M113 77h144',sun,4);
      art+=row(10,i=>path('M'+(119+14*i)+' 53h10v14h-10Z',cream))+circle(256,77,3,cream);
    }
  }else if(scene===1){
    art+=path('M10 110Q48 53 121 67Q174 8 264 50Q330 34 400 68V110Z',mid);
    art+=path('M127 92V68a73 53 0 0 1 146 0V92Z',cream);
    art+=line('M127 90V68a73 53 0 0 1 146 0V90M155 90V68Q155 19 200 15Q245 19 245 68V90M200 6V90M126 66h148M140 38h120',near,3);
    art+=row(20,i=>{
      const x=i*23-14;
      return path('M'+x+' 110q-25 -'+(30+i*13%62)+' 6 -'+(59-i%5*5)+'q17 40-8 59',near);
    });
    art+=path('M0 75Q50 58 125 90Q195 47 260 83Q327 55 400 71V110H0Z',near);
    art+=row(16,i=>path('M'+(i*26)+' 110q-2-25 14-29q0 11-14 29',mid));
  }else if(scene===2){
    art+=path('M0 97 73 78 153 85 201 58 270 67 355 49 400 81V110H0Z',mid);
    art+=path('M0 104 155 81 180 84V58H275V88L400 74V110H0ZM182 55a46 42 0 0 1 92 0Z',near);
    art+=line('M186 55h85M196 67v9m9-9v9m9-9v9m9-9v9',cream,3)+line('M228 13l7 40',sky,10);
    art+=line('M231 36 174 7m-4 6 6-11',near,7);
  }else if(scene===3){
    art+=path('M0 74H400V110H0Z',mid);
    art+=row(9,i=>line('M'+(i*121%255)+' '+(78+i*4)+'h39m28 0h68',cream));
    art+=path('M0 56 63 74 118 89 166 110H0ZM84 88 91 31H108L116 91ZM85 26 99 15 114 26ZM85 29H113V33H85Z',near);
    art+=path('M92 50h18l1 9H91ZM94 31H105V20H94Z',cream);
    art+=path('M202 82H273L261 92H214ZM241 22V78H208ZM246 42L267 78H246ZM322 110Q352 89 400 80V110Z',near);
    art+=line('M239 33V75H215',cream,2);
  }else{
    art+=path('M0 90 72 35 108 62 189 5 275 75 333 26 400 74V110H0Z',mid);
    art+=path('M128 48 189 5 233 41 204 29 213 50 178 24 170 39 167 32ZM302 52 333 26 365 49 336 40 339 50 324 38Z',cream);
    art+=path('M0 61 183 95 400 53V110H0Z',near);
    art+=row(29,i=>{
      const y=27+i*17%31+Math.min(i,28-i)*3;
      return path('M'+(i*15-8)+' '+y+'l-11 28h5l-11 21h34l-11-21h5Z',near);
    });
  }
  art+=line('M0 106H400',cream,1);
  // No level titles, identifiers or other input become part of SVG markup.
  return '<svg viewBox="0 0 400 110" aria-hidden="true" preserveAspectRatio="xMidYMid slice">'+art+'</svg>';
}
