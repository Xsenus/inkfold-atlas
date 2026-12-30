"""Win all 18 prints, inspect the moving parts at fixed times and verify pause/return."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from smoke_engravings import MINIMUM, ORIGIN

RUN = r"""async ({still,minimum})=>{
  const el=id=>document.getElementById(id);
  const expect=(ok,label)=>{if(!ok)throw Error(label+' at '+el('folio-title').textContent)};
  const click=id=>{
    const btn=el(id);
    expect(btn&&!btn.disabled&&btn.getClientRects().length,'missing '+id);
    btn.click();
  };
  const art=()=>el('live-image').shadowRoot;
  const store=()=>JSON.stringify([Object.entries(localStorage).sort(),Object.entries(sessionStorage).sort()]);
  const frame=ms=>{
    const input=el('live-track');
    input.value=ms;
    input.dispatchEvent(new Event('input'));
  };
  const fingerprints=nodes=>nodes.map(n=>n.getAttribute('transform')+' '+n.getAttribute('opacity'));
  const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const stats=[];
  if(still==='game'){click('mix-open');click('still');click('preferences-close')}
  click('folio-open');
  expect(el('live-gallery').hidden,'empty collection');
  click('engraving-01');
  for(const [index,count] of minimum.entries()){
    for(let i=0;i<count;i++){
      click('folio-hint');
      click(document.querySelector('.rail button.guided').id);
    }
    expect(!el('folio-next').hidden,'win');
    const saved=store(),name=el('folio-title').textContent;
    click('live-open');
    expect(el('live-name').textContent===name,'wrong picture');
    expect(el('live-play').hidden===!!still,'motion preference');
    expect(el('live-count').textContent===(index+1)+' из '+(index+1),'unlocked');
    expect(el('live-next').disabled===(index===0),'single print');
    const actors=[...art().querySelectorAll('[data-actor]')];
    expect(actors.length>=2,'missing parts');
    if(index===0){
      // A frame timestamp may predate play() while Chrome finishes the previous frame.
      // Check two frames after opening, with a deadline even if no more frames arrive.
      const opened = performance.now();
      await new Promise((resolve,reject)=>{
        let id, fresh=0;
        const timer=setTimeout(()=>{
          cancelAnimationFrame(id);
          reject(Error('No fresh frames for '+name));
        },2000);
        const check=timestamp=>{
          if(timestamp>opened+1 && ++fresh===2){
            clearTimeout(timer);
            resolve();
          }else id=requestAnimationFrame(check);
        };
        id=requestAnimationFrame(check);
      });
      expect((+el('live-track').value===0)===!!still,'autoplay');
      dispatchEvent(new Event('xsen-channel-pause'));
      const now=el('live-track').value;
      await wait();
      expect(el('live-track').value===now,'playback during pause');
    }
    frame(0);
    const start=fingerprints(actors);
    const seen=new Set();
    for(const ms of [400,1200,2400,3200,4600,5600,6400]){
      frame(ms);
      fingerprints(actors).forEach((f,i)=>{
        expect(!/NaN|Infinity/.test(f),'nonfinite pose');
        if(f!==start[i])seen.add(i);
      });
      for(const cabin of art().querySelectorAll('[data-actor=cabin]')){
        const m=cabin.getCTM();
        expect(Math.abs(m.b)<1e-5&&Math.abs(m.c)<1e-5&&m.a>0&&m.d>0,'tilting cabin');
      }
    }
    if(index===12)expect(art().querySelectorAll('[data-actor=cabin]').length===16,'cabin count');
    if(index===17)expect(art().querySelectorAll('[data-actor=wing]').length===2,'wing count');
    expect(actors.length===seen.size,'static actor '+name);
    frame(0);
    expect(JSON.stringify(start)===JSON.stringify(fingerprints(actors)),'rewind');
    expect(el('folio').scrollWidth<=el('folio').clientWidth+1,'horizontal overflow');
    click('live-return');
    expect(store()===saved&&el('folio-title').textContent===name,'proof changed while viewing');
    expect(!art().childElementCount&&document.activeElement===el('live-open'),'cleanup');
    stats.push([name,actors.length]);
    click('folio-next');
  }
  const saved=store();
  click('live-gallery');
  click('live-next');
  expect(el('live-count').textContent==='1 из 18','next wrap');
  click('live-prev');
  expect(el('live-count').textContent==='18 из 18','prev wrap');
  click('live-return');
  expect(store()===saved&&document.activeElement===el('live-gallery'),'collection changed');
  return stats;
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    dist = args.dist.resolve()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel)
        for width, still in [(320, 'system'), (390, 'game'), (1280, '')]:
            page = browser.new_page(viewport={'width': width, 'height': 750}, offline=True,
                                    reduced_motion='reduce' if still == 'system' else 'no-preference')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route(ORIGIN+'**', lambda r: r.fulfill(path=dist/(urlsplit(r.request.url).path[1:] or 'index.html')))
            page.goto(ORIGIN)
            page.locator('#p-stamp').wait_for()
            stats = page.evaluate(RUN, {'still': still, 'minimum': MINIMUM})
            assert len(stats) == len(MINIMUM) == 18 and not errors, errors
            print(width, still or 'motion', len(stats), 'prints,', sum(n for _, n in stats),
                  'actors, 8 poses, pause, rewind, gallery passed')
            page.close()
        browser.close()


if __name__ == '__main__':
    main()
