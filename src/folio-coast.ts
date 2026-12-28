// Six linocuts for the second part of the collection. Actor groups use the
// 600 × 600 page coordinate system, including when the art is printed still.
const palettes=[
  '19223d 524865 c27a66 fbb857 c33937', // fair
  '132e49 216284 71bfbd f6ca73 d85038', // strait
  '222e43 346361 75ada0 f2b953 c9382b', // kite
  '262944 67485a ce7e61 ffcc73 b03432', // port
  '082e46 086174 35ad9f f5b953 ec5741', // reef
  '171e40 403762 83536c ffb532 df3d21', // firebird
];
const paper='#fff2cf',cut='url(#cut)';
const repeat=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join('');
const group=(x:number,y:number,scale:number,content:string,deg=0)=>
  `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${scale})">${content}</g>`;
const actor=(name:string,content:string)=>`<g data-actor="${name}">${content}</g>`;

export function coastArt(index:number){
  const [ink,mid,haze,gold,red]=palettes[index].split(' ').map(c=>'#'+c);
  const path=(d:string,color=ink)=>`<path fill="${color}" d="${d}"/>`;
  const line=(d:string,color=ink,width=3)=>`<path fill="none" stroke="${color}" stroke-width="${width}" d="${d}"/>`;
  const dot=(x:number,y:number,r:number,color=paper)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  const ring=(r:number,color:string,w:number)=>`<circle r="${r}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
  const ray=(x:number,y:number,s:number,color=paper)=>group(x,y,s,
    path('M0-16Q1-2 11 0Q1 1 0 16Q-2 1-11 0Q-2-1 0-16',color));
  const cloud=(x:number,y:number,s:number)=>group(x,y,s,
    path('M-105 0-66-7Q-57-26-35-19Q-13-61 16-31Q42-34 51-13Q63-16 72-6L111-4 56 0ZM-87 10 46 5-13 12Z',paper));
  const gulls=(x:number,y:number,s:number,color=ink)=>group(x,y,s,
    repeat(4,i=>group([0,37,66,104][i],[10,-12,23,1][i],[1,.72,.92,.59][i],
      path('M-24-12Q-6-9 0 2Q7-7 24-6Q6-2-1 10Q-5-3-24-12',color))));
  const stars=(h:number)=>repeat(60,i=>dot((i*157+48)%600,(29+i*i*29)%h,i%4===0?2:1.2))+
    repeat(11,i=>ray(34+((i*221)%545),40+(i*59)%(h-55),i%3===0?1:.6));
  const water=(y:number)=>path(`M0 ${y}H600V600H0Z`,mid)+
    repeat(40,i=>line(`M${(i*169)%635-48} ${y+6+(i*47)%(595-y)}l${12+(i*59)%82} -2`,i%4?haze:paper,i%4+1));
  const reflection=(x:number,y:number,color:string)=>repeat(12,i=>
    line(`M${x-54+i*29%73} ${y+i*9}h${11+i*11%53}`,i%3?color:paper,5));
  const city=(y:number,scale:number)=>repeat(11,i=>group(i*59-27,y,scale,
    path(`M0 0v-${52+i*43%101}h62V0Z`,i%2?ink:mid)+
    repeat(5,k=>path(`M${8+k*11} ${-34-k*14%39}h5v10h-5Z`,k%3?gold:paper))));
  function fair(){
    const wheel=group(301,270,1,
      ring(177,ink,8)+ring(160,ink,4)+ring(99,ink,3)+
      repeat(16,i=>group(0,0,1,
        line('M0 0V-176M0-99 34-157 68-163',ink,3)+line('M0-176 37-89',ink,2)+
        dot(0,-178,7,gold)+dot(34,-169,3.6)+
        group(0,-177,1,actor('cabin',
          line('M0 0-16 17V37H16V17L0 0',ink,3)+
          path('M-20 13H20L25 21H-25ZM-20 31H20L15 48H-15Z',i%3?red:mid)+
          path('M-18 32H18V36H-18Z',paper)+line('M0 20V32',ink,2)),-i*22.5),i*22.5))+
      ring(37,ink,8)+ring(26,gold,8));
    const tent=(x:number,y:number,s:number)=>group(x,y,s,
      line('M0-111V-59',ink,4)+path('M0-110 44-100 0-91Z',red)+
      path('M-77-31Q-22-50 0-85Q26-47 77-31L61-24V0H-61V-24Z',paper)+
      path('M-77-31Q-22-50 0-85Q-16-50-36-32V0H-61V-24ZM77-31Q26-47 0-85Q13-51 36-32V0H61V-24ZM0-82 12-33V0H-12V-33Z',red)+
      line('M-70-31H70',ink,5));
    return stars(224)+dot(494,172,69,gold)+cloud(83,181,.84)+cloud(515,108,.72)+
      city(465,1.2)+actor('wheel',wheel)+
      line('M199 474 301 270 405 474M256 361H347',ink,14)+
      line('M199 474 301 270 405 474',gold,3)+dot(301,270,23,ink)+dot(301,270,15,red)+dot(301,270,8)+
      tent(124,467,1.24)+tent(504,467,.85)+
      path('M0 463H600V502H0Z')+line('M0 468H600',gold,5)+
      water(478)+reflection(91,488,red)+reflection(304,481,gold)+reflection(498,490,red)+
      actor('boat',group(321,537,1,
        line('M46-18V-49',ink,3)+path('M46-49 72-42 46-36Z',red)+
        path('M-102-17H100L74 7H-82ZM-67-17V-44H39V-17ZM-41-44V-59H-24V-44Z')+
        line('M-91-11H89',red,4)+repeat(6,i=>path(`M${i*16-60}-39h11v14h-11Z`,gold))))+
      line('M-13 10Q254 125 617 13',ink,4)+
      repeat(18,i=>dot(8+i*34,75-(i-8.5)**2*.76,6,i%3===0?red:i%3===1?paper:gold));
  }

  function strait(){
    const wave=(x:number,y:number,s:number,color:string)=>group(x,y,s,
      path('M0 0Q95-2 168-71Q159-9 301 0V110H0Z',color)+
      path('M6 4Q108-1 168-71Q149-13 210-4Q173 0 147-27Q94 4 6 4Z',paper)+
      line('M18 23Q102 23 136-5M76 38Q133 29 149 9M148-13Q193 22 244 13',haze,4));
    const fin='M265 426C280 356 254 295 185 272C99 246 82 170 59 93C143 145 216 78 295 197L309 222L323 191C401 82 472 114 553 61C548 175 493 249 413 276C345 300 333 359 358 417Z';
    return dot(306,201,123,gold)+
      cloud(24,71,.84)+cloud(376,51,.8)+cloud(525,214,1.07)+
      actor('gulls',gulls(123,72,.86))+
      path('M0 198 91 310 133 283 208 352 417 333 538 246 600 302V423H0Z',mid)+
      path('M0 198 91 310 62 293 44 299 14 251 0 258ZM417 333 538 246 600 302 548 280 527 295 515 287Z',paper)+
      path('M0 293 78 341 129 327 235 405 433 350 475 374 600 320V410H0Z',haze)+
      water(369)+reflection(106,373,gold)+reflection(478,378,haze)+
      actor('fluke',path(fin)+
        path('M60 94Q142 136 214 125Q125 109 60 94M68 108Q115 194 261 228Q115 175 68 108M549 71Q514 201 348 257Q523 224 549 71Z',mid)+
        path('M64 103Q111 217 206 243Q284 265 291 365L282 405Q295 306 183 267Q91 241 64 103ZM541 112Q499 237 381 268Q316 292 321 400L344 402Q316 305 426 266Q525 226 541 112Z',cut)+
        line('M80 121Q169 157 217 146M385 165Q473 144 516 114M310 259Q292 314 302 370',haze,3)+
        repeat(17,i=>{const x=132+i*23;return line(`M${x} ${275-((x-306)/24)**2}l${i%3-1} ${24+(i*31)%94}`,paper,i%3+1)}))+
      path('M186 438Q272 420 464 430L444 421 382 416 329 400 260 411Z',paper)+
      path('M213 428Q233 365 186 349Q265 353 270 397Q303 377 328 400Q366 334 410 341Q382 353 374 421Z',paper)+
      repeat(23,i=>dot(191+i*37%233,330+i*49%68,i%5+1))+
      wave(-67,470,1.37,ink)+wave(308,473,1.26,mid)+wave(74,522,1.14,mid)+
      wave(-119,584,1.42,ink)+wave(292,581,1.09,ink)+
      ray(518,418,.9)+ray(74,394,.66);
  }

  function festival(){
    const roof=(x:number,y:number,s:number)=>group(x,y,s,
      path('M-58 0V-37H58V0Z')+path('M-102-69Q-80-37 0-95Q81-39 102-69L78-37H-78Z',red)+
      line('M-99-66Q-77-42 0-96Q78-43 99-66',ink,5)+
      repeat(6,i=>path(`M${i*18-50}-31h10v25h-10Z`,gold)));
    const streamer=(x:number,y:number,s:number)=>group(x,y,s,
      line('M0 0C66 70-106 95-79 181S66 219-101 325',ink,3)+
      repeat(5,i=>group([2,-54,-80,-50,-37][i],[44,100,150,207,261][i],1,
        path('M-28-14 0-3 23-13 15 0 27 12 0 4-25 9-15-2Z',i%2?gold:red),[39,38,6,-21,31][i])));
    const buds=[[121,301],[55,293],[126,375],[46,402],[550,431],[569,505],[92,342],[24,520]];
    const blossom=(x:number,y:number,s:number,color:string)=>group(x,y,s,
      repeat(5,k=>group(0,0,1,dot(0,-9,7,color),k*72))+dot(0,0,6,gold));
    return dot(457,159,101,red)+cloud(78,122,.78)+actor('cloud',cloud(484,85,1.18))+gulls(65,63,1)+
      path('M0 392 175 287 223 333 403 194 600 371V600H0Z',mid)+
      path('M223 333 403 194 600 371 416 290 352 349 367 296 310 307Z',cut)+
      path('M223 333 403 194 543 319 443 266 446 291 402 249 389 272 363 275 349 262Z',paper)+
      path('M0 359Q157 448 308 397T600 364V600H0Z',haze)+
      path('M0 440Q154 387 302 454T600 404V600H0Z')+
      line('M0 522Q194 475 394 510T600 477',mid,28)+
      line('M0 550Q204 501 396 539T600 505',gold,4)+
      line('M470 252V362',ink,7)+dot(470,272,9,gold)+
      repeat(3,i=>roof(470,383+i*61,.78+i*.2))+
      actor('kite',group(319,168,1,
        streamer(0,136,.81)+
        path('M0-133 129-37 0 141-131-37Z')+
        path('M0-126 120-35 0 131-121-35Z',red)+
        path('M0-126 0-36-121-35ZM0-36 120-35 0 131Z',gold)+
        path('M-114-34Q-32-38 0 24Q36-38 114-34L53 16 0 28-47 20Z',paper)+
        path('M-92-26Q-29-20 0 17Q30-20 91-26L42 16 0 25-41 13Z')+
        dot(-36,-1,14,gold)+dot(36,-1,14,gold)+dot(-35,0,8,ink)+dot(35,0,8,ink)+
        path('M-14 22 0 11 14 22 0 48Z',paper)+
        line('M0-113V-17M-71-50H69M-32 54 0 82 33 54',ink,4)+ray(0,-70,1.5),20))+
      path('M0 511Q87 549 154 539L274 600H0ZM600 469 579 530 508 544 384 600H600Z',mid)+
      line('M0 593Q49 475 76 363L133 286M49 459 22 377M63 408 142 369M88 349 59 273M612 591Q554 522 558 436L516 372',ink,9)+
      buds.map(([x,y],i)=>blossom(x,y,.96,i%2?paper:red)+
        blossom(x-13,y+19,.73,i%2?red:paper)+blossom(x+14,y+12,.52,gold)).join('')+
      line('M259 568Q349 484 439 536',red,9)+
      line('M259 549Q349 465 439 517',paper,4)+
      repeat(9,i=>line(`M${259+i*22.5} ${548-i*21+i*i*2.125}v23`,red,5));
  }

  function port(){
    const spire=(x:number,y:number,s:number)=>group(x,y,s,
      line('M0 0V-90',ink,4)+dot(0,-88,6,gold)+
      path('M0-68 20 0H31V48H45V90H60V320H-60V90H-45V48H-31V0H-20Z')+
      path('M0-68 20 0H31V48H45V90H60V302H0Z',mid)+
      line('M-24 10V43M-35 60V295M-51 101V158M23 20V295M37 60V295',gold,4)+
      repeat(9,i=>line(`M-12 ${16+26*i}h23`,i%3?paper:gold,9)));
    const hull='M-203 0C-174-75 74-130 178-59Q250-10 185 49C127 98-148 89-203 0Z';
    const prop=path('M-6 0Q-17-37-3-36Q3-35 3-3Q14 33 2 33Q-4 30-6 0Z')+dot(0,0,6,red);
    const ship=group(302,194,1,
      path('M-122-31-203-83H-231L-211 1-226 70H-189L-103 27Z',red)+
      path('M-200-83-183-14H-198L-216-83ZM-194 1-202 70H-217L-208 1Z',paper)+
      line('M-118 33-61 110 2 62 74 103 130 41M-13 66V103M41 72V104',ink,4)+
      path('M-89 93H98L87 113 47 126H-55L-89 104Z')+
      path('M-79 96H91V112H-64Z',red)+
      repeat(9,i=>path(`M${i*17-58} 98h10v10h-10Z`,gold))+
      group(-90,102,.82,prop)+group(33,124,.46,prop)+
      path(hull,paper)+
      path('M-203 0Q-33-96 163-48Q222-32 213 7Q89-74-203 0Z',gold)+
      path('M-203 0Q110-24 214-2Q112 4-203 0Z',red)+
      path('M-203 0C-176 69 113 108 178 54L205 28Q69 91-203 0Z',haze)+
      path('M-203 0Q139 54 214 0Q193 69 39 75Q-148 68-203 0Z',cut)+
      line(hull,ink,5)+
      line('M-140-48Q-173 1-142 43M-56-73Q-88-18-61 64M51-85Q20-12 47 76M157-70Q120-21 153 65',ink,3)+
      path('M-228 0-212-14-121 0-213 9Z')+dot(91,-12,35,red)+dot(91,-12,28,ink)+
      group(91,-12,1,ray(0,0,1.65,gold)+ray(0,0,.96),29),-10);
    return stars(200)+dot(167,247,107,gold)+cloud(37,98,1)+cloud(489,57,.91)+
      cloud(139,315,1.24)+cloud(569,213,.66)+
      city(524,1.3)+spire(157,383,.87)+spire(421,361,.74)+
      spire(542,273,1.2)+spire(58,306,1.06)+
      path('M0 519 191 479 279 520 413 466 600 538V600H0Z')+
      path('M0 518 191 470 255 504 182 482 0 539ZM235 544 416 457 590 522 414 472Z',red)+
      repeat(15,i=>path(`M${27+i*38} ${i%3===1?534:551}h16v21h-16Z`,i%2?gold:mid))+
      line('M289 539V445M340 522V426',ink,23)+line('M272 446H306M323 428H358',red,8)+
      actor('smoke',path('M277 440Q241 429 225 397Q188 407 171 380Q154 378 144 361Q195 340 223 370Q262 365 261 399Q293 405 277 440ZM334 420Q301 415 293 392Q255 388 277 365Q244 377 221 345Q251 349 272 341Q301 335 319 378Q356 397 334 420Z',paper))+
      actor('airship',ship);
  }

  function reef(){
    const grass=(x:number,y:number,s:number,color:string)=>group(x,y,s,repeat(6,i=>
      group(0,0,1,path('M0 0Q-18-21-5-66T-4-139Q16-113 8-66T8 0Z',color),i*19-56)));
    const coral=(x:number,y:number,s:number,color:string)=>group(x,y,s,
      line('M0 0Q-9-59 1-128M-6-49Q-61-48-56-115M-53-84Q-32-83-32-124M0-70Q46-76 38-143M-1-102Q-18-124-10-158M38-96Q72-112 63-166M-56-98Q-78-97-81-125',color,12)+
      repeat(7,i=>dot([-81,-56,-32,-10,1,38,63][i],[-125,-115,-124,-158,-128,-143,-166][i],6,color)));
    const fish=(x:number,y:number,s:number,color:string)=>group(x,y,s,
      path('M-33 0Q-6-37 31-2Q-2 26-33 0L-55 18V-19Z',color)+
      path('M-7-17Q-14-8-6 10L4 8Q-4 1 1-16Z',paper)+dot(16,-4,3.5,ink));
    const flipper='M-31-3Q-35-74 86-105Q63-64 42-18Q5 20-31-3Z';
    const fin=(x:number,y:number,s:number,deg:number)=>group(x,y,s,
      path(flipper,ink)+path('M-27-7Q-20-60 62-91L45-63 12-13Z',haze)+
      path('M63-82 41-57 46-74ZM2-30 13-55 35-67 31-44ZM-17-20-11-39 3-49-2-29Z'),deg);
    const shell='M-148-4Q-118-105-8-110Q89-113 136-33Q150 53 19 98Q-101 129-148-4Z';
    const turtle=group(304,275,.96,
      fin(-102,-40,.9,-91)+fin(-90,59,.77,-164)+actor('flipper',fin(62,-73,1.27,-7))+actor('flipper',fin(106,36,1.4,119))+
      path('M83-9Q138-2 159-28Q211-61 232-4Q229 26 192 28L97 41Z',ink)+
      path('M113 18Q192-55 219-9Q212-1 179 10Q200 20 222 4Q207 24 168 19L109 31Z',haze)+
      dot(195,-12,9,gold)+dot(197,-12,5,ink)+dot(199,-14,1.7)+
      path(shell,gold)+line(shell,ink,7)+
      path('M-132-3-104-58-63-79-58-45-90-6ZM-51-88 2-100 27-70 2-46-44-54ZM40-94Q92-78 116-39L72-23 37-57Z',mid)+
      path('M-128 8-92 6-59 36-68 81Q-110 64-128 8ZM-55 81-48 44-8 34 22 48 17 85ZM30 80 37 44 78 14 112 23Q89 54 30 80Z',mid)+
      path('M-81-4-53-40-22-37-1-5-16 23-49 34ZM8-8 28-51 65-17 62 9 28 34 0 24ZM83-12 124-26 122 14 84 5Z')+
      path('M-72-5-44-30-23-28-51-3-37 22ZM18-1 27-37 51-16 31-20Z',haze)+
      line('M-101-39Q-43-125 62-79',paper,4),-17);
    return path('M0 0H600V600H0Z','url(#deep)')+
      '<g opacity=".21">'+path('M193 0-39 339 271 0ZM307 0 69 600 376 0ZM385 0 340 380 458 0ZM500 0 578 370 539 0Z',paper)+'</g>'+
      repeat(11,i=>line(`M${(i*103)%650-75} ${27+i*41%51}q42 10 99-2`,paper,i%3+1))+
      coral(38,354,1.26,mid)+grass(560,493,1.42,haze)+
      path('M0 370Q171 359 240 471T600 365V600H0Z',ink)+
      path('M91 600Q235 466 379 495T600 438V600H0Z',haze)+
      grass(140,591,.8,mid)+grass(55,512,1.27,haze)+coral(544,547,1.16,red)+
      actor('fish',fish(94,113,1.15,red)+fish(150,70,.65,gold)+fish(51,67,.43,gold)+
        fish(442,438,.74,gold)+fish(393,466,.56,paper))+
      actor('turtle',turtle)+
      repeat(20,i=>group([484,75,348][i%3]+(i*29)%52,[(i*19)%112+57,(i*37)%180+188,(i*59)%85+477][i%3],1,ring(2+i%7,paper,2)))+
      coral(72,591,1.23,red)+coral(170,603,.72,gold)+grass(520,604,.79,mid)+
      path('M0 560 73 539 128 575 180 573 260 600H0ZM380 600 456 551 495 569 600 499V600Z')+
      path('M0 578 73 539 126 573 68 557ZM421 594 456 551 490 569 465 566ZM492 581 600 499V541Z',cut);
  }

  function phoenix(){
    const plume=(x:number,y:number,s:number,deg:number)=>group(x,y,s,
      path('M0 0C-47 59 42 85-9 166Q-20 185 1 230Q48 171 23 113Q-7 50 0 0Z',red)+
      path('M-2 4Q-16 44 15 109Q49 172 2 220Q21 182 5 118Q-17 56-2 4Z',gold)+
      path('M2 210Q-17 180 9 144Q29 178 2 210Z')+ray(6,180,1,gold),deg);
    const wing=path('M0 0C-161 36-217-106-232-225Q-185-158-104-151Q-24-138 0-12Z',red)+
      repeat(8,i=>group(-9-i*9,-8+i*2,1-i*.032,
        path('M-3-9Q-161-79-225-210Q-214-123-128-75Q-70-34-3-9Z',i%2?red:gold)+
        line('M-19-21Q-156-81-221-202',ink,2),-i*9.6))+
      path('M0 8Q-119-12-152-129Q-142-70-69-105Q-14-102 0 8Z',red)+
      path('M-10-3Q-103-32-124-94Q-62-49-25-67Z',gold)+
      path('M0 8Q-77-13-103-65Q-45-27-14-44Z')+
      path('M-40-91Q-82-157-193-163Q-111-144-87-92Q-81-132-40-91Z',gold)+
      line('M-63-103Q-91-171-187-166',ink,3)+
      repeat(4,i=>group(-31-i*23,-62-i*5,.7,ray(0,0,1),-45));
    const bird=group(300,286,1,
      repeat(7,i=>plume(0,28,1.16-i%3*.11,(i-3)*16))+
      '<g transform="scale(.88 1)">'+group(-5,-10,1,actor('wing',wing))+
        '<g transform="scale(-1 1)">'+group(-5,-10,1,actor('wing',wing))+'</g></g>'+
      path('M0 102Q-92 22-24-48Q2-79-28-119Q-48-163 7-167L58-150 15-139Q1-121 28-78Q77 8 0 102Z',gold)+
      path('M1 78Q-77 17-8-58Q9-82-14-113Q-25-143 12-152L58-150 15-139Q-1-119 27-75Q57-19 1 78Z',red)+
      line('M-20-156Q-68-180-56-213M-19-152Q-71-148-80-191M-10-161Q-39-200-19-223',gold,5)+
      dot(-56,-213,7)+dot(-80,-191,6)+dot(-19,-223,8)+
      path('M-17-151 18-156 58-150 21-147 1-138Z')+dot(6,-150,5)+
      path('M0 70Q-43 15-8-15Q-17 9 2 28Q24-6 10-56Q53 0 0 70Z',gold)+ray(1,2,1.3)+
      line('M-26 54 0 99 24 56',ink,4));
    return stars(570)+group(300,205,1,ring(134,haze,2)+ring(125,gold,5)+dot(0,0,113,mid)+
      repeat(24,i=>group(0,0,1,line('M0-123V-109',gold,4),i*15)))+
      path('M0 342 78 434 108 423 197 506 465 469 554 366 600 352V600H0Z',mid)+
      path('M0 422 106 531 167 497 258 578 420 528 487 480 506 492 600 404V600H0Z')+
      path('M0 451 112 543 78 533 0 496ZM600 432 539 507 551 482 488 548Z',cut)+
      actor('firebird',bird)+
      actor('sparks',repeat(21,i=>ray(29+i*131%543,333+i*89%247,.46+i%4*.23,i%2?gold:paper)))+
      repeat(2,i=>group(i*600,589,1,
        '<g transform="scale('+(i?-1:1)+' 1)">'+
        path('M0 0V-109Q12-48 50-35Q36-47 33-71Q89-7 146-10L237 0Z',red)+
        path('M0-74Q43-24 72-21Q57-25 47-45Q80-16 139-8H0Z',gold)+'</g>'));
  }
  const sky=index===0||index===5?ink:index===2?haze:mid;
  const scene=[fair,strait,festival,port,reef,phoenix][index];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="1200" height="1200">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stop-color="${sky}"/><stop offset=".42" stop-color="${index===2?paper:index===5?mid:haze}"/>
        <stop offset=".78" stop-color="${index===5?ink:index===1||index===2?paper:gold}"/>
      </linearGradient>
      <linearGradient id="deep" x2=".2" y2="1">
        <stop stop-color="${paper}"/><stop offset=".18" stop-color="${haze}"/>
        <stop offset=".54" stop-color="${mid}"/><stop offset="1" stop-color="${ink}"/>
      </linearGradient>
      <pattern id="cut" width="7" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        ${line('M2 0V8',paper,1.5)}
      </pattern>
      <pattern id="grain" width="67" height="61" patternUnits="userSpaceOnUse">
        ${path('M3 23l11-2-9 4ZM27 8l9 2-10-1ZM52 42l12-2-15 4ZM8 47l7 1-7 1ZM45 24l7-3-5 4Z',paper)}
        ${dot(19,35,1)}${dot(53,9,1.4)}${dot(33,54,1)}
      </pattern>
    </defs>
    ${path('M0 0H600V600H0Z','url(#sky)')}${scene()}
    <path fill="url(#grain)" opacity=".22" d="M0 0H600V600H0Z"/>
    ${line('M12 12H588V588H12Z',paper,3)}
  </svg>`;
}
