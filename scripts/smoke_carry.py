"""Drive the actual plate handles with a mouse and Chrome touch input."""
import argparse
import base64
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

from smoke_hand_roll import PROBE, ORIGIN


def check(browser,args,width):
    touch=width<500
    page=browser.new_page(viewport={'width':width,'height':820 if touch else 940},
                          is_mobile=touch,has_touch=touch,
                          reduced_motion='reduce' if width==320 else 'no-preference')
    page.set_default_timeout(6500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.fulfill(path=args.dist.resolve()/(urlsplit(r.request.url).path[1:] or 'index.html'))
               if r.request.url.startswith(ORIGIN) else r.abort())
    page.add_init_script('('+PROBE+')()')
    page.add_init_script("""(()=>{
      window.trace=[];
      for(const type of ['pointerdown','pointerup','click','mousedown','mouseup','touchend'])document.addEventListener(type,e=>{
        trace.push([type,e.target.closest('button')?.id,e.clientY,scrollY,e.pointerId,Math.round(e.timeStamp)]);
        if(trace.length>10)trace.shift();
      },true);
    })()""")

    page.goto(ORIGIN)
    find=page.locator
    cdp=page.context.new_cdp_session(page)
    ghost,proof=find('#carried-plate'),find('#carry-proof')
    hint=find('#carry-note')

    def play(*ids):
        for key in ids:
            b=find('#'+key)
            try:
                if touch:
                    b.evaluate("b=>b.scrollIntoView({block:'center',behavior:'instant'})")
                    wait()
                    b.tap()
                else:
                    b.press('Enter')
                if key=='undo':
                    expect(find('#redo')).to_be_visible()
            except Exception:
                print(width,key,state()[2:],errors,page.evaluate('trace'),flush=True)
                raise

    def state():
        return page.evaluate("""()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),
          rollWrites.length,document.getElementById('counter').textContent,
          document.getElementById('inspect').textContent,document.querySelector('#sheet .grid').textContent,
          document.querySelector('.plate[aria-pressed=true]')?.id]""")

    def wait():
        page.evaluate("""async()=>{
          await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished));
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        }""")

    def position(name):
        page.evaluate("document.getElementById('workspace').scrollIntoView({block:'start',behavior:'instant'})")
        wait()
        def point(selector):
            box=find(selector).bounding_box()
            return box['x']+box['width']/2,box['y']+box['height']/2
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        return point('#p-'+name+' .miniature'),point('#sheet .grid'),point('#target .grid')

    def pointer(kind,xy=None):
        if touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,
                'touchPoints':[] if xy is None else [{'x':xy[0],'y':xy[1]}]})
        elif kind=='Start':
            page.mouse.move(*xy)
            page.mouse.down()
        elif kind=='Move':
            page.mouse.move(*xy)
        else:
            page.mouse.up()

    def picture(name):
        wait()
        assert page.evaluate("document.querySelector('#workspace').scrollWidth<=document.querySelector('#workspace').clientWidth+1")
        if not args.report:
            return
        filename=f'{name}-{width}'
        area=find('.bench' if name=='registration' else '#workspace')
        area.screenshot(path=args.report/(filename+'.png'))
        if args.thumbnails and width in (320,1280):
            data=area.screenshot(type='jpeg',quality=37)
            if len(data)<85000:
                encoded=base64.b64encode(data).decode('ascii')
                print('::group::Preview '+filename)
                for i in range(0,len(encoded),4000):
                    print('JPEG/'+filename+' '+encoded[i:i+4000])
                print('::endgroup::')

    play('sound','album-IA-0002')
    # A tap on the image remains a normal selection, even after a small wobble.
    start,drop,left=position('tower')
    pointer('Start',start)
    pointer('Move',(start[0]+2,start[1]-1))
    pointer('End')
    expect(find('#p-tower')).to_have_attribute('aria-pressed','true')
    play('p-square','light-switch')
    for stop in ('leave','escape','blur','pause','resize','lost','cancel','hide'):
        start,drop,left=position('tower')
        before=state()
        assert before[-1]=='p-square'
        pointer('Start',start)
        pointer('Move',(start[0],start[1]-28))
        expect(ghost).to_be_visible()
        if stop=='leave':
            page.wait_for_function('rollSounds.includes(109)')
        pointer('Move',drop)
        expect(proof).to_be_visible()
        expect(proof.locator('.new-ink')).to_have_count(3)
        expect(proof).to_have_attribute('aria-hidden','true')
        expect(hint).to_contain_text('Отпустите для печати')
        assert state()==before
        if stop=='leave':
            page.wait_for_function('rollSounds.includes(99)')
            pointer('Move',left)
            expect(proof).to_be_hidden()
            expect(ghost).to_be_visible()
        elif stop=='escape':
            page.keyboard.press('Escape')
        elif stop=='cancel' and touch:
            pointer('Cancel')
        elif stop=='lost':
            page.evaluate("""()=>{
              const b=document.querySelector('#p-tower');
              b.addEventListener('pointermove',e=>b.releasePointerCapture(e.pointerId),{once:true});
            }""")
            pointer('Move',(drop[0]+12,drop[1]+12))
            pointer('Move',(drop[0]-12,drop[1]-12))
        else:
            event={'pause':'xsen-channel-pause','cancel':'pagehide','hide':'visibilitychange'}.get(stop,stop)
            page.evaluate("e=>(e==='visibilitychange'?document:window).dispatchEvent(new Event(e))",event)
        if stop!='cancel' or not touch:
            pointer('End')
        expect(ghost).to_have_count(0)
        expect(proof).to_have_count(0)
        expect(hint).to_be_hidden()
        if stop=='leave':
            page.wait_for_function('rollSounds.includes(140)')
        assert state()==before,stop

    def stamp(name,photo=False):
        start,drop,left=position(name)
        before=state()
        pointer('Start',start)
        pointer('Move',drop)
        expect(proof).to_be_visible()
        expected=proof.text_content()
        if photo:
            picture('registration')
        assert state()==before
        pointer('End')
        expect(proof).to_have_count(0)
        expect(find('#p-'+name)).to_be_disabled()
        after=state()
        assert after[5]==expected
        if name=='b':
            assert after[2]==before[2] and after[1]!=before[1]
        else:
            assert after[2]==before[2]+1,(before[2],after[2])
    # Simulate OS coalescing: the last move is outside, only the up is inside.
    start,drop,left=position('tower')
    pointer('Start',start)
    pointer('Move',(start[0],start[1]-28))
    expect(ghost).to_be_visible()
    expect(proof).to_be_hidden()
    find('#p-tower').evaluate("""(button,[x,y])=>{
        const id=trace.findLast(row=>row[0]==='pointerdown')[4];
        button.dispatchEvent(new PointerEvent('pointerup',{pointerId:id,clientX:x,clientY:y,bubbles:true}));
    }""",drop)
    pointer('End')
    expect(find('#p-tower')).to_be_disabled()
    play('undo')
    stamp('tower')
    stamp('square')
    expect(find('#next')).to_be_visible()
    play('undo','redo','next')
    expect(find('#angles button')).to_have_count(4)
    start=state()
    find('#angle-0').press('ArrowLeft')
    expect(find('#angle-3')).to_be_focused()
    expect(find('#angle-3')).to_have_attribute('aria-pressed','true')
    find('#angle-3').press('Home')
    play('angle-3')
    expect(find('#inspect')).to_contain_text('270°')
    assert state()[:4]==start[:4]
    position('step')
    picture('angles')
    stamp('step',True)
    expect(find('#angles')).to_be_hidden()
    expect(find('#next')).to_be_visible()
    play('undo')
    expect(find('#angle-3')).to_have_attribute('aria-pressed','true')
    play('redo')
    page.reload()
    expect(find('#next')).to_be_visible()
    play('studio-open','restore-1')
    stamp('b')
    expect(find('#next')).to_be_visible()
    play('undo')
    expect(find('#undo')).to_be_disabled()
    assert not errors,errors
    print(width,'plate handling, 8 cancels, 4 prints, coalesced release, angles, undo, fixed base, sound and reload passed',flush=True)
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,default=Path('dist'))
    parser.add_argument('--channel',default='chromium')
    parser.add_argument('--report',type=Path)
    parser.add_argument('--thumbnails',action='store_true')
    args=parser.parse_args()
    if args.report:
        args.report.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel)
        failures=[]
        for width in (320,390,768,1280):
            try:
                check(browser,args,width)
            except Exception as exc:
                exc.add_note(f'Viewport width {width}')
                failures.append(exc)
        browser.close()
        if failures:
            raise ExceptionGroup('Plate transfer checks',failures)
