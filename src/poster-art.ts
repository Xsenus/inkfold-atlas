// Original, deterministic screen prints. The artwork is only built when
// the collection opens. Its small square printer's mark is the actual order.
export type PrintEntry={
  number:number;
  series:string;
  title:string;
  target:readonly string[];
  restored:boolean;
};

const sets=[
  '102e3c 287676 79b6aa f6b744 d93c20',
  '202b48 40628b 83acc1 ffc559 b63725',
  '332848 81465b cc8563 ffb947 b12a2d',
  '162c37 235665 609689 f1b44e e44e32',
  '172542 313e73 727bbb ffc770 c94d50',
  '1d3836 467359 a8ba75 f6b134 d24b22',
  '322b40 5b577a 9586a0 f7a84a d64429',
  '152d4a 275c80 4c999b fcc866 d23c24'
];
const paper='#fff1ce';
const repeat=(n:number,draw:(i:number)=>string)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const pad=(n:number)=>String(n).padStart(4,'0');

export const motifs=['Часовая башня','Парусник','Маки','Планетарий','Воздушный шар',
  'Экспресс','Маяк','Стрижи','Механизм','Виадук'] as const;
function scene(p:PrintEntry){
  const name=(p.title+' '+p.series).toLowerCase();
  const match=[
    /башн|площ|марка на угол|дом фонар|киоск|рынок|пекар/,
    /парус|судн|регат|пристан|лод|морск|порт в/,
    /пыльц|листок|теплиц|цвет|гербар|сад|оранжере|семя|росток|бутон|лепест/,
    /зв[её]зд|планет|ноч|обсерватор|телескоп|лун|орбит/,
    /шар|воздуш|ветер|обла|метео|небо|туман/,
    /депо|поезд|вагон|колес|экспресс|трамва|багаж|билет/,
    /маяк|прилив|волн|берег|остров|сигнал/,
    /крыл|птиц|пол[её]т|почт|конверт|перо|ласточ/,
    /врем|час|циферблат|цикл|ключ|шестер|поворот|шкала/,
    /мост|канал|река|рекой|шлюз|переправ|развяз/
  ].findIndex(re=>re.test(name));
  return match<0?(p.number*7+Math.floor(p.number/8))%motifs.length:match;
}

// Split at a word boundary, with the longest line determining the type size.
// Explicit advances also keep the same margins on devices with fallback fonts.
function lettering(label:string){
  const width=(s:string)=>Array.from(s).reduce((a,c)=>a+(
    ' .,:!'.includes(c)?.29:'ЖШЩМЮФ'.includes(c)?1.03:'ГТЕЗЛСУЬЪ'.includes(c)?.66:.79),0);
  const title=label.toUpperCase(),words=title.split(' ');
  let lines=[title],max=width(title);
  if(max>10){
    for(let i=1;i<words.length;i++){
      const pair=[words.slice(0,i).join(' '),words.slice(i).join(' ')];
      const candidate=Math.max(...pair.map(width));
      if(candidate<max){lines=pair;max=candidate}
    }
  }
  const size=Math.min(lines.length===1?70:54,493/max);
  return lines.map((s,i)=>`<text x="42" y="${846+(i-(lines.length-1)/2)*54+size*.32}"
    font-size="${size}" font-family="Georgia,serif" font-weight="bold"
    textLength="${Math.round(width(s)*size)}" lengthAdjust="spacingAndGlyphs">${xml(s)}</text>`).join('');
}

