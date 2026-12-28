"""Use phone-sized touch screens to play and interrupt the press, offline."""
import argparse
from pathlib import Path
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from smoke_hand_roll import ORIGIN, PROBE


def state(page):
    return page.evaluate("""() => [
        JSON.stringify(localStorage), JSON.stringify(sessionStorage), rollWrites.length,
        document.querySelector('#counter').textContent,
        document.querySelector('.plate[aria-pressed=true]')?.id
    ]""")


def interrupt(page):
    touch = page.context.new_cdp_session(page)

    def send(kind, *points):
        touch.send('Input.dispatchTouchEvent', {'type': 'touch'+kind, 'touchPoints': points})

    def point(selector, fraction=0.5):
        r = page.locator(selector).bounding_box()
        return {'x': r['x']+r['width']/2, 'y': r['y']+r['height']*fraction}

    for drag in (True, False):
        source = '#p-tower .miniature' if drag else '#roll-handle'
        overlay = page.locator('#carry-proof' if drag else '.roll-impression')
        for change in ('layout', 'focus', 'scroll', 'nested', 'viewport', 'orientation', 'second'):
            page.evaluate("""async () => {
                document.querySelector('.bench').removeAttribute('style');
                document.querySelector('#desk-jump').focus({preventScroll:true});
                document.querySelector('#workspace').scrollIntoView({block:'start'});
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            }""")
            before = state(page)
            end = point('#sheet .grid', 0.5 if drag else 1)
            send('Start', point(source))
            send('Move', end)
            expect(overlay).to_be_visible()
            if change == 'layout':
                # No scroll/resize event. The release must recheck the sheet itself.
                page.locator('.bench').evaluate("el=>el.style.marginTop='24px'")
            elif change == 'second':
                send('Start', end, {'x': end['x']-25, 'y': end['y']})
            elif change == 'focus':
                page.locator('#hint').evaluate('el=>el.focus({preventScroll:true})')
            elif change == 'nested':
                page.locator('.bench').evaluate("el=>{el.style.maxHeight='16rem';el.scrollTop=28}")
            elif change == 'scroll':
                page.evaluate('scrollBy(0,35)')
            elif change == 'orientation':
                page.evaluate("dispatchEvent(new Event('orientationchange'))")
            else:
                page.evaluate("visualViewport.dispatchEvent(new Event('resize'))")
            if change != 'layout':
                expect(overlay).to_be_hidden()
            send('End')
            expect(overlay).to_be_hidden()
            assert state(page) == before, (source, change)
    touch.detach()


def check_controls(page):
    # Element taps can auto-scroll. Inspect the actual hit targets before tapping.
    failures = page.evaluate("""() => {
        const bad = [];
        if(document.documentElement.scrollWidth > innerWidth)bad.push('page width');
        for (const el of document.querySelectorAll(
            '#target,#sheet,#roll-handle,#desk-jump,#plates button,#angles button,#rotate,#press,#undo,#hint')) {
            if (!el.getClientRects().length && el.closest('#angles[hidden]'))continue;
            const r=el.getBoundingClientRect();
            const center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if (r.width<44 || r.height<44 || r.top<0 || r.left<0 || r.right>innerWidth ||
                r.bottom>innerHeight || !el.contains(center))bad.push([el.id, r.toJSON(), center?.id]);
        }
        return bad;
    }""")
    assert not failures, (page.viewport_size, failures)


def check_campaign(page):
    """Check the initial tray of every order, relative to the aligned desk."""
    for start in range(1, 1001, 25):
        page.evaluate("""start => {
            const field = document.getElementById('album-order-number');
            for (let n=start; n<start+25; n++) {
                field.value=String(n);
                field.form.requestSubmit();
                const active=document.querySelector('#album-orders [aria-current=page]');
                if (active?.id!=='album-IA-'+String(n).padStart(4,'0'))throw Error('selection '+n);
                const top=document.getElementById('workspace').getBoundingClientRect().top;
                if (document.documentElement.scrollWidth>innerWidth)throw Error('page width '+n);
                for (const el of document.querySelectorAll(
                    '#plates button,#angles:not([hidden]) button,#rotate,#press,#undo,#hint')) {
                    const r=el.getBoundingClientRect();
                    if (r.width<44 || r.height<44 || r.left<0 || r.right>innerWidth ||
                        el.scrollWidth>el.clientWidth+1 || r.bottom-top+4>innerHeight)
                        throw Error([n,el.id,JSON.stringify(r)].join(' '));
                }
            }
        }""", start)
    print('phone', page.viewport_size, '1000 initial trays OK')


