"""Read the light table and its warnings through the built workshop."""
import argparse
import base64
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ORIGIN = 'http://localhost/'


def check(browser, width, args):
    touch = width < 500
    page = browser.new_page(viewport={'width':width,'height':842 if touch else 920},
                            has_touch=touch,reduced_motion='reduce')
    page.set_default_timeout(8000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))

    def serve(route):
        url=route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=args.dist.resolve()/(urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()
    page.route('**/*',serve)
    page.goto(ORIGIN)
    find=page.locator

    def play(*keys):
        for key in keys:
            b=find('#'+key)
            if touch:
                b.tap()
            else:
                b.press('Enter')

    def snapshot():
        return page.evaluate('JSON.stringify([localStorage,sessionStorage])')

    def view(name, selector, preview=False):
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert find(selector).evaluate('e=>e.scrollWidth<=e.clientWidth+1'),name
        if args.report and width in (320,1280):
            filename=f'{name}-{width}'
            area=find(selector)
            area.screenshot(path=args.report/(filename+'.png'))
            # Small review images for clients that can only inspect a CI log.
            # Only the bundled game in a fresh, local browser context is captured.
            if preview and args.thumbnails:
                data=area.screenshot(type='jpeg',quality=22 if name=='islands' else 45)
                if len(data)<100000:
                    encoded=base64.b64encode(data).decode('ascii')
                    print('::group::JPEG preview '+filename)
                    for i in range(0,len(encoded),4000):
                        print('JPEG/'+filename+' '+encoded[i:i+4000])
                    print('::endgroup::')

    lamp=find('#light-switch')
    report=find('#light-report')
    expect(lamp).to_have_attribute('aria-pressed','false')
    expect(report).to_be_hidden()
    play('album-IA-0003')
    before=snapshot()
    description=find('#sheet .grid').first.get_attribute('aria-label')
    details=find('#light-cells')
    live=find('#light-live')
    # The very first preview must update an existing, exposed live region.
    # A snapshot taken only after clicking would also pass for a hidden one.
    client=page.context.new_cdp_session(page)
    client.send('Accessibility.enable')
    root=client.send('DOM.getDocument')['root']['nodeId']
    node=client.send('DOM.querySelector',{'nodeId':root,'selector':'#light-live'})['nodeId']

    def status_id():
        tree=client.send('Accessibility.getPartialAXTree',{'nodeId':node,'fetchRelatives':False})
        status=tree['nodes'][0]
        assert not status['ignored'] and status['role']['value']=='status',status
        props={p['name']:p['value'].get('value') for p in status['properties']}
        assert props.get('live')=='polite' and props.get('atomic'),props
        return status['nodeId']

    existing=status_id()
    expect(details).to_be_empty()
    play('light-switch')
    assert status_id()==existing
    expect(details).to_contain_text('Бумага будет закрашена — строка 2, столбец 2.')
    expect(find('#sheet .grid').first).to_have_attribute('aria-label',description)
    expect(report).to_have_attribute('data-outcome','blocked')
    expect(report).to_contain_text('Ряд 2, столбец 2')
    expect(find('.test-ink[data-change=stain]')).to_have_count(1)
    assert 'Бумага будет закрашена' in live.aria_snapshot()
    view('paper','.bench')
    play('rotate','rotate','rotate')
    expect(report).to_have_attribute('data-outcome','final')
    expect(find('.test-ink[data-change=right]')).to_have_count(3)
    assert before==snapshot()
    play('light-switch')
    expect(report).to_be_hidden()
    expect(find('.test-ink')).to_have_count(0)
    expect(details).to_be_empty()
    assert status_id()==existing
    client.detach()
    play('album-IA-0002','p-square','light-switch')
    expect(report).to_have_attribute('data-outcome','blocked')
    expect(report).to_contain_text('отмена')
    play('p-tower')
    expect(report).to_have_attribute('data-outcome','open')
    expect(find('.test-ink[data-change=cover]')).to_have_count(1)
    expect(details).to_contain_text('Исправятся — строка 1, столбец 2; строка 3, столбец 2.')
    assert 'Нужно будет перекрыть — строка 2, столбец 2.' in live.aria_snapshot()
    before=snapshot()
    roller=find('#roll-handle')
    roller.press('ArrowDown')
    expect(find('.test-ink').first).to_be_hidden()
    roller.press('Escape')
    expect(find('.test-ink').first).to_be_visible()
    assert before==snapshot()
    play('press','p-square')
    expect(report).to_have_attribute('data-outcome','final')
    expect(find('.test-ink[data-change=right]')).to_have_count(3)
    view('overprint','#workspace',True)
    play('press','undo')
    expect(report).to_have_attribute('data-outcome','final')
    play('redo')
    expect(find('#light-count')).to_have_text('9 из 9')
    expect(details).to_be_empty()
    expect(find('.test-ink')).to_have_count(0)
    play('studio-open','restore-4','p-b')
    expect(report).to_have_attribute('data-outcome','blocked')
    expect(report).to_contain_text('В запасе останется')
    view('budget','.bench')
    play('back-to-order')
    find('#album-order-number').fill('248')
    find('#album-order-number').press('Enter')
    play('p-part-a')
    expect(report).to_contain_text('Минимум уже недостижим')
    play('p-whole','rotate')
    expect(report).to_contain_text('Точно в минимум')
    view('star','.bench')
    play('routes-open','map-island','route-10')
    expect(find('#route-heading')).to_have_text('Двойной тираж')
    view('islands','#route-map',width==1280)
    play('route-close')
    page.emulate_media(forced_colors='active')
    expect(find('.test-ink').first).to_be_visible()
    play('light-switch')
    expect(find('.test-ink')).to_have_count(0)
    assert not errors,errors
    print(width,'light table, paper, budget, alternate solutions, partial roller and undo passed',flush=True)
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
        for width in (320,390,768,1024,1280):
            check(browser,width,args)
        browser.close()
