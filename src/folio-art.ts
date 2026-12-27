import {coastArt} from './folio-coast.js';
// Twelve original postcard plates. Their print marks and figures are drawn in
// the same 600-unit space. The UI reuses one source for the whole and its cuts.
const palettes=[
  '143849 397b80 86b4a4 f9d28a d84a2b', '182e44 3c6975 83a9a0 eac27b d04a2e',
  '3c3151 956254 d19970 f2c16c af3634', '123d47 1f7977 7ab5a4 eac98a ca502a',
  '152f49 365489 7e9fb8 e8b472 db502d', '362840 713849 c37a55 edac62 a5372a',
  '293e40 506e4d 9ba561 f3ce6f c55135', '171e3b 354273 7483b2 d6a36b ca5137',
  '1b3542 2b6667 7ea498 efb162 b73426', '1b3556 246481 83b6be f3c066 c14128',
  '1c2849 3a5c80 7d9fa9 e8bc79 bf3737', '101c37 2a5272 58aca7 92e1be d05843'
];
const times=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join('');
const actor=(part:string,shape:string)=>`<g data-actor="${part}">${shape}</g>`;
const paper='#fff1cf';
const group=(x:number,y:number,scale:number,drawing:string)=>
  `<g transform="translate(${x} ${y}) scale(${scale})">${drawing}</g>`;

