"""Exercise the hand roller through real mouse, touch and keyboard input."""
import argparse
import os
from pathlib import Path
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'
PROBE = """() => {
    window.rollWrites = [];
    window.rollSounds = [];
    window.autoRolls = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(...args) {
        if(this.classList.contains('brayer'))autoRolls++;
        return animate.apply(this,args);
    };
    const save = Storage.prototype.setItem, play = AudioBufferSourceNode.prototype.start;
    Storage.prototype.setItem = function(key, value) {
        save.call(this, key, value);
        if(this===localStorage && key==='inkfold.v1.primary')rollWrites.push(value);
    };
    AudioBufferSourceNode.prototype.start = function(...args) {
        play.apply(this,args);
        if(this.buffer)rollSounds.push(Math.round(this.buffer.duration*1000));
    };
}"""


def exercise(browser, dist, width):
    touch = width < 600
    page = browser.new_page(viewport={'width':width,'height':740 if touch else 900},
                            is_mobile=touch, has_touch=touch, reduced_motion='reduce' if touch else 'no-preference')
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', lambda req: req.fulfill(path=dist/(urlsplit(req.request.url).path[1:] or 'index.html'))
               if req.request.url.startswith(ORIGIN) else req.abort())
    page.add_init_script('('+PROBE+')()')
    page.goto(ORIGIN)
    find = page.locator
    handle = find('#roll-handle')
    overlay = find('.roll-impression')
    cdp = page.context.new_cdp_session(page)

    def setup():
        page.evaluate("""async()=>{
            document.querySelector('#workspace').scrollIntoView();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        }""")
        expect(handle).to_be_visible()
        box,grid=page.evaluate("""()=>['#roll-handle','#sheet .grid'].map(s=>
            document.querySelector(s).getBoundingClientRect().toJSON())""")
        assert box['width']>=44 and box['height']>=44 and box['y']+box['height']<=grid['y']+1
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        return box['x']+box['width']/2, box['y']+12, grid['y']+grid['height']

    def press(x, y):
        if touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        else:
            page.mouse.move(x,y)
            page.mouse.down()

    def move(x, y):
        if touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y}]})
        else:
            page.mouse.move(x,y)

    def release():
        if touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        else:
            page.mouse.up()

    def snapshot():
        return page.evaluate("""()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),rollWrites.length,
           document.querySelector('#sheet').innerHTML,document.querySelector('#counter').textContent]""")

    find('#sound').click()
    x,y,bottom = setup()
    unchanged = snapshot()
    for stop in ['short','reverse','pause','escape','blur','cancel']:
        press(x,y)
        if stop=='short':
            page.wait_for_function('rollSounds.includes(82)')
        move(x,y+.52*(bottom-y))
        expect(overlay).to_be_visible()
        assert overlay.get_attribute('aria-hidden')=='true'
        assert overlay.locator('.blue').count()==1 and 35<int(handle.get_attribute('aria-valuenow'))<70
        assert snapshot()==unchanged
        if stop=='reverse':
            move(x,bottom+2)
            move(x,y+.3*(bottom-y))
        if stop=='pause':
            page.evaluate("window.dispatchEvent(new Event('xsen-channel-pause'))")
        if stop=='escape':
            page.keyboard.press('Escape')
        if stop=='blur':
            find('#hint').focus()
        if stop=='cancel' and touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
        else:
            if stop=='cancel':
                page.evaluate("window.dispatchEvent(new Event('blur'))")
            if stop not in ('short','reverse'):
                move(x,bottom+2)
            release()
        expect(overlay).to_have_count(0)
        assert snapshot()==unchanged,stop

    press(x,y)
    move(x,bottom+3)
    expect(handle).to_have_attribute('aria-valuenow','100')
    assert snapshot()==unchanged
    release()
    expect(handle).to_be_hidden()
    assert page.evaluate('rollWrites.length')==unchanged[2]+1
    assert page.evaluate('autoRolls')==0
    expect(find('#next')).to_be_visible()
    page.wait_for_function('rollSounds.includes(82) && rollSounds.includes(72)')
    find('#undo').click()
    setup()
    handle.focus()
    unchanged = snapshot()
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert snapshot()==unchanged
    page.keyboard.press('End')
    page.keyboard.press('Enter')
    expect(handle).to_be_hidden()
    assert page.evaluate('rollWrites.length')==unchanged[2]+1
    find('#next').click()
    setup()
    handle.press('End')
    find('#p-tower').click()
    expect(overlay).to_have_count(0)
    expect(handle).to_have_attribute('aria-valuenow','0')
    x,y,bottom = setup()
    press(x,y)
    move(x,bottom)
    release()
    expect(find('#p-tower')).to_be_disabled()
    find('#p-square').click()
    find('#press').click()
    expect(find('#next')).to_be_visible()
    page.reload()
    expect(find('#next')).to_be_visible()
    find('#next').click()
    setup()
    for event in ['visibilitychange','pagehide','resize']:
        untouched = snapshot()
        handle.press('End')
        page.evaluate('e=>(e==="visibilitychange"?document:window).dispatchEvent(new Event(e))',event)
        expect(overlay).to_have_count(0)
        assert snapshot()==untouched
    # A drag on the sheet outside the handle remains available for scrolling.
    x,y,bottom = setup()
    untouched = snapshot()
    press(x,bottom-8)
    move(x,y)
    release()
    # Let native scroll momentum finish before measuring the next drag.
    page.evaluate("""async()=>{
      let y=scrollY,stable=0;
      for(let i=0;i<150 && stable<5;i++){
        await new Promise(requestAnimationFrame);
        stable=y===scrollY?stable+1:0;
        y=scrollY;
      }
    }""")
    expect(overlay).to_have_count(0)
    assert snapshot()==untouched
    x,y,bottom = setup()
    press(x,y)
    move(x,y+.4*(bottom-y))
    move(8,bottom)
    release()
    assert snapshot()==untouched
    expect(overlay).to_have_count(0)
    # The third order uses a rotated plate, including when the hand roller commits it.
    for _ in range(3):
        find('#rotate').click()
    setup()
    handle.press('End')
    handle.press('Enter')
    expect(find('#next')).to_be_visible()
    assert not errors, errors
    page.close()
    print(width,'touch' if touch else 'mouse','+ keyboard, cancel, one commit, sound, undo, press and reload OK')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,default=os.environ.get('SMOKE_DIST','dist'))
    parser.add_argument('--channel',default=os.environ.get('SMOKE_CHANNEL','chromium'))
    args=parser.parse_args()
    with sync_playwright() as pw:
        binary=shutil.which('chromium') if args.channel=='chromium' else None
        browser=pw.chromium.launch(**({'executable_path':binary} if binary else {'channel':args.channel}))
        for width in (1280,320,390):
            exercise(browser,args.dist.resolve(),width)
        browser.close()
