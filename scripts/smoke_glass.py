"""Solve 24 windows using visible hints. Inspect each movement at rest in Chromium."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
ORIGIN='http://localhost/'
SOLVE=r"""({first,count,motion})=>{
  const get=id=>document.getElementById(id);
  const all=s=>[...document.querySelectorAll(s)];
  const click=id=>{
    const b=get(id);
    if(!b||b.disabled||!b.getClientRects().length)throw Error(id+' unavailable');
    b.click();
  };
  let spins=0;
  function check(condition,why){
    if(!condition)throw Error(get('glass-id').textContent+' '+why);
  }
  function settle(){
    for(const a of get('rose').getAnimations({subtree:true}))a.finish();
    const svg=get('rose').querySelector('svg');
    const centre=svg.getBoundingClientRect();
    const x=centre.left+centre.width/2,y=centre.top+centre.height/2;
    const bands=all('#rose .rose-track');
    check(bands.length>=2&&bands.length<=4,'ring count');
    bands.forEach((b,j)=>{
      const label=b.querySelector('.rose-marker circle');
      const xy=new DOMPoint().matrixTransform(label.getScreenCTM());
      const r=Math.hypot(xy.x-x,xy.y-y)*468/centre.width;
      check(Math.abs(r-(49+159*(j+.5)/bands.length))<.15,'off-axis ring '+(j+1));
      const home=Math.abs(xy.x-x)<.15&&xy.y<y;
      check(b.classList.contains('aligned')===home,'alignment');
      check(b.querySelector('text').textContent===String(j+1),'number');
      const m=b.querySelector('text').getScreenCTM();
      check(Math.abs(m.b)<.001&&m.a>0,'rotated number');
    });
    for(const el of [get('glass'),get('glass-play'),get('glass-choice')])
      check(el.scrollWidth<=el.clientWidth+1,'overflow '+el.id);
  }
  for(let index=first;index<first+count;index++){
    check(get('glass-id').textContent==='Витраж '+String(index).padStart(2,'0'),'navigation');
    settle();
    let n=0;
    while(get('glass-next').hidden){
      click('glass-hint');
      const turn=document.querySelector('#glass .guided');
      check(turn&&['glass-left','glass-right'].includes(turn.id),'hint');
      const id=document.querySelector('#glass-choice [aria-pressed=true]').id;
      click(turn.id);
      check(++n<=12,'excess moves');
      const ring=all('#rose .rose-track')[Number(id.split('-')[1])-1];
      check(!!ring.getAnimations().length===motion,'turn animation');
      check(!!ring.querySelector('text').getAnimations().length===motion,'text animation');
      if(!get('glass-next').hidden)
        check(!!document.querySelector('#rose .rose-flash').getAnimations().length===motion,'illumination');
      settle();
    }
    check(get('glass-result').textContent.startsWith('★'),'nonoptimal');
    check(all('#rose .rose-track:not(.aligned)').length===0,'unfinished');
    check(get('glass-tally').textContent===index+' / 24','score');
    check(document.activeElement===get('glass-next'),'win focus');
    spins+=n;
    if(index<24)click('glass-next');
  }
  return spins;
}"""

def run(browser,root,w,h,animated):
    page=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500,
        reduced_motion='no-preference' if animated else 'reduce',service_workers='block')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def serve(route):
        url=route.request.url
        if url.startswith(ORIGIN):
            return route.fulfill(path=root/(urlsplit(url).path[1:] or 'index.html'))
        errors.append(url)
        route.abort()
    page.route('**/*',serve)
    page.goto(ORIGIN)
    page.locator('#press').click()
    snapshot=lambda:page.evaluate("['primary','backup'].map(k=>localStorage.getItem('inkfold.v1.'+k))")
    old=snapshot()
    assert old[0]
    page.locator('#glass-open').click()
    page.locator('#rose-1').click()
    total=0
    for i in range(1,25,6):
        total+=page.evaluate(SOLVE,dict(first=i,count=6,motion=animated))
        page.reload()
        expect(page.locator('#glass')).to_be_visible()
        expect(page.locator('#glass-tally')).to_have_text(f'{i+5} / 24')
    assert total==153,total
    page.locator('#glass-next').click()
    expect(page.locator('#glass-list')).to_be_visible()
    for num in reversed(range(4)):
        expect(page.locator('#glass-cards .lit')).to_have_count(6)
        assert all('★' in name for name in page.locator('#glass-cards small').all_inner_texts())
        page.evaluate('Promise.all([...document.querySelectorAll("#glass-cards img")].map(i=>i.decode()))')
        if num:page.locator('#glass-prev').click()
    page.locator('#glass-close').click()
    expect(page.locator('#next')).to_be_visible()
    assert old==snapshot() and not errors,errors
    print(w,'motion' if animated else 'reduced','24 windows, 153 turns, centred markers, shortest paths, reload and campaign passed',flush=True)
    page.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,default=ROOT/'dist')
    parser.add_argument('--channel',default='chromium')
    args=parser.parse_args()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel=args.channel)
        print(b.version)
        for w,h,animated in [(320,568,False),(1280,900,True)]:
            run(b,args.dist.resolve(),w,h,animated)
        b.close()
