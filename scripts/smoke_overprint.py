"""Check two-plate proof, swapped order, actual print, budget and storage."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

from smoke_rubbing import ORIGIN, SNAPSHOT, SYMBOLS, WATCH


def run(browser, dist, width):
    touch = width < 600
    page = browser.new_page(viewport={'width': width, 'height': 820}, offline=True, has_touch=touch,
                            reduced_motion='reduce' if touch else 'no-preference')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(WATCH)
    page.route(ORIGIN+'**', lambda r: r.fulfill(path=dist/(urlsplit(r.request.url).path[1:] or 'index.html')))
    page.goto(ORIGIN)
    page.set_default_timeout(10000)
    ui = page.locator

    def play(*ids):
        for key in ids:
            b = ui('#'+key)
            expect(b).to_be_enabled()
            if touch:
                b.tap()
            else:
                b.press('Enter')

    def board(name='sheet'):
        return ui('#'+name+' .grid').text_content().translate(SYMBOLS)

    play('try-print')
    expect(ui('#trial-add')).to_be_hidden()
    play('trial-close', 'album-IA-0002', 'p-tower')
    saved = page.evaluate(SNAPSHOT)
    play('try-print', 'trial-add')
    assert board('trial-before') == '.B..B..B.'
    assert board('trial-after') == board('target') == '.B.OOO.B.'
    expect(ui('#trial-summary')).to_contain_text('4 → 6 → 9')
    play('trial-swap')
    assert board('trial-before') == '...OOO...'
    assert board('trial-after') == '.B.OBO.B.'
    expect(ui('#trial-after [data-change=spoiled]')).to_have_count(1)
    expect(ui('#trial-summary')).to_contain_text('4 → 7 → 8')
    assert page.evaluate("""() => ['trial', 'trial-upper', 'trial-plan'].every(id=>{
        const n=document.getElementById(id);return n.scrollWidth<=n.clientWidth+1
    })""")
    play('trial-add', 'trial-close')
    assert page.evaluate(SNAPSHOT) == saved
    play('p-square', 'try-print', 'trial-add', 'trial-swap', 'trial-press')
    assert board() == '.B..B..B.'
    expect(ui('#p-square')).to_have_attribute('aria-pressed', 'true')
    expect(ui('#press')).to_be_focused()
    play('try-print')
    expect(ui('#trial-add')).to_be_hidden()
    play('trial-close', 'press')
    expect(ui('#stamp')).to_be_visible()
    play('undo')
    assert board() == '.B..B..B.'
    play('redo')
    assert board() == board('target')
    play('studio-open', 'restore-1', 'p-a', 'try-print')
    expect(ui('#trial-add')).to_be_hidden()
    play('trial-close', 'to-studio', *['studio-next']*4, 'restore-33', 'p-e')
    saved = page.evaluate(SNAPSHOT)
    play('try-print', 'trial-add')
    picker = ui('#trial-choice')
    ui('#trial-choice').select_option('c')
    assert 'e' not in picker.locator('option').evaluate_all('o=>o.map(t=>t.value)')
    play('trial-turn', 'trial-spin')
    expect(ui('#trial-name')).to_contain_text('180°')
    expect(picker.locator('option:checked')).to_contain_text('90°')
    lower, upper = board('trial-before'), board('trial-after')
    play('trial-swap', 'trial-swap')
    assert board('trial-before') == lower and board('trial-after') == upper
    assert page.evaluate(SNAPSHOT) == saved
    play('trial-press')
    assert board() == lower
    expect(ui('#p-c')).to_have_attribute('aria-pressed', 'true')
    expect(ui('#inspect')).to_contain_text('90°')
    play('try-print', 'trial-add')
    assert 'e' not in picker.locator('option').evaluate_all('o=>o.map(t=>t.value)')
    play('trial-close', 'press')
    assert board() == upper
    play('p-a', 'try-print')
    expect(ui('#trial-add')).to_be_hidden()
    play('trial-press')
    expect(ui('#stamp')).to_be_visible()
    page.reload()
    expect(ui('#stamp')).to_be_visible()
    expect(ui('#title')).to_have_text('Лодка лоцмана')
    assert not errors, errors
    page.close()
    print(width, 'swap, free trial, second orientation, commit, undo/redo, locked base and budget passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel=args.channel)
        for width in (320, 1280):
            run(b, args.dist.resolve(), width)
        b.close()