export function folioArt(index:number){
  if(index>=12)return coastArt(index-12);
  const [ink,mid,haze,gold,red]=palettes[index].split(' ').map(c=>'#'+c);
  const night=[7,10,11].includes(index);
  const cold=[4,10,11].includes(index);
  const path=(d:string,color=ink)=>`<path fill="${color}" d="${d}"/>`;
  const line=(d:string,color=ink,w=3)=>`<path fill="none" stroke="${color}" stroke-width="${w}" d="${d}"/>`;
  const dot=(x:number,y:number,r:number,color=paper)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  const mark=(x:number,y:number,s:number)=>group(x,y,s,path('M0-11 2-2 10 0 2 2 0 11-2 2-10 0-2-2Z',paper));
  const sunX=[424,418,160,412,130,360,121,483,356,186,136,303][index];
  const sunY=[166,175,152,217,170,244,190,99,138,228,115,148][index];
  const defs=`<defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="${night?ink:index===5?mid:index===2?gold:haze}"/>
      <stop offset=".64" stop-color="${night?mid:index===5?gold:paper}"/>
    </linearGradient>
    <linearGradient id="a" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="${haze}" stop-opacity="0"/><stop offset=".6" stop-color="${gold}" stop-opacity=".8"/>
      <stop offset="1" stop-color="${gold}" stop-opacity="0"/>
    </linearGradient>
    <pattern id="cut" width="7" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(26)">
      ${line('M2 0V8',paper,1.4)}
    </pattern>
    <pattern id="tooth" width="63" height="59" patternUnits="userSpaceOnUse">
      ${path('M1 19l8-1-6 2ZM22 9l8 2-9-1ZM42 40l14-2-16 4ZM8 44l6 1-6 1ZM43 21l5-2-2 2Z',paper)}
      ${dot(19,32,1)}${dot(51,6,1.4)}${dot(29,52,1)}
    </pattern>
    <g id="pine">
      ${path('M-4 0V-23L-36-20-13-52-29-48-10-77-20-73-6-101-13-98 0-142 15-99 8-102 23-72 12-77 31-48 15-52 37-20 4-24V0Z','currentColor')}
      ${path('M-26-27-5-52-10-40ZM-19-54-4-76-7-65ZM-12-80-2-105-3-94ZM1-26 1-78 4-36Z',cold?paper:haze)}
    </g>
    <g id="home">
      ${path('M0 0V-52L29-82H92L117-52V0Z',ink)}
      ${path('M4 0V-49L29-76 54-49V0Z',paper)}
      ${path('M35-78H90L112-54H57Z',cold?paper:red)}
      ${path('M68-70V-91H78V-70M22 0V-25H36V0M23-53H35V-41H23Z')}
      ${path('M63-43h12v18H63ZM88-43h13v18H88Z',gold)}
      ${line('M68-44v20m26-20v20',ink,2)}
    </g>
  </defs>`;
  const fir=(x:number,y:number,s:number,color=ink)=>
    `<use href="#pine" x="${x/s}" y="${y/s}" transform="scale(${s})" color="${color}"/>`;
  const house=(x:number,y:number,s:number)=>group(x,y,s,'<use href="#home"/>');
  const forest=(x:number,y:number,count:number,step:number,size:number,color=ink)=>
    times(count,i=>fir(x+i*step,y+Math.round(Math.sin(i*3.4)*9),size*(.6+.14*((i*7)%4)),color));
  const cloud=(x:number,y:number,s:number)=>actor('cloud',group(x,y,s,path(
    'M0 0h14q3-10 19-9 8-21 30-14 20-35 52-5 28-6 31 14l61 5-93 2 54 7ZM46 8l99-3-46 6Z',paper)));
  const birds=(x:number,y:number)=>actor('birds',group(x,y,1,times(5,i=>group((i*59)%143,[16,46,0,76,39][i],.62+i*.13,
    path('M-19-5Q-7-9 0 2 5-10 20-7 8-5 1 8Z',night?paper:ink)))));
  function sky(){
    const moon=night?dot(sunX,sunY,57,paper)+dot(sunX+21,sunY-12,49,ink)
      :dot(sunX,sunY,index===5?131:90,index===2?paper:index===4?gold:red);
    const aurora=times(80,i=>{
      const x=i*8-20,y=Math.round(163+65*Math.sin(x/93+.8)+30*Math.sin(x/45));
      return line(`M${x+55} ${y-180}L${x} ${y+85}`,'url(#a)',i%5===1?11:9);
    });
    return path('M0 0H600V600H0Z','url(#sky)')+
      (index===11?actor('aurora',aurora):moon)+
      (night?times(93,i=>dot((i*97+31)%600,(i*i*7+21)%330,[1.1,2,1.3][i%3]))+
        actor('stars',times(8,i=>mark(22+(i*131)%555,36+(i*57)%172,i%2?.86:.54))):
        cloud(-40,90+index*7,1.21)+cloud(370,68+index*9,.92)+cloud(82,227-index*6,.64)+
        birds(index===2?14:index===9?380:58,48+index*9));
  }
  const mountains=()=>path('M0 284 101 178 178 249 259 191 360 292 443 208 504 240 600 147V475H0Z',night?mid:haze)+
    path('M0 363 159 216 216 240 326 121 412 209 441 202 600 357V476H0Z',mid)+
    path('M326 121 310 176 298 173 277 218 277 199 211 266 226 252 196 240 216 240Z',paper)+
    path('M326 121 366 194 353 190 391 253 383 229 435 279 412 209Z',haze)+
    path('M0 363 159 216 133 257 126 251 87 309 86 287ZM600 147 562 215 567 194 522 233Z',paper)+
    path('M326 121 270 298 214 316Z','url(#cut)');
  function sea(y:number){
    return path(`M0 ${y}H600V600H0Z`,mid)+
      times(43,i=>{
        const h=y+4+((i*23)%(600-y)),x=(i*193)%620-20;
        return line(`M${x} ${h}l${13+(i*33)%111} -2`,i%3?haze:paper,i%4+1);
      })+
      actor('glint',times(15,i=>line(`M${sunX-64+(i*17)%83} ${y+6+i*7}h${15+(i*37)%85}`,i%3?paper:gold,4)));
  }
  const wave=(y:number,s:number,color:string)=>group(0,y,s,times(Math.ceil(6/s)+1,i=>group(i*108-30,0,1,
    path('M0 0Q44-2 60-36Q74-4 109 0V56H0Z',color)+line('M8 10Q42 10 58-17 66 2 87 6',haze,4))));
  const sail=(x:number,y:number,s:number,canvas=paper)=>actor('sail',group(x,y,s,
    path('M-116-38H114L79 0H-74Z')+line('M-97-29H101',gold,7)+
    path('M5-260 94-56H5Z',canvas)+path('M-6-226-99-48H-6Z',canvas)+
    path('M-6-225-36-50H-6Z',haze)+path('M5-233 70-57H5Z','url(#cut)')+
    line('M0-282V-31',ink,5)+path('M0-282 53-270 0-256Z',red)));
  function balloon(x:number,y:number,s:number){
    const dome='M0 0C-151 0-169 158-31 260H31C169 158 151 0 0 0Z';
    return actor('balloon',group(x,y,s,line('M-27 258 -15 290H15L27 258M0 260V288',ink,5)+
      path('M-23 285H23L16 320H-16Z')+path('M-17 290H12V305H-12Z',gold)+
      path(dome,red)+path('M0 0C-91 2-104 141-18 260H18C104 141 91 2 0 0Z',paper)+
      path('M0 0C-37 0-45 131-8 260H8C45 131 37 0 0 0Z',red)+
      path('M16 1C124 32 85 194 16 259H31C157 158 151 17 16 1Z','url(#cut)')+
      path('M-104 155Q0 184 104 155L98 168Q0 197-98 168ZM-33 255H33V268H-33Z')+
      line(dome,ink,4)));
  }
  function light(){
    return path('M0 374 101 350 192 368 263 349 414 365 600 320V436H0Z',haze)+
      sea(382)+sail(488,424,.39)+
      path('M0 413 83 360 296 368 373 441 330 462 427 489 33 544 0 512Z')+
      path('M0 416 214 353 296 366 345 417 194 391 130 412Z',haze)+
      path('M87 452 159 422 202 428 159 430Z M241 472 306 453 283 476Z','url(#cut)')+
      house(48,380,.9)+
      path('M167 379 193 153H266L295 379Z',paper)+
      path('M185 220H275L282 275H179ZM174 325H289L296 379H167Z',red)+
      path('M243 160 255 379H295L266 160Z','url(#cut)')+
      line('M167 379 193 153H266L295 379',ink,6)+
      path('M204 303v-20h12v20ZM214 202v-22h14v22ZM214 379V352a15 15 0 0 1 30 0V379ZM178 155H282V168H178ZM191 140V90H270V140Z')+
      path('M201 99H260V137H201Z',gold)+dot(227,117,14)+
      `<g data-actor="beam" opacity="0">${path('M228 112 700 5V216L228 122Z',paper)}</g>`+
      path('M177 91 230 53 282 91Z',red)+line('M230 42V60M217 94V141M246 94V141M178 156V136H282V156',ink,5)+
      wave(530,1.3,ink)+wave(570,1.5,mid)+wave(601,1,ink);
  }

  const windows=(n:number,x:number,y:number,w:number,h:number,step:number)=>
    times(n,i=>group(x+step*i,y,1,path(`M0 0h${w}v${h}h-${w}Z`,i%3?paper:gold)+
      line(`M0 ${h*.3}h${w}M${w/2} 0v${h}`,ink,3)));
  const skyline=(y:number,s:number)=>times(9,i=>group(-24+80*i,y,s*(.8+(i*11)%7*.08),
    path('M0 0V-135L49-174 98-135V0Z',i%2?ink:mid)+
    path('M-4-131 49-186 102-131 96-128 49-173 0-128Z',cold?paper:red)+
    times(3,k=>windows(3,14,-124+k*42,15,25,25))));
  function tram(){
    return skyline(420,1.17)+
      path('M0 386H600V600H0Z',mid)+path('M0 520 600 483V569L0 592Z',haze)+
      line('M0 533 600 504M0 566 600 539',ink,8)+
      line('M0 95Q395 170 600 60M0 96 600 198M568 0V487M550 60H594',ink,7)+
      actor('tram',line('M301 136 370 187 317 248H267L205 183 301 136',ink,8)+
      group(31,207,1,`<g transform="skewY(-3)">${
        times(4,i=>dot([109,199,354,441][i],312,29,ink)+dot([109,199,354,441][i],312,14,mid))
      }${path('M50 66Q50 39 86 38H455Q489 39 489 68L499 307H45Z')}
      ${path('M53 79H485V286H53Z',red)}${path('M70 85H472V193H70Z')}
      ${windows(6,78,94,52,91,68)}
      ${path('M53 200H485V216H53ZM53 266H485V272H53Z',paper)}
      ${path('M42 64H503L474 37H76Z',red)}${path('M166 0H389V44H166Z')}
      ${path('M173 8H382V36H173Z',paper)}
      ${line('M192 22H242M312 22H363',ink,4)}${dot(277,22,11,red)}
      ${dot(110,241,19,ink)}${dot(110,241,13)}${dot(437,241,19,ink)}${dot(437,241,13)}
      ${path('M247 232H295V250H247Z',gold)}</g>`))+
      line('M37 167V584M17 582H58M37 178Q20 178 17 130H57Q54 179 37 178',ink,10)+
      path('M0 133 37 90 73 133Z')+path('M23 139H51L46 165H28Z',gold);
  }
  const hills=()=>path('M0 327Q100 263 263 324T600 291V600H0Z',haze)+
    path('M0 393Q120 297 316 366T600 322V600H0Z',mid)+
    path('M0 441Q197 379 351 448T600 396V600H0Z',gold)+
    path('M0 441Q204 413 311 466T600 497V600H0Z','url(#cut)')+
    path('M0 470Q136 466 245 527T600 507V600H0Z',ink)+
    path('M124 600Q149 548 305 509T335 437Q426 453 349 495T242 600Z',paper);
  function mill(){
    const blade=path('M-5 5V-173H4V-149H39V-45H4V5Z')+
      times(6,i=>line(`M5 ${i*17-140}h28`,gold,6));
    return hills()+house(55,420,.88)+house(429,447,1)+
      path('M204 467 251 216H372L405 467Z',paper)+
      path('M314 216H372L405 467H357Z',red)+path('M314 216H372L405 467H357Z','url(#cut)')+
      path('M217 231 310 148 403 231ZM273 467V412q23-21 46 0V467ZM282 345V308H309V345Z')+
      group(306,232,1,actor('blades',times(4,i=>`<g transform="rotate(${i*90+30})">${blade}</g>`))+dot(0,0,20,red)+dot(0,0,9,ink))+
      fir(49,478,.92)+fir(562,521,1.43);
  }
  function bridge(train:boolean){
    const deck=path('M0 332H600V373H0Z')+line('M0 312H600M0 345H600',paper,5)+
      times(23,i=>line(`M${i*28} 310v23`,ink,4))+
      times(3,i=>group(200*i,361,1,path('M0 0H201V223H174V96a74 74 0 0 0-148 0V223H0Z')+
        line('M12 169V93A88 88 0 0 1 188 93V173',mid,6)));
    const engine=group(77,237,1,
      times(3,i=>group(i*146,0,1,path('M0 20H143V82H0Z')+
        path('M4 24H139V68H4Z',red)+windows(5,11,29,19,22,25)+
        line('M6 57H138',paper,3)+dot(32,84,11,ink)+dot(110,84,11,ink)))+
      path('M419 19H446L468 49V83H419Z',red)+path('M432 28H442L455 49H432Z',paper)+
      path('M399 24V-3H418V24Z')+
      times(9,i=>dot(405-i*26,[-10,-23,-20,-38,-43,-37,-45,-53,-59][i],12+i*2)));
    return mountains()+sea(376)+forest(0,353,21,33,.52,ink)+deck+
      (train?actor('train',engine):balloon(127,93,.56)+birds(397,93))+
      path('M0 277 92 340 118 455 185 557 214 600H0ZM600 268 525 367 519 433 391 600H600Z',ink)+
      path('M0 354 57 384 123 528 97 491 109 555ZM600 325 539 417 561 402 479 559 600 455Z','url(#cut)')+
      fir(47,458,1.74)+fir(567,422,1.4)+fir(521,551,1.02)+fir(151,585,.9)+
      path('M0 525 248 573 294 600H0ZM600 472 335 600H600Z',cold?paper:mid);
  }
  const tower=(x:number,y:number,s:number)=>group(x,y,s,
    path('M-53 0V-263H53V0Z',paper)+path('M25 0V-264H53V0Z',mid)+
    path('M-69-258-40-307-29-307 0-406 28-307 36-307 70-258Z',cold?ink:red)+
    line('M0-434V-392M-59-254H59M-57-151H57',ink,7)+
    dot(0,-431,8,gold)+dot(-7,-206,36,ink)+dot(-7,-206,28,gold)+
    actor('clock',line('M-7-226V-206L11-193',ink,4))+path('M-28-58V-117Q-7-147 14-117V-58Z'));
  function town(){
    return skyline(411,1.4)+tower(cold?391:247,458,.94)+skyline(537,1.13)+
      path('M0 508H600V600H0Z')+
      (cold?fir(89,529,2.42)+fir(15,562,1.54)+fir(565,574,2.48)+
        path('M0 550Q185 531 297 570T600 513V600H0Z',paper)+
        actor('snow',times(130,i=>dot(i*47%600,25+(i*67)%511,i%3+1))):
        times(5,i=>house(-93+162*i,601,1.68))+balloon(484,76,.52));
  }
  function observatory(){
    return path('M0 322Q189 227 328 324T600 257V600H0Z',mid)+
      forest(10,399,19,36,.76,ink)+path('M0 389H600V600H0Z')+
      path('M136 451V302A150 150 0 0 1 436 302V451Z',haze)+
      path('M286 152A150 150 0 0 1 436 302H386A100 150 0 0 0 286 152Z',mid)+
      path('M286 152A150 150 0 0 0 136 302H210A76 150 0 0 1 286 152Z','url(#cut)')+
      line('M285 154Q254 214 261 303',ink,51)+
      line('M125 305H448M126 442H449',ink,19)+windows(6,152,342,27,55,46)+
      actor('scope',`<g transform="translate(267 249) rotate(-39)">${path('M0-16H140V16H0Z',paper)}
      ${path('M12-16H128V-5H12ZM128-24H149V24H128ZM88-21H101V21H88Z',gold)}</g>`)+
      path('M0 478 179 450 401 485 600 417V600H0Z',mid)+
      path('M0 573 241 497 333 523 600 484V600H0Z')+
      fir(42,508,1.81)+fir(493,537,1.68)+fir(576,562,2.62)+
      path('M105 600Q113 550 254 534T284 458Q416 503 319 544T240 600Z',haze);
  }
  function vignette(){
    switch(index){
      case 0:return light();
      case 1:return tram();
      case 2:return hills()+house(27,454,.8)+fir(97,505,.69)+balloon(476,160,.43)+balloon(296,35,1.14)+forest(445,552,5,39,.79);
      case 3:return mountains()+sea(329)+path('M0 307 93 327 229 389 0 379Z')+
        forest(0,364,6,29,.86)+sail(359,461,.87)+sail(512,377,.34,red)+
        path('M0 495 113 518 240 496 329 544 413 534 600 491V600H0Z')+
        fir(42,574,1.87)+fir(528,523,1.05)+fir(596,576,1.89)+house(143,517,.69);
      case 4:return bridge(true);
      case 5:return town();
      case 6:return mill();
      case 7:return observatory();
      case 8:return bridge(false);
      case 9:return sea(359)+sail(128,405,.68,red)+sail(369,501,1.46)+wave(524,1,ink)+wave(567,.89,haze)+wave(591,1.49,ink);
      case 10:return town();
      default:return mountains()+sea(388)+forest(0,374,20,35,.68)+
        path('M0 366 149 356 222 398 361 414 460 403 600 369V420L194 436 0 397Z',paper)+
        house(254,390,.91)+house(343,403,.63)+
        path('M0 503 203 574 402 539 600 491V600H0Z',haze)+
        path('M0 478 197 572 381 582 600 488V600H0Z')+
        fir(25,575,2.9)+fir(140,556,1.4)+fir(570,538,2.52)+fir(479,569,1.55)+mark(265,83,1.7);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="1200" height="1200">
    ${defs}${sky()}${vignette()}
    <path fill="url(#tooth)" opacity=".22" d="M0 0H600V600H0Z"/>
    <path d="M12 12H588V588H12Z" fill="none" stroke="${paper}" stroke-width="3"/>
  </svg>`;
}