def check_short_restoration(page):
    find = page.locator
    jump = find('#desk-jump')
    page.set_viewport_size({'width':600, 'height':900})
    find('#studio-open').tap()
    find('#restore-1').tap()
    # Allow for different system fonts. Leave only 60px to scroll after the
    # order is aligned, too little to scroll the entire brief offscreen.
    height = page.evaluate("""() => Math.round(document.documentElement.scrollHeight -
        scrollY - document.querySelector('.order').getBoundingClientRect().top - 52)""")
    page.set_viewport_size({'width':600, 'height':height})
    page.locator('.order').evaluate('el=>el.scrollIntoView()')
    expect(jump).to_be_visible()
    expect(jump).to_have_text('К игре')
    start = page.evaluate('scrollY')
    jump.tap()
    expect(jump).to_have_text('К заказу')
    assert page.evaluate("scrollY") > start
    assert page.locator('.order').evaluate('el=>el.getBoundingClientRect().bottom>6')
    jump.tap()
    expect(jump).to_have_text('К игре')
    assert abs(page.evaluate('scrollY') - start) <= 1
    page.set_viewport_size({'width':600, 'height':height+450})
    expect(jump).to_be_hidden()
    page.set_viewport_size({'width':390, 'height':640})
    expect(jump).to_be_visible()
    print('phone restoration clamped jump, return and resize OK')


def exercise(browser, args, width, height):
    # WebKit applies offline mode before route interception. Both engines
    # still load only files in the distribution and abort non-local requests.
    webkit = args.channel == 'webkit'
    page = browser.new_page(viewport={'width':width,'height':height},is_mobile=True,
                            has_touch=True,reduced_motion='reduce',offline=not webkit)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda route: route.fulfill(path=args.dist/(urlsplit(route.request.url).path[1:] or 'index.html'))
               if route.request.url.startswith(ORIGIN) else route.abort())
    page.add_init_script('('+PROBE+')()')
    page.goto(ORIGIN)
    find = page.locator
    jump = find('#desk-jump')

    def align():
        expect(jump).to_have_text('К игре')
        jump.tap()
        expect(jump).to_have_text('К заказу')
        check_controls(page)

    def picture(name):
        if args.report:
            page.screenshot(path=args.report/f'phone-{width}x{height}-{name}.png')

    align()
    jump.tap()
    expect(jump).to_have_text('К игре')
    find('#album-IA-0002').tap()
    align()
    if width == 390 and not webkit:  # Multiple simultaneous touches require Chromium CDP.
        interrupt(page)
    find('#p-tower').tap()
    find('#press').tap()
    before = state(page)
    page.set_viewport_size({'width':height,'height':width})
    expect(find('#undo')).to_be_enabled()
    assert state(page) == before
    find('#undo').tap()
    page.set_viewport_size({'width':width,'height':height})
    find('#album-IA-0003').tap()
    align()
    find('#angle-3').tap()
    picture('angle')
    find('#press').tap()
    expect(find('#next')).to_be_visible()
    for number in (102, 267, 1000):
        find('#album-order-number').fill(str(number))
        find('.order-jump button').tap()
        expect(find('#album-IA-'+str(number).zfill(4))).to_have_attribute('aria-current','page')
        align()
    expect(find('#plates button')).to_have_count(6)
    picture('tray')
    if args.sweep and min(width,height)==320:
        check_campaign(page)
    if width == 390:
        check_short_restoration(page)
    assert not errors, errors
    page.close()
    print(f'phone {width}x{height} touch, turn, undo, tray and press OK')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--report', type=Path)
    parser.add_argument('--channel', default='chromium')
    parser.add_argument('--sweep', action='store_true', help='measure all 1000 trays in both small orientations')
    args = parser.parse_args()
    with sync_playwright() as pw:
        binary = shutil.which('chromium') if args.channel == 'chromium' else None
        if args.channel == 'webkit':
            browser = pw.webkit.launch()
        else:
            browser = pw.chromium.launch(**({'executable_path':binary} if binary else {'channel':args.channel}))
        for width, height in ((320,568),(390,844),(568,320),(844,390),(926,428)):
            exercise(browser, args, width, height)
        browser.close()
