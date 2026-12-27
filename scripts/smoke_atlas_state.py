"""Check route state, draft recovery and accessibility in an isolated browser profile."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'


def verify(context, dist):
    errors = []

    def serve(route):
        if route.request.url.startswith(ORIGIN):
            route.fulfill(path=dist / (urlsplit(route.request.url).path[1:] or 'index.html'))
        else:
            errors.append(route.request.url)
            route.abort()

    def open_tab():
        tab = context.new_page()
        tab.on('pageerror', lambda e: errors.append(str(e)))
        tab.goto(ORIGIN)
        return tab

    def jump(tab, number):
        field = tab.locator('#album-order-number')
        field.fill(str(number))
        field.press('Enter')

    context.route('**/*', serve)
    page = open_tab()
    find = page.locator

    def play(*ids):
        for key in ids:
            find('#' + key).click()

    # Inspect Web Animations in the same task as the click, before any can finish.
    def animates(key):
        return find('#' + key).evaluate("""button => {
            button.click();
            return document.getAnimations().some(a => a.constructor === Animation);
        }""")

    def font():
        return find('#target .cell').first.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')

    normal = font()
    assert animates('routes-open')
    play('route-close', 'mix-open', 'still', 'big-symbols', 'preferences-close')
    page.reload()
    for key in ('#still', '#big-symbols'):
        expect(find(key)).to_be_checked()
    assert font() > normal
    assert not animates('routes-open')
    play('route-1', 'stop-1')
    expect(find('#trip')).to_be_visible()

    # Campaign data is shared. A stale per-tab route must not return on a later album jump.
    other = open_tab()
    jump(other, 11)
    expect(other.locator('#issue')).to_contain_text('11 из 1000')
    other.close()
    page.reload()
    expect(find('#issue')).to_contain_text('11 из 1000')
    expect(find('#trip')).to_be_hidden()
    jump(page, 1)
    page.reload()
    expect(find('#trip')).to_be_hidden()
    assert not animates('press')
    play('next')
    expect(find('#issue')).to_contain_text('02 из 1000')

    # Fail only one primary write. Comparing a dirty sheet to the disk would lock the tab.
    page.evaluate("""() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key !== 'inkfold.v1.primary') return save.call(this, key, value);
            Storage.prototype.setItem = save;
            throw new DOMException('Simulated quota', 'QuotaExceededError');
        };
    }""")
    play('p-tower', 'press')
    expect(find('#warning')).to_contain_text('не удалось сохранить')
    expect(find('#draft-backup-open')).to_be_disabled()
    play('pattern')
    expect(find('#draft-backup-open')).to_be_enabled()
    page.reload()
    expect(find('#counter')).to_have_text('Слои: 1 из 2')

    # Keep both sheets on cancel. On acceptance, recover the exact campaign draft.
    play('studio-open', 'restore-1', 'p-a', 'press')
    for cancel in ('stay', 'Escape', None):
        play('routes-open', 'route-1', 'stop-3')
        expect(find('#switch-title')).to_contain_text('№ 2 к № 4')
        if cancel is None:
            play('leave')
            break
        if cancel == 'Escape':
            page.keyboard.press(cancel)
        else:
            play(cancel)
        expect(find('#switch-order')).to_be_hidden()
        expect(find('#issue')).to_contain_text('Реставрация 1 ')
        expect(find('#counter')).to_have_text('Запас: 0 из 1')
    expect(find('#trip')).to_be_visible()
    expect(find('#issue')).to_contain_text('04 из 1000')
    play('draft-open')
    find('#draft-select').select_option(index=1)
    play('draft-apply')
    page.reload()
    expect(find('#trip')).to_be_hidden()
    expect(find('#issue')).to_contain_text('02 из 1000')
    expect(find('#p-tower')).to_be_disabled()
    expect(find('#p-square')).to_be_enabled()
    expect(find('#warning')).to_be_empty()
    # The map refreshes while the player is choosing a stop with the keyboard.
    play('routes-open', 'route-3')
    find('#stop-2').focus()
    other = open_tab()
    jump(other, 248)
    for key in ['leave', 'p-whole', 'rotate', 'press']:
        other.locator('#' + key).click()
    expect(find('#route-score')).to_have_text('1 из 8')
    expect(find('#stop-2')).to_be_focused()
    other.close()
    assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path(__file__).resolve().parents[1] / 'dist')
    parser.add_argument('--channel', default=os.environ.get('SMOKE_CHANNEL', 'msedge'))
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), 'Run npm run build first'
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=None if args.channel == 'bundled' else args.channel)
        verify(browser.new_context(reduced_motion='no-preference'), args.dist.resolve())
        print(browser.version, 'preferences, routes across tabs, write retry, restoration and drafts passed')
        browser.close()
