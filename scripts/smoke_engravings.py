"""Solve all eighteen engravings via the built UI in fresh mobile and desktop profiles."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'
MINIMUM = (1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 8, 8, 9, 9, 10, 10)

# Observe real Web Audio sources and WAAPI effects, even if a slow runner misses a short animation.
PROBE = """
window.heard = [];
window.moved = [];
document.addEventListener('click', () => { heard.length = moved.length = 0; }, true);
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this, args);
    const b = this.buffer;
    heard.push({at:args[0], ms:Math.round(b.duration*1000), channels:b.numberOfChannels,
        signal:b.getChannelData(0).some(v => Math.abs(v) > .005)});
};
const animate = Element.prototype.animate;
Element.prototype.animate = function(...args) {
    const animation = animate.apply(this, args);
    if (this.matches('#artboard > .fragment')) {
        moved.push({i:Array.from(this.parentElement.children).indexOf(this),
                    ms:animation.effect.getTiming().duration,
                    transform:animation.effect.getKeyframes()[0].transform});
    }
    return animation;
};
"""

CAMPAIGN = """() => [localStorage.getItem('inkfold.v1.primary'),
    localStorage.getItem('inkfold.v1.backup'), document.querySelector('#title').textContent,
    Array.from(document.querySelectorAll('#sheet .cell'), c => c.textContent)]"""

GALLERY = """async () => {
    const urls = new Set();
    for (const picture of document.querySelectorAll('#prints .folio-image')) {
        const css = getComputedStyle(picture).backgroundImage;
        if (!picture.clientWidth || !picture.clientHeight || !css.startsWith('url('))
            throw Error('Missing picture on ' + picture.parentElement.id);
        const img = new Image();
        img.src = css.slice(4,-1).replace(/^"|"$/g,'');
        await img.decode();
        if (!img.naturalWidth || img.naturalHeight !== img.naturalWidth) throw Error('Invalid engraving');
        urls.add(css);
    }
    return urls.size;
}"""

BOARD = """n => {
    const board = document.querySelector('#artboard');
    const image = getComputedStyle(document.querySelector('#proof-print')).backgroundImage;
    if (!board.clientWidth || image === 'none' || board.getAttribute('role') !== 'img')
        throw Error('Missing board or proof');
    const tiles = Array.from(board.children);
    const pieces = tiles.map(t => Number(t.dataset.number));
    const rows = [];
    for (const [i,t] of tiles.entries()) {
        const p = pieces[i]-1, css = getComputedStyle(t);
        if (!t.clientWidth || !t.clientHeight || css.backgroundImage !== image ||
            Math.abs(parseFloat(css.backgroundPositionX) - p%n*100/(n-1)) > .01 ||
            Math.abs(parseFloat(css.backgroundPositionY) - Math.floor(p/n)*100/(n-1)) > .01)
            throw Error('Wrong background on fragment '+(i+1));
        if (i%n === 0) rows.push('Ряд '+(1+i/n)+'.');
        rows.push(pieces[i]);
    }
    const label = (board.classList.contains('peek')?'Образец. ':'')+rows.join(' ');
    if (board.getAttribute('aria-label') !== label) throw Error('Inaccessible tile order');
    return pieces;
}"""


def shifted(board, n, arrow):
    _, side, line = arrow.split('-')
    horizontal = side in ('left', 'right')
    positions = [int(line)*n+i if horizontal else i*n+int(line) for i in range(n)]
    delta = 1 if side in ('right', 'down') else -1
    result = board.copy()
    for k, pos in enumerate(positions):
        result[positions[(k+delta) % n]] = board[pos]
    return result, positions, horizontal


def run(browser, dist, width, animated):
    page = browser.new_page(viewport={'width': width, 'height': 800}, has_touch=not animated,
                            reduced_motion='no-preference' if animated else 'reduce', service_workers='block')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(6000)
    page.add_init_script(PROBE)

    def serve(route):
        if route.request.url.startswith(ORIGIN):
            path = urlsplit(route.request.url).path[1:] or 'index.html'
            route.fulfill(path=dist / path)
        else:
            errors.append(route.request.url)
            route.abort()

    page.route('**/*', serve)
    page.goto(ORIGIN)
    find = page.locator

    def click(selector):
        button = find(selector)
        if animated:
            button.click()
        else:
            button.tap()

    def layout():
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            ['folio', 'folio-player', 'folio-collection', 'easel'].every(id => {
                const el = document.getElementById(id);
                return el.scrollWidth <= el.clientWidth + 1;
            })"""), (width, find('#folio-title').text_content(), 'horizontal overflow')
        expect(find('#folio-notice')).to_be_empty()

    def audio(*durations):
        page.wait_for_function('n => heard.length >= n', arg=len(durations))
        clips = page.evaluate('heard')
        assert tuple(s['ms'] for s in clips) == durations and all(s['signal'] for s in clips), clips
        if len(clips) == 2:
            assert abs(clips[1]['at'] - clips[0]['at'] - .24) < .001, clips
        return clips[0]

    def gallery(done):
        expect(find('#folio-total')).to_have_text(f'Собрано {done} из 18')
        expect(find('#prints button')).to_have_count(18)
        expect(find('#prints .folio-seal')).to_have_count(done)
        # Opening cards rotate briefly into the dialog's padding. Measure the settled grid.
        page.wait_for_function("!document.querySelector('#prints').getAnimations({subtree:true}).length")
        for i in range(done):
            card = find('#prints button').nth(i)
            expect(card.locator('small')).to_contain_text(f'Рекорд {MINIMUM[i]}')
            expect(card.locator('.folio-seal')).to_have_text('★')
        layout()

    # Make real campaign progress first. Leave an unfinished print after one accepted order.
    click('#sound')
    click('#press')
    click('#next')
    click('#press')
    before = page.evaluate(CAMPAIGN)
    assert before[0] and 'IA-0001' in before[0] and 'IA-0002' in before[0]
    click('#folio-open')
    audio(620)
    gallery(0)
    assert page.evaluate(GALLERY) == 18
    titles = find('#prints button b').all_text_contents()
    assert len(set(titles)) == 18 and all(titles)
    click('#engraving-01')
    total = 0
    for i, minimum in enumerate(MINIMUM):
        n = 2 if i < 3 else 3 if i < 8 else 4
        target = list(range(1, n*n+1))
        expect(find('#folio-title')).to_have_text(titles[i])
        expect(find('#folio-goal')).to_have_text(f'Минимум {minimum}')
        expect(find('.rail button[aria-label]:enabled')).to_have_count(4*n)
        board = page.evaluate(BOARD, n)
        assert sorted(board) == target and board != target, (i, board)
        click('#folio-look')
        audio(285)
        assert page.evaluate(BOARD, n) == target
        expect(find('.rail button:enabled')).to_have_count(0)
        click('#folio-look')
        assert page.evaluate(BOARD, n) == board
        layout()

        for turn in range(1, minimum+1):
            click('#folio-hint')
            arrow = find('.rail button.guided')
            expect(arrow).to_have_count(1)
            expect(find('#artboard .guided')).to_have_count(n)
            expect(find('#folio-note')).to_contain_text(arrow.get_attribute('aria-label'))
            after, indices, horizontal = shifted(board, n, arrow.get_attribute('id'))
            click('.rail button.guided')
            clip = audio(240, 620) if turn == minimum else audio(240)
            assert clip['channels'] == (2 if horizontal else 1), clip
            effects = page.evaluate('moved')
            assert [a['i'] for a in effects] == (indices if animated else []), effects
            assert all(a['ms'] == 240 and 'translate' in a['transform'] for a in effects), effects
            expect(find('#folio-moves')).to_have_text(f'Ходов {turn}')
            assert page.evaluate(BOARD, n) == after, (i, turn, after)
            layout()
            if i == 1 and turn == 1:
                click('#folio-undo')
                audio(240)
                assert page.evaluate(BOARD, n) == board
                click('#folio-redo')
                audio(240)
                assert page.evaluate(BOARD, n) == after
                click('#folio-back')
                gallery(1)
                expect(find('#engraving-02 small')).to_contain_text('Продолжить')
                click('#engraving-02')
                page.reload()
                expect(find('#folio-player')).to_be_visible()
                expect(find('#folio-moves')).to_have_text('Ходов 1')
                assert page.evaluate(BOARD, n) == after
            board = after
            total += 1
        assert board == target, (i, board)
        expect(find('#folio-note')).to_contain_text('★ Собрано за минимум!')
        expect(find('#folio-best')).to_have_text(f'Рекорд {minimum}')
        expect(find('#folio-hint')).to_be_disabled()
        expect(find('.rail button:enabled')).to_have_count(0)
        if i == 17:
            expect(find('#folio-note')).to_contain_text('Вся коллекция готова.')
        click('#folio-next')

    assert total == 108
    gallery(18)
    click('#folio-close')
    assert page.evaluate(CAMPAIGN) == before
    page.reload()
    click('#folio-open')
    gallery(18)
    click('#folio-close')
    assert page.evaluate(CAMPAIGN) == before and not errors, errors
    page.close()
    print(width, 'animated' if animated else 'reduced', '18 engravings, 108 moves, sound, undo, reload and campaign passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path(__file__).resolve().parents[1] / 'dist')
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        try:
            print(args.channel, browser.version)
            for viewport in (320, 1280):
                run(browser, args.dist.resolve(), viewport, animated=viewport == 1280)
        finally:
            browser.close()
