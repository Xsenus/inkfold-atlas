import {inks, type Cell} from './core.js';

// Each proof gets one tiny SVG. The same frame is used for the plate selector
// and the album, so unstamped margins are never cropped away.
export function miniature(n: number, cells: readonly Cell[]) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + 10*n + ' ' + 10*n);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('miniature');
  const paths = new Map<Cell, string>();
  cells.forEach((c, i) => {
    const shape = 'M' + (i%n*10+.4) + ' ' + (Math.floor(i/n)*10+.4) + 'h9.2v9.2h-9.2Z';
    paths.set(c, (paths.get(c) ?? '') + shape);
  });
  for (const [c, d] of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.classList.add(inks[c].cls);
    svg.append(path);
  }
  return svg;
}

export function describeSheet(title:string,data:Cell[],n:number){
  const rows=Array.from({length:n},(_,i)=>
    'Строка '+(i+1)+': '+data.slice(i*n,(i+1)*n).map(c=>inks[c].label).join(', '));
  return title+'. '+rows.join('. ');
}

export function grid(title: string, data: Cell[], n: number) {
  const g = document.createElement('div');
  g.className = 'grid';
  g.style.setProperty('--n', String(n));
  g.setAttribute('role', 'img');
  g.setAttribute('aria-label',describeSheet(title,data,n));
  for (const c of data) {
    const u = document.createElement('span');
    u.className = 'cell ' + inks[c].cls;
    u.textContent = inks[c].symbol;
    u.setAttribute('aria-hidden', 'true');
    g.append(u);
  }
  return g;
}

