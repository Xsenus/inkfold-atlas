"""Exercise real mouse and touch drags, cancellation, keyboard and press masks."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect
from smoke_engravings import BOARD, CAMPAIGN, ORIGIN, shifted


def exercise(browser, dist, width, touch):
    page = browser.new_page(viewport={'width': width, 'height': 568 if touch else 900},
                            has_touch=touch, service_workers='block')
    page.route(ORIGIN + '**', lambda r: r.fulfill(path=dist / (urlsplit(r.request.url).path[1:] or 'index.html')))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(ORIGIN)
    page.locator('#p-stamp').wait_for()
    # Inspect synchronously, so a busy browser can't finish the animation before the assertion.
    assert page.evaluate("""() => {
        const get = id => document.getElementById(id);
        const cells = () => [...get('sheet').querySelectorAll('.cell')].map(c => c.textContent);
        const blank = cells();
        get('press').click();
        const mask = document.querySelector('.old-coat');
        const wipe = mask.getAnimations()[0].effect.getTiming();
        const pass = document.querySelector('.brayer').getAnimations()[0].effect.getTiming();
        if (wipe.easing !== 'linear' || pass.easing !== 'linear' || wipe.delay !== pass.delay ||
            wipe.duration * 2 !== pass.duration || mask.dataset.mark !== blank[0] ||
            mask.parentElement.textContent === blank[0]) return false;
        get('undo').click();
        return !document.querySelector('.old-coat') && cells().join() === blank.join();
    }""")
    page.emulate_media(reduced_motion='reduce')
    assert page.evaluate("""() => {
        document.getElementById('press').click();
        return !document.querySelector('.old-coat') && !document.querySelector('.brayer').getAnimations().length;
    }""")
    if not touch:
        page.emulate_media(reduced_motion='no-preference')
    page.locator('#next').click()
    before = page.evaluate(CAMPAIGN)
    page.locator('#folio-open').click()
    page.locator('#engraving-12').press('Enter')
    page.locator('#folio-numbers').press('Space')
    board = page.locator('#artboard')
    expect(board).to_have_class('numbers')
    cdp = page.context.new_cdp_session(page)
    pieces = lambda: page.evaluate(BOARD, 4)
    initial = pieces()

    def gesture(dx, dy, cancel=False):
        page.evaluate("document.getElementById('folio').scrollTop=0")
        box = board.bounding_box()
        x, y = box['x'] + box['width'] * 3/8, box['y'] + box['height'] * 5/8
        if touch:
            for kind, points in [('touchStart', [{'x': x, 'y': y}]),
                                 ('touchMove', [{'x': x+dx, 'y': y+dy}]),
                                 ('touchCancel' if cancel else 'touchEnd', [])]:
                cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})
        else:
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x+dx, y+dy, steps=3)
            if cancel:
                page.evaluate("window.dispatchEvent(new Event('xsen-channel-pause'))")
            page.mouse.up()

    gesture(3, -2)
    gesture(-64, 0, cancel=True)
    assert pieces() == initial
    expect(page.locator('#folio-moves')).to_have_text('Ходов 0')
    for dx, dy, arrow in [(68, 3, 'right-2'), (-62, -4, 'left-2'), (0, -65, 'up-1'), (0, 64, 'down-1')]:
        expected, _, _ = shifted(pieces(), 4, 'shift-'+arrow)
        gesture(dx, dy)
        assert pieces() == expected, arrow
    assert pieces() == initial
    expect(page.locator('#folio-moves')).to_have_text('Ходов 4')
    page.locator('#folio-undo').click()
    saved = pieces()
    page.reload()
    expect(board).to_have_class('numbers')
    assert pieces() == saved
    page.locator('#folio-look').press('Enter')
    gesture(0, -42)
    assert pieces() == list(range(1, 17))
    page.keyboard.press('Escape')
    expect(page.locator('#folio-look')).to_have_attribute('aria-pressed', 'false')
    assert pieces() == saved
    page.locator('#folio-hint').click()
    assert page.evaluate("""() => {
        const g = document.getElementById('easel').getBoundingClientRect();
        const d = document.getElementById('folio');
        const r = d.getBoundingClientRect();
        const ids = [...document.querySelectorAll('[id]')].map(t=>t.id);
        return g.top >= r.top && g.bottom <= r.bottom && d.scrollWidth <= d.clientWidth &&
               new Set(ids).size === ids.length && document.activeElement.matches('button.guided');
    }""")
    page.keyboard.press('Escape')
    expect(page.locator('#folio')).not_to_be_visible()
    assert page.evaluate(CAMPAIGN) == before and not errors, errors
    page.close()
    print(width, 'touch' if touch else 'mouse', 'all directions, cancellation, reload, keyboard, masks passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel)
        try:
            for width in (320, 1280):
                exercise(browser, args.dist.resolve(), width, width == 320)
        finally:
            browser.close()
