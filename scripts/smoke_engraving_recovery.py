"""Verify engraving recovery through the built UI. Simulate refused reads and failed writes."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'
# Only change availability of the localStorage methods. Leave all session data,
# game records, progress counters and the application's recovery code untouched.
FAULT = """
(() => {
    window.storageFault = 'MODE';
    window.faultHits = 0;
    for (const method of ['getItem', 'setItem']) {
        const actual = Storage.prototype[method];
        Storage.prototype[method] = function(...args) {
            if (this === window.localStorage && window.storageFault !== 'ok') {
                if (window.storageFault === 'denied' || method === 'setItem') {
                    window.faultHits++;
                    throw new DOMException('Simulated storage failure',
                        window.storageFault === 'denied' ? 'SecurityError' : 'QuotaExceededError');
                }
            }
            return actual.apply(this, args);
        };
    }
})();
"""


def run(browser, mode, dist):
    context = browser.new_context(offline=True, reduced_motion='reduce', service_workers='block',
                                  viewport={'width': 1100, 'height': 850})
    context.set_default_timeout(6000)
    errors = []

    def serve(route):
        url = route.request.url
        file = (dist / (urlsplit(url).path[1:] or 'index.html')).resolve()
        if url.startswith(ORIGIN) and file.is_relative_to(dist) and file.is_file():
            route.fulfill(path=file)
        else:
            errors.append(url)
            route.abort()

    def open_tab(simulate=False):
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        if simulate:
            page.add_init_script(FAULT.replace('MODE', mode))
        page.goto(ORIGIN)
        page.locator('#folio-open').click()
        return page

    def other_tab(best):
        # A new top-level tab shares durable storage only. No opener or cloning.
        other = open_tab()
        badge = other.locator('#engraving-01 .folio-seal')
        expect(other.locator('#folio-total')).to_have_text('Собрано ' + ('1' if best else '0') + ' из 18')
        if best:
            expect(badge).to_have_text('★' if best == 1 else '✓')
            expect(other.locator('#engraving-01 small')).to_contain_text('Рекорд ' + str(best))
        else:
            expect(badge).to_have_count(0)
        other.locator('#engraving-01').click()
        expect(other.locator('#folio-moves')).to_have_text('Ходов 0')
        expect(other.locator('#folio-best')).to_have_text('Рекорд ' + str(best) if best else 'Рекорда пока нет')
        other.close()

    context.route('**/*', serve)
    try:
        page = open_tab(simulate=True)
        ui = page.locator

        def play(*names):
            for name in names:
                ui('#' + name).click()

        def verify(moves, best, solved, label):
            expect(ui('#folio-player')).to_be_visible()
            expect(ui('#folio-title')).to_have_text('Маяк на рассвете')
            expect(ui('#folio-moves')).to_have_text('Ходов ' + str(moves))
            expect(ui('#folio-best'), label).to_have_text('Рекорд ' + str(best), timeout=4500)
            if solved:
                expect(ui('#folio-next')).to_be_visible()
                expect(ui('#artboard.complete')).to_have_count(1)
            else:
                expect(ui('#folio-next')).to_be_hidden()
                expect(ui('#artboard.complete')).to_have_count(0)
            assert not errors, errors

        play('engraving-01')
        if mode == 'quota':
            # An existing, slower durable result must not hide a new shorter win.
            page.evaluate("window.storageFault = 'ok'")
            play('shift-right-1', 'shift-left-1', 'shift-right-0')
            verify(3, 3, True, 'initial longer win')
            play('folio-reset')
            page.evaluate("window.storageFault = 'quota'; window.faultHits = 0")
        play('shift-left-0')
        verify(1, 1, True, 'win during storage failure')
        assert page.evaluate('window.faultHits > 0'), 'Storage failure was not exercised'
        expect(ui('#folio-notice')).not_to_be_empty()
        page.reload()
        verify(1, 1, True, 'recovered solved sheet')
        play('folio-reset')
        verify(0, 1, False, 'record after reset in memory')

        if mode == 'denied':
            page.reload()
            verify(0, 1, False, 'record lost after reset and second reload')
            play('shift-right-1', 'shift-left-1', 'shift-right-0')
            verify(3, 1, True, 'slower win during extended outage')
            page.reload()
            verify(3, 1, True, 'best recovered separately from slower board')
            play('folio-reset')
            page.reload()
            verify(0, 1, False, 'second reset and reload under extended outage')

        other_tab(3 if mode == 'quota' else None)
        page.bring_to_front()
        page.evaluate("window.storageFault = 'ok'")
        # A single non-winning action on this same sheet must flush the better
        # record, without a second win, reset, manual save or re-opening the app.
        play('shift-right-1')
        verify(1, 1, False, 'non-winning move after storage recovery')
        other_tab(1)
        assert not errors, errors
        print(mode, 'passed — best win recovered in a separate tab after one ordinary move', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), args.dist
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel)
        try:
            print(args.channel, browser.version, flush=True)
            for fault in ('denied', 'quota'):
                run(browser, fault, args.dist.resolve())
        finally:
            browser.close()