export function posterArt(p:PrintEntry) {
  const kind=scene(p),serial=p.number+(p.restored?1000:0);
  let seed=serial*789221;
  for(const c of p.target.join(''))seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const random=(n:number)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  };
  const [ink,mid,sky,gold,red]=sets[(serial-1+Math.floor(serial/8)*3)%sets.length].split(' ').map(x=>'#'+x);
  const path=(d:string,c=ink)=>`<path d="${d}" fill="${c}"/>`;
  const line=(d:string,c=ink,w=3)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  const disc=(x:number,y:number,r:number,c=paper)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const box=(x:number,y:number,w:number,h:number,c=ink)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const group=(x:number,y:number,art:string,s=1,a=0)=>`<g transform="translate(${x} ${y}) scale(${s}) rotate(${a})">${art}</g>`;
  const hatch='url(#cut)',sunX=kind===1?170:390+random(130),sunY=160+random(107);
  const night=kind===3||kind===7;
  const bird=path('M-44 -10Q-24 -15 0 3Q21 -17 44 -14Q14 -7 0 14Q-22 -6 -44 -10');
  const clouds=repeat(6,i=>group(random(690)-75,i*44+39,
    path('M-112 0Q-74 -6 -47 -6Q-29 -38 -4 -14Q18 -66 58 -15Q80 -22 91 -7L162 0Z',paper)+
    path('M-65 6H63L-44 10Z',paper),.31+random(73)/100));
  const glints=repeat(88,()=>group(random(660),random(375),path('M-8 0L-1 -1L0 -13L1 -1L8 0L1 1L0 13L-1 1',paper),.14+random(66)/100));
  const ridge=(y:number,c:string)=>repeat(7,i=>{
    const h=75+random(145);
    return group(-44+i*132,y,
      path('M-164 0L0 -'+h+'L212 0Z',c)+path('M0 -'+h+'L-25 -'+(h-50)+'L-10 -'+(h-38)+'L-76 0H-147Z',hatch)+
      path('M0 -'+h+'l-34 61 25 -26 5 16 9 -28 36 33Z',paper));
  });
  const fir=path('M0 -112L-16 -65L-7 -69L-23 -42L-11 -46L-30 -9L-3 -18V0H3V-18L29 -9L11 -46L22 -42L7 -69L15 -65Z');
  const forest=(y:number)=>repeat(34,i=>group(i*21,y+random(18),fir,.18+random(89)/100));
  const town=(y:number)=>repeat(15,i=>{
    const h=48+random(119),c=[mid,ink,red][random(3)];
    return group(i*52-15,y-h,path('M0 0L27 -32L54 0V'+h+'H0Z',c)+
      path('M0 0L27 -32L54 0H48L27 -22L6 0Z',paper)+box(3,-32,7,30,c)+
      repeat(Math.floor(h/30),j=>box(10,10+j*30,9,15,paper)+box(30,10+j*30,11,15,paper)));
  });
  const water=box(0,428,660,232,mid)+repeat(74,i=>{
    const x=random(660),y=431+random(228);
    return path('M'+x+' '+y+'h'+(13+random(111))+'l-21 '+(2+random(4))+'Z',i%4?sky:paper);
  });
  const viaduct=box(0,494,660,24,ink)+repeat(6,i=>group(i*148-35,513,
    path('M0 0H149V155H134V72A60 60 0 0 0 14 72V155H0Z')+
    line('M8 155V72A66 66 0 0 1 140 72V155',sky,4)))+box(0,500,660,4,gold);
  const sea=kind===1||kind===6||kind===9;
  let art=box(0,0,660,660,'url(#air)')+disc(sunX,sunY,126+random(33),night?gold:red);
  art+=night?glints:clouds+repeat(4,i=>group(78+i*47,85+random(80),bird,.27+random(30)/100));
  art+=ridge(428,sky)+ridge(478,mid);
  if(!sea){
    art+=box(0,476,660,184,mid)+path('M0 414Q255 451 660 629V660H0Z',sky)+
      path('M140 660Q632 501 660 406V660Z')+
      path('M0 563Q310 567 525 660H0Z',gold)+path('M0 573Q320 606 498 660H0Z',hatch);
  }else art+=water;
  if(kind===0||kind===9)art+=town(kind===0?578:430);
  if(kind===0){
    const hands=group(0,0,line('M0 0V-51',ink,6),1,serial*37)+group(0,0,line('M0 0V-33',ink,9),1,serial*109);
    art+=group(233,316,box(-95,-92,190,460,paper)+box(29,-92,66,460,red)+
      box(29,-92,66,460,hatch)+path('M-121 -94L-73 -119L0 -265L73 -119L121 -94Z')+
      path('M-55 -133L-4 -241V-133Z',mid)+
      box(-115,-95,230,17)+box(-99,-66,194,143)+disc(0,5,68,gold)+disc(0,5,63)+disc(0,5,58)+
      repeat(12,i=>group(0,5,box(-2,-55,4,9),1,i*30))+group(0,5,hands+disc(0,0,8,red))+
      box(-112,80,224,17)+repeat(3,i=>path('M'+(-78+i*57)+' 329v-182a20 20 0 0 1 40 0v182Z'))+
      line('M0 -259V-276',ink,6)+path('M0 -276H78L54 -265L78 -253H0Z',red),1.07);
    art+=path('M-5 650L89 542L175 583L316 497L399 562L514 522L680 575V670H0Z')+
      repeat(12,i=>box(24+i*54,608,17,35,i%3?gold:paper));
  }
  if(kind===1){
    const yacht=path('M-265 -29H219L178 11H-227Z')+box(-224,-23,391,6,red)+
      line('M-20 -419V-29M-233 -43H-20',ink,7)+
      path('M-33 -393L-43 -63H-255Q-165 -266 -33 -393Z',paper)+
      path('M-33 -393L-77 -63H-119Z',hatch)+
      path('M-7 -412Q69 -356 193 -54H-7Z',red)+path('M-7 -412Q51 -306 110 -54H79Z',gold)+
      path('M-20 -423l-90 9 90 18Z',ink);
    art+=group(370,548,yacht,1,-4)+group(62,461,yacht,.27)+group(615,471,yacht,.23);
    art+=repeat(4,i=>path('M0 '+(576+i*22)+repeat(7,()=> 'q30 20 60 0q28 24 60 0')+'v120H0Z',i%2?ink:paper));
  }
  if(kind===2){
    const petal=path('M0 0Q-62 -28 -59 -92Q-7 -141 50 -99Q66 -20 0 0Z',red)+
      path('M0 0L-50 -98L-13 -18L-21 -102L1 -11L25 -96L16 -22L45 -92Z',hatch);
    const flower=repeat(6,i=>group(0,0,petal,1,i*60))+disc(0,0,42)+disc(0,0,29,ink)+
      repeat(19,i=>group(0,0,disc(0,-34,4,gold),1,i*360/19));
    art+=forest(537)+path('M0 538Q315 488 660 575V660H0Z');
    for(const [x,y,size] of [[134,319,.97],[497,199,1.22],[530,476,.75],[284,429,1.26],[208,142,.64]]){
      art+=line('M'+x+' '+y+'Q'+(x-45)+' 450 '+(x+58)+' 674',ink,12)+group(x,y,flower,size,random(45));
    }
    art+=repeat(13,i=>group(55*i,736,path('M0 0Q-72 -152 0 -241Q79 -157 0 0Z',i%2?ink:mid)+
      path('M0 -226L14 -5H-3Z',paper),.5+random(64)/100,random(108)-54));
  }
  if(kind===3){
    art+=forest(498)+path('M0 500L245 431H474L660 530V660H0Z')+
      path('M113 508V355A179 179 0 0 1 471 355V508Z',paper)+
      path('M292 176A179 179 0 0 1 471 355V508H292Z',mid)+
      path('M292 176Q113 370 292 508H113V355A179 179 0 0 1 292 176',hatch)+
      path('M229 185L292 359L461 296Q392 138 229 185Z')+
      group(316,295,box(-41,-24,284,48,gold)+box(-31,-17,230,10,paper)+box(177,-37,30,74)+
        box(215,-38,47,76,red)+box(-61,-30,39,60,red)+box(-77,-12,16,24),1,-36)+
      box(88,351,407,21)+repeat(8,i=>box(128+i*43,406,19,70)+box(130+i*43,411,8,45,gold))+
      path('M168 660Q173 603 328 568T242 502Q572 555 383 587T368 660Z',sky);
  }
  if(kind===4){
    const balloon=path('M-36 4C-58 -42 -159 -114 -159 -234A159 159 0 0 1 159 -234C159 -114 58 -42 36 4Z',red)+
      repeat(2,i=>`<g transform="scale(${i?-1:1} 1)">`+
        path('M0 -393C-180 -391 -117 -102 -26 -5H-15C-52 -106 -98 -366 0 -393Z',paper)+'</g>')+
      path('M-126 -119Q0 -94 126 -119L117 -104Q0 -76 -117 -104Z',ink)+
      path('M-45 -16H45L35 5H-35Z')+line('M-27 0L-20 39H20L27 0M0 0V39',ink,5)+
      path('M-28 33H28L23 61H-23Z')+box(-18,40,13,16,gold);
    art+=group(527,391,balloon,.46)+group(251,450,balloon,1)+group(76,415,balloon,.25)+
      forest(635)+box(0,630,660,30);
  }
  if(kind===5||kind===9){
    art+=viaduct;
    if(kind===5){
      const engine=box(-145,-92,181,64)+box(-43,-113,24,23)+box(-22,-107,48,14)+
        path('M-19 -85L-29 -157H19L9 -85ZM-44 -69H32L83 -13H-35Z')+
        box(-211,-133,90,102,red)+box(-224,-142,115,14)+box(-193,-118,49,47,gold)+
        box(-166,-122,6,58)+box(-210,-50,253,16,red)+box(-82,-75,79,6,paper)+
        box(-207,-99,94,5,paper)+disc(38,-60,9,gold)+line('M-218 -28H67',ink,15);
      art+=repeat(12,i=>disc(535-i*51,322-i*19-random(45),21+i*5))+
        repeat(3,i=>group(300-i*165,468,box(-146,-81,158,78,ink)+box(-142,-75,148,56,red)+
          repeat(5,j=>box(-130+j*27,-67,17,37,paper))+box(-142,-24,148,4,paper)))+
        group(545,491,engine)+repeat(12,i=>disc(31+i*47,470,23,ink)+disc(31+i*47,470,15,red)+disc(31+i*47,470,7,ink))+
        line('M365 470H552',gold,6);
    }else{
      art+=repeat(13,i=>group(i*54,495,box(-2,-33,4,33)+line('M0 -30H54')))+
        repeat(4,i=>group(i*196+41,500,box(-5,-114,10,125)+path('M-16 -162H16L7 -110H-7Z')+disc(0,-137,8,gold)))+
        group(362,246,kite(),.9,19);
    }
  }
  function kite(){
    return path('M0 -80L55 -23L0 93L-55 -23Z',red)+path('M0 -80V-23H-55ZM0 -23H55L0 93Z',paper)+
      line('M0 92C96 131 -24 211 134 207',ink,3);
  }
  if(kind===6){
    art+=path('M-20 509L192 412L408 472L623 660H0Z')+
      path('M119 530L156 474L404 476L484 542L298 503Z',hatch)+
      group(260,483,path('M-89 0L-48 -308H48L89 0Z',paper)+
        path('M-70 -150H70L60 -223H-60ZM-80 -66H80L89 0H-89Z',red)+
        path('M7 -308L11 0H89L48 -308Z',hatch)+box(-72,-320,144,18)+
        box(-44,-393,88,73)+box(-34,-382,68,50,gold)+box(6,-386,7,62)+
        path('M-65 -390L-4 -447L65 -390Z',red)+
        path('M-24 1V-49A24 24 0 0 1 24 -49V1Z')+box(-12,-273,24,29)+box(-12,-127,24,29))+
      path('M288 120L660 34V183Z',paper)+group(537,383,bird)+group(460,328,bird,.62);
  }
  if(kind===7){
    const swift=path('M-53 -16Q-93 -150 -226 -221Q-91 -219 24 -88L43 -45Q93 -81 118 -45L154 -39L119 -26Q106 8 26 18Q128 91 154 210Q57 81 -60 43L-242 119L-114 23L-270 -3Z')+
      path('M-101 -175L14 -49L-31 -69ZM-23 19L122 136L19 23ZM24 -24Q63 4 111 -24Q60 16 9 3Z',paper)+
      path('M41 -15Q85 -18 117 -31Q99 -4 69 0Z',red)+disc(91,-44,4);
    art+=group(398,275,swift,1.16,-23)+group(190,478,swift,.57,4)+group(527,530,swift,.38,-33)+
      path('M-20 550L382 672H0Z')+path('M135 675L660 572V660Z');
  }
  if(kind===8){
    const wheel=disc(0,0,172,ink)+repeat(18,i=>group(0,0,box(-20,-190,40,50),1,i*20))+
      disc(0,0,147,gold)+disc(0,0,135,red)+repeat(6,i=>group(0,0,box(-12,-138,24,138),1,i*60))+
      disc(0,0,52,ink)+disc(0,0,28)+disc(0,0,14,mid);
    art+=group(548,106,wheel,.86)+group(69,565,wheel,1.03)+group(601,650,wheel)+
      disc(331,329,231,ink)+disc(331,329,220,gold)+disc(331,329,205,ink)+disc(331,329,191)+
      repeat(60,i=>group(331,329,i%5?box(-1.5,-186,3,15):box(-6,-186,12,41),1,i*6))+
      group(331,329,path('M-16 16L0 -124L16 16Z'),1,-60)+
      group(331,329,path('M-9 12L0 -170L9 12Z',red),1,serial*47)+
      disc(331,329,21,ink)+disc(331,329,8,gold);
  }

  const n=p.target.length,unit=112/n;
  const mark=repeat(n,y=>repeat(n,x=>box(x*unit,y*unit,unit-2,unit-2,
    ({'.':paper,B:'#285d95',K:'#202635',O:'#c64f29'})[p.target[y][x]])));
  const edition=p.restored?'РЕСТАВРАЦИЯ':'ЗАКАЗ';
  const name=p.series.toUpperCase(),number=pad(p.number);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" width="1440" height="1920" fill="${ink}">
    <title>${xml(p.title)} · ${motifs[kind]} · ${edition} № ${number}</title>
    <defs>
      <clipPath id="frame"><path d="M0 0H660V660H0Z"/></clipPath>
      <linearGradient id="air" x2="0" y2="1"><stop stop-color="${night?ink:sky}"/><stop offset=".68" stop-color="${night?mid:paper}"/></linearGradient>
      <pattern id="cut" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(31)">
        <path stroke="${ink}" opacity=".68" stroke-width="3" d="M0 0V7"/>
      </pattern>
      <pattern id="dust" width="111" height="117" patternUnits="userSpaceOnUse">
        ${repeat(66,()=>path('M'+random(111)+' '+random(117)+'l'+(random(6)+1)+' -1 -2 1.9Z',random(2)?ink:paper))}
      </pattern>
    </defs>
    ${box(0,0,720,960,paper)}
    <g font-family="Arial,sans-serif" font-weight="700" font-size="19" letter-spacing="3">
      <text x="30" y="55">АТЛАС ОТТИСКОВ</text>
      <text x="690" y="55" text-anchor="end">${edition} № ${number}</text>
      ${repeat(4,i=>disc(316+i*25,47,8,[ink,mid,gold,red][i]))}
    </g>
    <g transform="translate(30 83)" clip-path="url(#frame)">
      ${art}${box(0,0,660,660,'url(#dust)').replace('<rect','<rect opacity=".24"')}
      ${line('M10 10H650V650H10Z',paper,2)}
    </g>
    ${line('M30 754H690',ink,3)}
    ${lettering(p.title)}
    <text x="44" y="927" font-family="Arial,sans-serif" font-size="20" font-weight="700" letter-spacing="2"
      textLength="${Math.min(504,name.length*15)}" lengthAdjust="spacingAndGlyphs">${xml(name)}</text>
    ${line('M566 792H684V910H566Z',ink,3)}${group(570,796,mark)}
  </svg>`;
}