export function workshopMotion(sheet: HTMLElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Set<Animation>();
  const coats=new Set<HTMLElement>();
  let still=false;

  function cancel() {
    for (const a of active) a.cancel();
    active.clear();
    for(const coat of coats)coat.remove();
    coats.clear();
  }
  function run(el: Element | null, frames: Keyframe[], duration: number, delay = 0, easing='ease-out') {
    if (still || motion.matches || !el?.animate || document.hidden) return;
    const a = el.animate(frames, {duration, delay, fill:'backwards', easing});
    active.add(a);
    a.onfinish = a.oncancel = () => active.delete(a);
    return a;
  }
  motion.addEventListener?.('change', cancel);
  document.addEventListener('visibilitychange', cancel);
  window.addEventListener('pagehide', cancel);
  window.addEventListener('xsen-channel-pause', cancel);
  return {
    cancel,
    enabled:()=>!still&&!motion.matches&&!document.hidden,
    reduce(value:boolean){
      still=value;
      document.body.classList.toggle('still',value);
      if(still)cancel();
    },
    // Each ring is already at its destination. A short recoil settles the
    // linked gears together even at the seam between the last sector and zero.
    spin(track:Element,from:number,to:number){
      run(track,[
        {transform:'rotate('+from+'deg)'},
        {transform:'rotate('+(to+.035*(to-from))+'deg)',offset:.78},
        {transform:'rotate('+to+'deg)'}
      ],280,0,'cubic-bezier(.21,.78,.47,1)');
    },
    // Shadows settle as individual paper shutters. Leave the painted scene
    // underneath each keyframe, so pause or reduced motion can cancel safely.
    project(board:HTMLElement,changed:number,won:boolean){
      cancel();
      for(let i=0;i<25;i++){
        if(!(changed&(1<<i)))continue;
        run(board.children[i],[
          {transform:'scaleY(.12)',opacity:.35},
          {transform:'scaleY(1.06)',offset:.74},
          {transform:'none',opacity:1}
        ],173,10*(i%5)+6*Math.floor(i/5));
      }
      for(const side of ['west','east']){
        const direction=side==='west'?1:-1;
        run(document.getElementById('shadow-'+side),[0,1,-.43,.16,0].map(v=>({
          transform:'rotate('+(v*direction*(won?11:5))+'deg)'
        })),won?1000:530,0,'ease-in-out');
      }
      if(!won)return;
      run(document.getElementById('shadow-bird'),[
        {transform:'translate(-114px,22px) rotate(-9deg)',opacity:0},
        {transform:'translate(-62px,-6px) rotate(4deg)',opacity:1,offset:.42},
        {transform:'none'}
      ],1120,55);
      run(document.getElementById('shadow-wing'),[1,-.7,1,-.5,1,-.2,1].map(y=>({
        transform:'scaleY('+y+')'
      })),1060,60,'ease-in-out');
      run(document.getElementById('shadow-twinkle'),[
        {opacity:.3},{opacity:1},{opacity:.5},{opacity:1}
      ],930);
      run(document.getElementById('shadow-line'),[
        {opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}
      ],360,160);
    },
    illuminate(board:HTMLElement){
      run(board.querySelector('.rose-flash'),[
        {opacity:0,transform:'scale(.1)'},{opacity:.58,offset:.36},
        {opacity:.16,transform:'scale(1)',offset:.72},{opacity:0,transform:'scale(1)'}
      ],760,180);
      run(board,[{filter:'brightness(1)'},{filter:'brightness(1.32)',offset:.48},{filter:'brightness(1)'}],850,170);
    },
    unfold(cards:HTMLElement[]){
      cancel();
      cards.forEach((b,i)=>run(b,[
        {opacity:.15,transform:'translateY(12px) rotate(-1deg)'},{opacity:1,transform:'none'}
      ],210,22*i));
    },
    poster(print:HTMLElement,opening:boolean,back:boolean){
      cancel();
      if(opening)run(print,[
        {clipPath:'inset(0 0 94% 0)',transform:'translateY(-7px)'},
        {clipPath:'inset(0)',transform:'translateY(4px)',offset:.85},
        {clipPath:'inset(0)',transform:'none'}
      ],520);
      else run(print,[
        {opacity:.4,transform:'perspective(720px) rotateY('+(back?'-':'')+'17deg) translateX('+(back?'-':'')+'8%)'},
        {opacity:1,transform:'none'}
      ],215);
    },
    hang(board:HTMLElement){
      cancel();
      run(board,[{opacity:.5,transform:'scale(.98)'},{opacity:1,transform:'none'}],195);
    },
    returnStrip(tiles:HTMLElement[],from:string){
      for(const tile of tiles)run(tile,[{transform:from},{transform:'none'}],138);
    },
    slide(board:HTMLElement,tiles:HTMLElement[],x:number,y:number,complete:boolean,progress=0){
      cancel();
      // State already reflects the destination. The wrapped piece carries a
      // copy on its far edge, moving out exactly as its twin moves in.
      const remaining=100*(1-progress);
      const from='translate('+(-remaining*x)+'%,'+(-remaining*y)+'%)';
      for(const tile of tiles)run(tile,[
        {transform:from},{transform:'translate('+x+'%,'+y+'%)',offset:.88},{transform:'none'}
      ],240);
      if(complete)run(board,[
        {transform:'none'},{transform:'scale(.977)',offset:.36},{transform:'scale(1.006)',offset:.76},{transform:'none'}
      ],320,240);
    },
    light(lit:boolean){
      cancel();
      run(document.querySelector('#light-switch svg'),[
        {transform:'rotate(-12deg)'},{transform:'rotate(7deg)'},{transform:'none'}
      ],215);
      if(!lit)return;
      run(document.getElementById('light-report'),[
        {opacity:.2,transform:'translateY(-4px)'},{opacity:1,transform:'none'}
      ],190);
      run(sheet,[
        {filter:'brightness(.92)'},{filter:'brightness(1.15)',offset:.42},{filter:'none'}
      ],365);
    },
    map(opening:boolean){
      cancel();
      if(opening){
        run(document.querySelector('.cartography'),[
          {clipPath:'inset(0 40% 0 40%)'},{clipPath:'inset(0)'}
        ],265);
        if(document.getElementById('route-map')?.classList.contains('islands')){
          run(document.getElementById('island-needle'),[
            {transform:'rotate(-53deg)'},{transform:'rotate(40deg)',offset:.54},
            {transform:'rotate(17deg)',offset:.8},{transform:'rotate(24deg)'}
          ],770,180);
          run(document.getElementById('island-boat'),[
            {transform:'translate(-40px,-2px)'},{transform:'translate(-17px,3px)'},{transform:'none'}
          ],1080,120);
          run(document.getElementById('beacon-ray'),[
            {transform:'rotate(-21deg)',opacity:.1},{transform:'rotate(10deg)',opacity:1,offset:.61},
            {transform:'rotate(0)',opacity:1}
          ],1250,145);
        }
        document.querySelectorAll('#pins button:not([hidden])').forEach((b,i)=>run(b,[
          {scale:.65,opacity:0},{scale:1.09,opacity:1,offset:.7},{scale:1}
        ],185,148+28*i));
      }
      run(document.getElementById('stops'),[
        {transform:'translateY(6px)',opacity:.7},{transform:'none',opacity:1}
      ],170);
    },
    exchange(front:HTMLElement,back:HTMLElement,dy:number,changed:Element[],badge:Element|null,dragged=0){
      cancel();
      // Both leaves have their final slots already. Continue from the drag
      // position and slide one edge behind its neighbour as they cross.
      run(front,[
        {transform:'translateY('+(dy+dragged)+'px)',zIndex:3},
        {transform:'translate(2%, '+((dy+dragged)*.4)+'px) rotate(1deg)',zIndex:3,offset:.44},
        {transform:'none',zIndex:3}
      ],245);
      run(back,[{transform:'translateY('+(-dy)+'px)'},{transform:'translate(-2%, '+(-dy*.4)+'px) scale(.968)',offset:.44},
        {transform:'none'}],245);
      for(const cell of changed)run(cell,[{transform:'scale(.76)',opacity:.48},
        {transform:'scale(1.04)',opacity:1,offset:.74},{transform:'none'}],248,34);
      if(badge){
        run(badge,[{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],280,200);
        run(document.getElementById('binding-ribbon'),[
          {clipPath:'inset(0 0 100%)'},{clipPath:'inset(0)',offset:.68},
          {transform:'scaleY(1.1)',offset:.8},{transform:'none'}
        ],350,195);
      }
    },
    post(action:'strike'|'seal'|'page'|'lift'|'tear'){
      cancel();
      const paper=document.getElementById('post-paper');
      if(action==='tear'){
        run(paper,[
          {clipPath:'polygon(0 0,100% 0,100% 100%,0 100%)',transform:'rotate(-2deg)'},
          {clipPath:'polygon(0 4%,100% 0,100% 100%,0 100%)',transform:'rotate(.6deg) translateY(-2%)',offset:.34},
          {clipPath:'polygon(0 0,100% 4%,100% 100%,0 100%)',transform:'rotate(-3.2deg) translateY(-1%)',offset:.74},
          {clipPath:'polygon(0 0,100% 0,100% 100%,0 100%)',transform:'rotate(-2deg)'}
        ],360,0,'linear');
        return;
      }
      if(action==='page'||action==='strike'){
        run(paper,[
          {transform:'translate(-12%,7%) rotate(-9deg)',opacity:.2},
          {transform:'translate(1%,0) rotate(-1deg)',offset:.76,opacity:1},
          {transform:'rotate(-2deg)'}
        ],255);
      }
      if(action==='strike'||action==='seal'){
        // The ink appears at impact. Cancelling leaves the final print in place.
        const contact=action==='strike'?320:65;
        run(document.getElementById('post-ink'),[
          {transform:'scale(1.07)',opacity:0},{transform:'scale(.97)',opacity:.95,offset:.2},
          {transform:'none',opacity:1}
        ],150,contact);
        run(document.getElementById('post-board'),[
          {transform:'translateY(0)'},{transform:'translateY(2px)',offset:.19},{transform:'translateY(0)'}
        ],125,contact);
      }else if(action==='lift'){
        run(paper,[{transform:'rotate(-2deg) translateY(1%)'},{transform:'rotate(-2deg)'}],105);
      }
    },
    register(proof:HTMLElement){
      cancel();
      run(proof,[{transform:'scale(1.045)',opacity:.64},{transform:'scale(.993)',offset:.7},{transform:'none',opacity:1}],138);
      for(const cell of proof.querySelectorAll('.new-ink')){
        run(cell,[{opacity:.5},{opacity:1}],99,32);
      }
    },
    pose(plate: HTMLElement, degrees: number) {
      cancel();
      run(plate.querySelector('.miniature'), [
        {transform: degrees ? 'rotate('+(-degrees)+'deg)' : 'translateY(3px) scale(.94)'},
        {transform:'none'}
      ], degrees ? 145 : 110);
      if(degrees){
        // Land the new detent on the same beat as the spring in the ratchet.
        run(document.querySelector('#angles button[aria-pressed=true] .miniature'),[
          {transform:'translateY(-3px)'},{transform:'translateY(1px)',offset:94/145},{transform:'none'}
        ],145);
      }
      for (const spot of sheet.querySelectorAll('.preview'))
        run(spot, [{opacity:.6}, {opacity:1}], 110);
    },
    print(indices: number[], success: boolean, previous: readonly Cell[], manual=false) {
      cancel();
      // Only inked cells develop. Layout, save and keyboard focus are already final.
      if(manual){
        run(sheet,[{transform:'translateY(1px)'},{transform:'none'}],140);
        for(const index of indices)run(sheet.querySelector('.grid')!.children[index],
          [{boxShadow:'inset 0 -3px 10px #ffe0a050'},{boxShadow:'none'}],190);
      }else run(sheet, [
        {transform:'none'}, {offset:.6, transform:'translateY(3px) scale(.975)'},
        {offset:.92, transform:'translateY(-1px) scale(1.005)'}, {transform:'none'}
      ], 265);
      if(!manual){
        // Match the lever contact to the press sample at 160 ms.
        run(document.getElementById('press-head'),[
          {transform:'none'},{transform:'translateY(5px)',offset:.5},
          {transform:'translateY(5px)',offset:.61},{transform:'none'}
        ],320,0,'linear');
        run(document.getElementById('press-spindle'),[
          {transform:'scaleX(1)'},{transform:'scaleX(.09)',offset:.24},
          {transform:'scaleX(1)',offset:.5},{transform:'scaleX(.09)',offset:.8},{transform:'scaleX(1)'}
        ],320,0,'linear');
      }
      const pass=!manual&&run(sheet.querySelector('.brayer'), [
        {transform:'translateY(0)',opacity:0}, {opacity:1,offset:.09},
        {opacity:1,offset:.91}, {transform:'translateY(900%)',opacity:0}
      ],240,40,'linear');
      // Wipe off the previous ink under the roller. Only the new mark is
      // part of the grid text. Turning off motion removes all masks at once.
      if(pass){
        const grid=sheet.querySelector('.grid')!,n=Math.sqrt(grid.children.length);
        for (const index of indices) {
          const cell=grid.children[index],ink=inks[previous[index]];
          const coat=document.createElement('span');
          coat.className='old-coat '+ink.cls;
          coat.dataset.mark=ink.symbol;
          cell.append(coat);
          coats.add(coat);
          const delay=40+Math.floor(index/n)*240/n;
          const wipe=run(coat,[{clipPath:'inset(0)'},{clipPath:'inset(100% 0 0 0)'}],240/n,delay,'linear');
          const discard=()=>{coat.remove();coats.delete(coat)};
          wipe?.addEventListener('finish',discard,{once:true});
          wipe?.addEventListener('cancel',discard,{once:true});
          run(cell,[{boxShadow:'inset 0 0 0 0 transparent'},
            {boxShadow:'inset 0 2px 9px #ffebae88',offset:.35},
            {boxShadow:'inset 0 0 0 0 transparent'}],150,delay);
        }
      }
      run(document.getElementById('accuracy'),[
        {color:'#ffdf89'},{color:'#fffaea'}
      ],395,100);
      if (success) {
        run(document.getElementById('post-proof'),[
          {transform:'translateY(-9px) rotate(11deg)',opacity:0},
          {transform:'translateY(2px) rotate(-8deg)',opacity:1,offset:.71},
          {transform:'rotate(-4deg)'}
        ],285,280);
        // One short illustration in the visible panorama. No ambient render loop.
        const scene=document.body.dataset.edition;
        if(scene==='0'||scene==='5')run(document.querySelector(scene==='0'?'.town .minute-hand':'.depot .minute-hand'),[
          {transform:'rotate(-60deg)'},{transform:'rotate(5deg)',offset:.83},{transform:'none'}
        ],485,265);
        if(scene==='1')run(document.querySelector('.pollen'),[
          {transform:'translate(-8px,18px)',opacity:0},{transform:'translate(5px,9px)',opacity:1,offset:.55},{transform:'none'}
        ],970,220);
        if(scene==='2')run(document.querySelector('.star-trail'),[
          {strokeDasharray:'1 1',strokeDashoffset:'1',opacity:1},
          {strokeDasharray:'1 1',strokeDashoffset:'0',opacity:.65}
        ],840,235);
        if(scene==='3')run(document.querySelector('.reflections'),[
          {transform:'translateX(-7px)',opacity:.7},{transform:'translateX(5px)',opacity:1},
          {transform:'translateX(-3px)',opacity:.68},{transform:'none',opacity:1}
        ],1210,180);
        if(scene==='4')run(document.querySelector('.snowdrift'),[
          {transform:'translate(11px,-25px)',opacity:0},{transform:'translate(-4px,-14px)',opacity:.92},{transform:'none'}
        ],1320,220);
        if(scene==='0')run(document.querySelector('.aerostat'),[
          {transform:'translate(0,14px)'},{transform:'translate(2px,-3px)',offset:.77},{transform:'none'}
        ],1010,135);
        if(scene==='1')run(document.querySelector('.butterflies'),[
          {transform:'translateY(12px)',opacity:.2},{transform:'translate(-3px,-4px)',opacity:1,offset:.56},{transform:'none'}
        ],890,180);
        if(scene==='0')run(document.querySelector('.streetcar'),[
          {transform:'translateX(-42px)'},{transform:'translateX(0)'}
        ],860,200);
        if(scene==='1')run(document.querySelector('.petals'),[
          {transform:'none'},{transform:'skewX(8deg)',offset:.3},{transform:'skewX(-3deg)',offset:.68},{transform:'none'}
        ],670,215);
        if(scene==='3'){
          run(document.querySelector('.sailboat'),[
            {transform:'translate(-67px,1px)'},{transform:'translate(-32px,-2px)',offset:.4},
            {transform:'translate(-10px,1px)',offset:.7},{transform:'none'}
          ],1300,165);
          run(document.querySelector('.beacon'),[
            {opacity:.15,transform:'scaleY(.1)'},{opacity:.94,transform:'scaleY(1.3)',offset:.7},{opacity:.65,transform:'none'}
          ],880,215);
        }
        if(scene==='4')run(document.querySelector('.cable-car'),[
          {transform:'translate(96px,16px)'},{transform:'translate(-3px,-.5px)',offset:.88},{transform:'none'}
        ],1430,150,'cubic-bezier(.3,.24,.33,1)');
        if(scene==='5'){
          // One revolution over 2πr. All three crankpins follow the same
          // phase so the connecting rod stays parallel to the rail.
          const travel=2*Math.PI*13.5;
          const roll=(el:Element|null,frames:Keyframe[])=>run(el,frames,1290,150,'cubic-bezier(.22,.48,.36,1)');
          roll(document.querySelector('.locomotive'),[{transform:'translateX(-'+travel+'px)'},{transform:'none'}]);
          for(const wheel of document.querySelectorAll('.driver,.idler')){
            const angle=wheel.classList.contains('driver')?360:480;
            roll(wheel,[{transform:'rotate(-'+angle+'deg)'},{transform:'rotate(0deg)'}]);
          }
          roll(document.querySelector('.coupler'),Array.from({length:17},(_,i)=>{
            const a=i*Math.PI/8;
            return {transform:'translate('+(-5*Math.sin(a))+'px,'+(5*Math.cos(a)-5)+'px)'};
          }));
          run(document.querySelector('.steam'),[
            {opacity:0,transform:'scale(.4)'},{opacity:1,transform:'scale(1.08)',offset:.78},{transform:'none'}
          ],1280,150);
        }
        if(scene==='2')document.querySelectorAll('.glints use').forEach((star,i)=>
          run(star,[{opacity:1},{opacity:.12},{opacity:1}],415,195+i*100));
      }
      if(success)run(document.querySelector('#medal:not([hidden]) #medal-glint'),[
        {opacity:0,transform:'scale(.2)'},{opacity:1,transform:'scale(1.6)',offset:.45},
        {opacity:1,transform:'none'}
      ],425,515);
      if(success)run(document.querySelector('#medal:not([hidden]) svg'),[
        {transform:'translateY(-12px) rotate(-20deg) scale(.6)',opacity:0},
        {transform:'translateY(2px) rotate(8deg)',opacity:1,offset:.65},
        {transform:'none'}
      ],325,310);
      if (success && document.getElementById('medal')?.hidden) run(document.getElementById('stamp'), [
        {transform:'rotate(-12deg) scale(1.32)', opacity:0},
        {transform:'rotate(-5deg) scale(.94)', opacity:1, offset:.65},
        {transform:'rotate(-5deg)'}
      ], 195, 245);
    },
    trace(mark:HTMLElement,detail:HTMLElement,open:boolean){
      cancel();
      if(open){
        run(mark,[{opacity:.5,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],205);
        for(const [i,row] of Array.from(detail.children).entries()){
          // Keep the moving rows inside the dialog at every width, including
          // during the stagger when a scrollbar could move the sheet.
          run(row,[{transform:'translateY(-4px) scale(.985)',opacity:.45},{transform:'none',opacity:1}],174,24*i);
        }
      }else{
        run(mark,[{transform:'scale(.94)'},{transform:'translateY(-1px)',offset:.62},{transform:'none'}],166);
        run(detail,[{opacity:.55,transform:'translateY(3px)'},{opacity:1,transform:'none'}],152);
      }
    },
    rewind(count:number){
      cancel();
      run(sheet,[
        {transform:'perspective(500px) rotateX(-11deg) translateY(-6px)',opacity:.72},
        {transform:'perspective(500px) rotateX(2deg) translateY(1px)',opacity:1,offset:.68},
        {transform:'none'}
      ],305+20*count);
      run(document.getElementById('redo'),[
        {transform:'translateY(-3px)',opacity:.5},{transform:'none',opacity:1}
      ],172,100);
    },
    compare() {
      cancel();
      const [target,proof]=document.querySelectorAll('#enlarged .grid');
      run(target,[{transform:'translateX(-6px)',opacity:.65},{transform:'none',opacity:1}],175);
      run(proof,[{transform:'translateX(6px)',opacity:.65},{transform:'none',opacity:1}],175);
    },
    layer(proof:HTMLElement,back:boolean){
      cancel();
      run(proof,[{transform:'translateY('+(back?'-':'')+'4px)',opacity:.6},{transform:'none',opacity:1}],140);
    },
    undo() {
      cancel();
      run(sheet, [{transform:'perspective(540px) rotateX(-7deg) translateY(-5px)'}, {transform:'none'}], 215);
    },
    page() {
      cancel();
      const scene=document.body.dataset.edition;
      if(scene==='0')run(document.querySelector('.flock'),[
        {transform:'translate(-62px,15px)',opacity:0},{opacity:1,offset:.4},
        {transform:'translate(-20px,-4px)',offset:.68},{transform:'none'}
      ],910);
      if(scene==='1')run(document.querySelector('.fronds'),[
        {transform:'skewX(-5deg)'},{transform:'skewX(3deg)',offset:.5},{transform:'none'}
      ],820);
      if(scene==='2')run(document.querySelector('.meteor'),[
        {transform:'translate(64px,-39px)',opacity:0},{opacity:1,offset:.3},
        {transform:'none',opacity:1}
      ],630);
      if(scene==='3')run(document.querySelector('.gulls'),[
        {transform:'translate(70px,16px)',opacity:0},{opacity:1,offset:.48},{transform:'none'}
      ],1060);
      if(scene==='4')run(document.querySelector('.ridge-cloud'),[
        {transform:'translateX(-36px)',opacity:.2},{transform:'none',opacity:1}
      ],1090);
      if(scene==='5')run(document.querySelector('.signal'),[
        {opacity:.1},{opacity:1,offset:.39},{opacity:.3,offset:.57},{opacity:1}
      ],710);
      run(document.querySelector('.comparison'), [
        {opacity:.6,clipPath:'inset(0 0 14% 0)'},{opacity:1,clipPath:'inset(0)'}
      ],215);
    }
  };
}
