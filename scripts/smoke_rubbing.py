"""Check trial impressions through touch and keyboard input in an offline build."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'
ROOT = Path(__file__).resolve().parents[1]
WATCH = """
window.writes = 0;
for (const name of ['setItem', 'removeItem', 'clear']) {
  const actual = Storage.prototype[name];
  Storage.prototype[name] = function(...args) {
    writes++;
    return actual.apply(this, args);
  };
}
window.heard = [];
document.addEventListener('click', () => { heard.length = 0; }, true);
// Read live animations before a slow test runner can miss a short transition.
document.addEventListener('click', event => {
  const id = event.target.closest('button')?.id;
  if (id === 'try-print' || id === 'trial-turn') {
    const selector = id === 'try-print' ? '#trial-after .grid' : '#trial-mini .miniature';
    window.animated = document.querySelector(selector).getAnimations().some(a => a.constructor === Animation);
  }
});
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function(...args) {
  start.apply(this, args);
  if (this.buffer) heard.push({
    ms: Math.round(this.buffer.duration*1000),
    sound: this.buffer.getChannelData(0).some(s => Math.abs(s) > 0.005)
  });
};
"""
SNAPSHOT = """() => ({
  local: Object.entries(localStorage).sort(),
  session: Object.entries(sessionStorage).sort(),
  writes,
  selected: document.querySelector('.plate[aria-pressed=true]')?.id,
  pose: document.querySelector('#inspect').textContent,
  counter: document.querySelector('#counter').textContent,
  undo: document.querySelector('#undo').disabled,
  redo: document.querySelector('#redo').hidden,
  sheet: document.querySelector('#sheet .grid').textContent
})"""
SYMBOLS = str.maketrans('≋●×·', 'BOK.')


def expected(before, target, mask, ink, turn):
    # Rotate a matrix copied from the design, independently of gameplay code.
    rows = mask.split('/')
    for _ in range(turn):
        rows = list(zip(*rows[::-1]))
    flat = [c for row in rows for c in row]
    assert len(before) == len(flat) == len(target)
    after = ''.join(ink if mark == '#' else old for old, mark in zip(before, flat))
    kinds = []
    for old, new, goal, mark in zip(before, after, target, flat):
        if mark == '.':
            kinds.append('outside')
        elif old == goal:
            kinds.append('same' if new == goal else 'spoiled')
        elif new == goal:
            kinds.append('fixed')
        else:
            kinds.append('wrong' if new == old else 'changed')
    return after, kinds


def run(browser, dist, width):
    touch = width == 320
    page = browser.new_page(viewport={'width': width, 'height': 780}, has_touch=touch,
                            reduced_motion='reduce' if touch else 'no-preference',
                            offline=True, service_workers='block')
    errors = []
    seen = set()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(7000)
    page.add_init_script(WATCH)

    def serve(route):
        url = route.request.url
        file = (dist / (urlsplit(url).path[1:] or 'index.html')).resolve()
        if url.startswith(ORIGIN) and file.is_relative_to(dist) and file.is_file():
            route.fulfill(path=file)
        else:
            errors.append(url)
            route.abort()

    page.route('**/*', serve)
    page.goto(ORIGIN)
    ui = page.locator

    def play(*ids):
        for name in ids:
            button = ui('#' + name)
            expect(button).to_be_enabled()
            if touch:
                button.tap()
            else:
                button.press('Enter')
            if name in ('try-print', 'trial-turn'):
                assert page.evaluate('animated') == (not touch), name
            if name == 'trial-turn':
                page.wait_for_function('heard.some(c => c.ms === 185 && c.sound)')

    def board(name='sheet'):
        return ui('#' + name + ' .grid').text_content().translate(SYMBOLS)

    def unavailable(name):
        button = ui('#' + name)
        assert button.is_hidden() or button.is_disabled(), name

    def check(mask, ink, angle=0):
        expect(ui('#trial')).to_be_visible()
        expect(ui('#trial-tactic')).not_to_be_empty()
        assert board('trial-before') == board()
        target = board('target')
        assert board('trial-goal') == target
        after, kinds = expected(board(), target, mask, ink, angle)
        assert board('trial-after') == after
        changes = ui('#trial-after .cell').evaluate_all('cells=>cells.map(c=>c.dataset.change)')
        assert changes == kinds, (changes, kinds)
        seen.update(changes)
        score = sum(a == b for a, b in zip(after, target))
        expect(ui('#trial-summary')).to_contain_text(f'{score} из {len(after)}')
        name = ui('#trial-name').text_content()
        assert name.endswith(f' · {angle*90}°'), name
        expect(ui('#trial-press')).to_have_accessible_name('Напечатать · ' + name)
        label = ui('#trial-after .grid').get_attribute('aria-label')
        n = len(mask.split('/'))
        for kind, title in [('fixed', 'Исправится'), ('spoiled', 'Испортится')]:
            coords = [f'ряд {i//n+1}, столбец {i%n+1}' for i, value in enumerate(kinds) if value == kind]
            if coords:
                assert title + ' — ' + '. '.join(coords) in label, label
            else:
                assert title not in label, label
        assert page.evaluate("""() => {
          const dialog = document.querySelector('#trial');
          return document.documentElement.scrollWidth <= innerWidth &&
            dialog.scrollWidth <= dialog.clientWidth + 1 &&
            [...dialog.querySelectorAll('.grid')].every(g => g.clientWidth > 0 && g.clientHeight > 0);
        }"""), (width, ui('#issue').inner_text())
        return after

    def preview(mask, ink, angle=0, muted=False):
        play('try-print')
        if muted:
            assert not page.evaluate('heard')
        else:
            page.wait_for_function('heard.some(c => c.ms === 185 && c.sound)')
        return check(mask, ink, angle)

    def commit(after):
        play('trial-press')
        expect(ui('#trial')).to_be_hidden()
        assert board() == after
        expect(ui('#warning')).to_be_empty()
        unavailable('try-print')

    # A complete proof must still be read-only until the player commits it.
    saved = page.evaluate(SNAPSHOT)
    assert preview('#./..', 'B', muted=True) == board('target')
    unavailable('trial-turn')
    play('trial-close')
    assert page.evaluate(SNAPSHOT) == saved
    expect(ui('#progress')).to_have_js_property('value', 0)

    # Two repairs can conceal the loss of the correct centre tile.
    play('sound', 'album-IA-0002', 'p-square', 'press', 'p-tower')
    saved = page.evaluate(SNAPSHOT)
    preview('.#./.#./.#.', 'B')
    expect(ui('#trial-after [data-change=fixed]')).to_have_count(2)
    expect(ui('#trial-after [data-change=spoiled]')).to_have_count(1)
    page.keyboard.press('Escape')
    expect(ui('#trial')).to_be_hidden()
    assert page.evaluate(SNAPSHOT) == saved
    play('undo', 'p-tower')
    commit(preview('.#./.#./.#.', 'B'))
    expect(ui('#redo')).to_be_hidden()
    play('p-square')
    commit(preview('.../###/...', 'O'))
    expect(ui('#stamp')).to_be_visible()
    unavailable('try-print')

    # Rotate only the trial. Closing it restores the real pose. Committing it
    # must use the trial's angle, then support ordinary undo, redo and reload.
    play('next', 'p-step')
    saved = page.evaluate(SNAPSHOT)
    preview('##/.#', 'B')
    expect(ui('#trial-summary')).to_contain_text('просвет')
    for angle in (1, 2, 3):
        play('trial-turn')
        check('##/.#', 'B', angle)
        assert page.evaluate(SNAPSHOT) == saved
    play('trial-close')
    assert page.evaluate(SNAPSHOT) == saved
    play('rotate')
    preview('##/.#', 'B', 1)
    play('trial-turn', 'trial-turn')
    won = check('##/.#', 'B', 3)
    assert won == board('target')
    commit(won)
    expect(ui('#counter')).to_have_text('Слои: 1 из 1')
    play('undo')
    assert board() == '....'
    play('redo')
    page.reload()
    assert board() == won
    expect(ui('#album-IA-0003')).to_contain_text('✓')

    # Five by five artwork with a correct overlap and unchanged wrong ink.
    jump = ui('#album-order-number')
    jump.fill('22')
    jump.press('Enter')
    play('p-header', 'press', 'p-ledger')
    preview('...../...../...../#...#/##.##', 'O')
    play('trial-close')
    assert seen == {'fixed', 'spoiled', 'changed', 'same', 'wrong', 'outside'}, seen

    # Both permanent impressions survive a bad trial, exhausted budget and undo.
    saved_campaign = board()
    campaign = page.evaluate('Object.entries(localStorage).sort()')
    play('studio-open', 'restore-6')
    base = board()
    assert base == 'BBBBBBBBK..KKKKK'
    expect(ui('.plate.locked:disabled')).to_have_count(2)
    expect(ui('#undo')).to_be_disabled()
    play('p-c')
    commit(preview('#.../#.../..../#...', 'O'))
    play('p-b')
    saved = page.evaluate(SNAPSHOT)
    preview('#.#./#.#./..../#.#.', 'O')
    play('trial-turn')
    check('#.#./#.#./..../#.#.', 'O', 2)
    play('trial-close')
    assert page.evaluate(SNAPSHOT) == saved
    commit(preview('#.#./#.#./..../#.#.', 'O'))
    expect(ui('#counter')).to_have_text('Запас: 0 из 2')
    unavailable('try-print')
    play('undo', 'undo')
    assert board() == base
    expect(ui('#undo')).to_be_disabled()
    expect(ui('.plate.locked:disabled')).to_have_count(2)
    assert page.evaluate('Object.entries(localStorage).sort()') == campaign

    play('to-studio', 'restore-2', 'p-a')
    preview('##../#.../..../....', 'O')
    play('trial-turn')
    commit(check('##../#.../..../....', 'O', 1))
    expect(ui('#stamp')).to_have_text('Восстановлено')
    page.reload()
    assert board() == board('target')
    play('back-to-order')
    assert board() == saved_campaign
    assert not errors, errors
    print(width, 'touch' if touch else 'keyboard', 'trial, angle, audio, save, undo, fixed layers passed', flush=True)
    page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=ROOT / 'dist')
    parser.add_argument('--channel', default=os.environ.get('SMOKE_CHANNEL', 'chromium'))
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), args.dist
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=None if args.channel == 'bundled' else args.channel)
        try:
            for w in (320, 1280):
                run(browser, args.dist.resolve(), w)
        finally:
            browser.close()
