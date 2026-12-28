"""Check workshop controls, motion and draft transitions on the built game."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
orders = json.loads((ROOT / 'docs/campaign-manifest.json').read_text(encoding='utf-8'))
ORIGIN = 'http://localhost/'
P = 'inkfold.v1.primary'


def run(browser, width, motion):
    page = browser.new_page(viewport={'width':width, 'height':568}, reduced_motion=motion, has_touch=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def serve(route):
        url = route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=DIST / (urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()

    page.route('**/*', serve)
    page.goto(ORIGIN)

    def tap(*buttons):
        for key in buttons:
            page.locator('#' + key).tap()

    def state():
        return page.evaluate('key => JSON.parse(localStorage.getItem(key)).data', P)

    def jump(n):
        field = page.locator('#album-order-number')
        field.fill(str(n))
        field.press('Enter')
        expect(page.locator('#title')).to_have_text(orders[n-1]['name'])

    # Inspect real Web Animations in the same task as the click, before
    # throttling or a slow browser can advance past a short effect.
    def animate(button, selectors):
        actual = page.evaluate("""([id, selectors]) => {
            document.getElementById(id).click();
            return selectors.map(sel => !!document.querySelector(sel).getAnimations().length);
        }""", [button, selectors])
        assert actual == [motion != 'reduce'] * len(selectors), (button, actual)

    for trigger, dialog in [('studio-open','studio'),('compare','proof')]:
        page.locator('#'+trigger).focus()
        page.keyboard.down('Enter')
        page.keyboard.down('Enter')
        page.keyboard.up('Enter')
        expect(page.locator('#'+dialog)).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('#'+trigger)).to_be_focused()
    expect(page.locator('#p-stamp')).to_have_accessible_name('Марка, синяя полоса · 0°')
    tap('compare')
    expect(page.locator('#close-proof')).to_be_focused()
    assert page.locator('#proof').evaluate('el=>el.scrollTop') == 0
    assert page.locator('#enlarged .clue').count() == 2
    page.keyboard.press('Escape')
    expect(page.locator('#compare')).to_be_focused()
    animate('p-stamp', ['#p-stamp .miniature', '#sheet .preview'])
    animate('press', ['#sheet', '.brayer', '#sheet .blue', '#stamp'])
    assert state()['album']['IA-0001']['moves'] == orders[0]['verifiedRecipe']
    animate('undo', ['#sheet'])
    assert not state()['current']['moves']
    assert page.locator('#stamp').evaluate('el=>!el.getAnimations().length')
    page.keyboard.down('Enter')
    page.keyboard.down('Enter')
    page.keyboard.up('Enter')
    expect(page.locator('#next')).to_be_focused()
    animate('next', ['.comparison'])
    jump(3)
    animate('rotate', ['#p-step .miniature'])
    page.evaluate("window.dispatchEvent(new Event('xsen-channel-pause'))")
    assert page.locator('.miniature').first.evaluate('el=>!el.getAnimations().length')
    jump(2)
    tap('p-tower','press','album-IA-0003','stay')
    assert state()['current']['moves'] == [{'id':'tower','turn':0}] and not state()['held']
    tap('album-IA-0003','leave')
    page.reload()
    assert state()['levelId'] == 'IA-0003' and state()['held'][0]['id'] == 'IA-0002'
    tap('draft-open')
    page.locator('#draft-select').select_option(index=1)
    tap('draft-apply')
    assert state()['levelId'] == 'IA-0002' and not state()['held']
    original = state()
    page.evaluate("""key => {
        const put = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k,v) {
            if (k === key) throw new DOMException('quota','QuotaExceededError');
            put.call(this,k,v);
        };
    }""", P)
    tap('album-IA-0003','leave')
    assert state() == original
    expect(page.locator('#leave')).to_be_disabled()
    tap('stay')
    page.reload()
    tap('p-square','press')
    jump(1000)
    recipe = orders[-1]['verifiedRecipe']
    for i, move in enumerate(recipe):
        tap('p-'+move['id'])
        for _ in range(4):
            if f"», {move['turn']*90}°" in page.locator('#inspect').inner_text():
                break
            tap('rotate')
        if i == len(recipe)-1:
            page.locator('#press').focus()
            page.keyboard.down('Enter')
            page.keyboard.down('Enter')
            page.keyboard.up('Enter')
        else:
            tap('press')
        assert page.evaluate("""() => {
            const box = document.activeElement.getBoundingClientRect();
            return box.top>=7 && box.bottom<=innerHeight-7;
        }""")
    assert state()['current']['moves'] == recipe
    expect(page.locator('#undo')).to_be_focused()
    assert not errors, errors
    page.close()
    print(width, motion, 'motion, compare, held Enter, draft, quota and final focus passed', flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'), headless=True)
    try:
        for width in (320, 1440):
            for motion in ('no-preference','reduce'):
                run(browser, width, motion)
    finally:
        browser.close()
