"""Exercise the built workshop lens with a keyboard and a touch screen."""
from pathlib import Path
from urllib.parse import urlsplit
import os
from playwright.sync_api import expect, sync_playwright

DIST = Path(os.environ.get('SMOKE_DIST', Path(__file__).resolve().parents[1] / 'dist')).resolve()
URL = 'http://localhost/'


def check(browser, width, height):
    touch = width < 500
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=touch,
                            reduced_motion='reduce' if touch else 'no-preference')
    errors = []
    page.set_default_timeout(8000)
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.route('**/*', lambda r: r.fulfill(path=DIST / (urlsplit(r.request.url).path[1:] or 'index.html'))
               if r.request.url.startswith(URL) else r.abort())
    page.goto(URL)
    find = page.locator

    def hit(*ids):
        for name in ids:
            button = find('#' + name)
            if touch:
                button.tap()
            else:
                button.press('Enter')

    def snapshot():
        return page.evaluate("""()=>[localStorage['inkfold.v1.primary'],JSON.stringify(sessionStorage),
            document.getElementById('counter').textContent,document.getElementById('sheet').textContent]""")

    def fit():
        assert page.evaluate("""()=> {
          const dlg=document.getElementById('lens');
          return dlg.open && dlg.scrollWidth<=dlg.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth
            && Array.from(dlg.querySelectorAll('button')).filter(b=>b.offsetWidth)
            .every(b=>b.offsetHeight>=44 && b.offsetWidth>=44);
        }"""), (width, find('#lens-title').inner_text())

    point = find('#lens-grid [aria-pressed=true]')
    options = find('#lens-choices button')
    hit('album-IA-0003')
    old = snapshot()
    if touch:
        find('#target .cell').last.tap()
        expect(find('#lens-action')).to_contain_text('чистая бумага')
        expect(options).to_have_count(0)
        hit('lens-next')
    else:
        hit('lens-open')
        colour = point.evaluate('b=>getComputedStyle(b).backgroundColor')
        point.hover()
        assert point.evaluate('b=>getComputedStyle(b).backgroundColor') == colour
        for modifier in ['altKey', 'metaKey', 'ctrlKey']:
            assert point.evaluate('''(b,mod)=>b.dispatchEvent(new KeyboardEvent('keydown',
                 {bubbles:true, cancelable:true, key:'ArrowRight', [mod]:true}))''', modifier)
        expect(find('#lens-position')).to_have_text('Строка 1, столбец 1')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('ArrowDown')
        expect(find('#lens-action')).to_contain_text('чистая бумага')
        page.keyboard.press('ArrowDown')
        expect(point).to_be_focused()
        hit('lens-next')
    fit()
    expect(point).to_be_focused()
    expect(find('#lens-position')).to_have_text('Строка 1, столбец 1')
    expect(options).to_have_count(1)
    expect(options).to_contain_text('270°')
    hit('lens-close')
    expect(find('#lens-open')).to_be_focused()
    assert snapshot() == old
    hit('lens-open')
    if touch:
        options.tap()
    else:
        options.press('Enter')
    expect(find('#press')).to_be_focused()
    expect(find('#inspect')).to_contain_text('270°')
    assert snapshot() == old
    hit('press', 'lens-open')
    expect(find('#lens-trace')).to_contain_text('Слой 1')
    expect(options).to_have_count(0)
    hit('lens-close', 'undo', 'lens-open', 'lens-close', 'redo')
    expect(find('#stamp')).to_be_visible()
    hit('album-IA-0002', 'p-square', 'press', 'p-tower', 'press', 'lens-open')
    expect(find('#lens-action')).to_contain_text('исчерпан')
    expect(find('#lens-trace')).to_have_text('Снизу вверх · Слой 1 «Площадь» 0° → Слой 2 «Башня» 0°')
    hit('lens-close', 'undo', 'undo', 'studio-open')
    hit(*(['studio-next'] * 4), 'restore-33')
    expect(find('#title')).to_have_text('Лодка лоцмана')
    old = snapshot()
    hit('lens-open')
    fit()
    assert find('#lens-grid button').count() == 25
    page.evaluate("""()=>{
      for(const b of document.querySelectorAll('#lens-grid button')) {
        b.click();
        if(document.getElementById('lens-trace').textContent.includes('Основа'))return;
      }
      throw Error('Base layer missing');
    }""")
    hit('lens-close')
    assert snapshot() == old
    hit('studio-open', 'restore-40', 'p-e', 'press', 'hint', 'hint')
    expect(find('#live')).to_contain_text('18 → 16')
    expect(find('.plate.suggested')).to_have_id('p-b')
    hit('p-b', 'press')
    expect(find('#accuracy')).to_have_text('Совпало 16/25')
    hit('p-d', 'press', 'p-a', 'rotate', 'rotate', 'press', 'p-c', 'rotate', 'press')
    expect(find('#stamp')).to_be_visible()
    if not touch:
        hit('back-to-order', 'album-IA-0003', 'restart', 'press')
        page.set_viewport_size({'width':900, 'height':300})
        hit('lens-open')
        expect(point).to_be_focused()
        assert point.evaluate('''b=>{
            const cell=b.getBoundingClientRect(), dlg=b.closest('dialog').getBoundingClientRect();
            return cell.top>=dlg.top && cell.bottom<=dlg.bottom;
        }''')
    assert not errors, errors
    print(width, 'lens navigation, 270° pose, empty budget, undo, redo, trace and fixed plate passed', flush=True)
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL', 'chromium'))
    for size in [(320, 568), (390, 844), (1280, 900)]:
        check(browser, *size)
    browser.close()
