"""Play the first six orders and a restoration, then check the offline poster gallery."""
import argparse
from pathlib import Path
from urllib.parse import unquote_to_bytes, urlsplit
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'

# Observe native calls, including very short animations that may finish before
# Playwright receives the click result. Do not replace playback or seed storage.
PROBE = """() => {
    window.effects = [];
    window.cues = [];
    const animate = Element.prototype.animate, start = AudioBufferSourceNode.prototype.start;
    Element.prototype.animate = function(...args) {
        const a = animate.apply(this,args);
        if (this.id === 'poster') effects.push(a.effect.getTiming().duration);
        return a;
    };
    AudioBufferSourceNode.prototype.start = function(...args) {
        start.apply(this,args);
        const b = this.buffer;
        if (b && b.getChannelData(0).some(x => Math.abs(x) > .001))
            cues.push(Math.round(b.duration*1000));
    };
}"""

# Rely exclusively on the visible hint, angle and plate buttons.
PLAY = r"""count => {
    const node = id => document.getElementById(id);
    function click(id) {
        const b = node(id);
        if (!b || b.disabled || !b.getClientRects().length) throw Error('Unavailable '+id);
        b.click();
    }
    const titles = [];
    for (let i=0; i<count; i++) {
        if (i) click('next');
        if (!node('poster-win').hidden) throw Error('Premature poster');
        for (let n=0; n<6 && !node('hint').disabled; n++) {
            click('hint');
            click('hint');
            const turn = node('live').textContent.match(/\((\d+)°\)/)?.[1];
            click(document.querySelector('#plates .suggested').id);
            const ready = () => node('inspect').textContent.includes('», '+turn+'°');
            for (let j=0; j<4 && !ready(); j++) click('rotate');
            if (!ready()) throw Error('Unreachable turn');
            click('press');
        }
        if (node('poster-win').hidden || node('warning').textContent) throw Error('Missing win or save');
        titles.push(node('title').textContent);
    }
    return titles;
}"""

LAYOUT = """async () => {
    const d = document.getElementById('exhibit'), poster = d.querySelector('#poster');
    await Promise.all([...d.querySelectorAll('img')].map(img => img.decode()));
    await Promise.all(d.getAnimations({subtree:true}).map(a=>a.finished));
    const box = d.getBoundingClientRect(), y = d.scrollTop;
    if (!d.open || box.left<0 || box.top<0 || box.right>innerWidth || box.bottom>innerHeight ||
        d.scrollWidth>d.clientWidth || document.documentElement.scrollWidth>innerWidth)
        throw Error('Gallery overflow');
    if (poster.naturalWidth!==1440 || poster.naturalHeight!==1920) throw Error('Missing poster');
    for (const el of d.querySelectorAll('button,a,select,img')) {
        if (!el.getClientRects().length) continue;
        el.scrollIntoView({block:'nearest',behavior:'instant'});
        const r = el.getBoundingClientRect();
        if (!el.matches('img') && (r.width<44 || r.height<44)) throw Error('Small target '+el.id);
        if (r.left<box.left || r.right>box.right || r.top<box.top || r.bottom>box.bottom ||
            !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
            throw Error('Covered or clipped '+el.outerHTML.slice(0,48));
    }
    d.scrollTop = y;
    // Check the displayed image itself. A valid data URL may still render blank.
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    ctx.drawImage(poster,0,0,30,40);
    const pixels=ctx.getImageData(0,0,30,40).data;
    let light=0, dark=0;
    for(let i=0;i<pixels.length;i+=4) {
        if(pixels[i+3]!==255)throw Error('Transparent poster');
        if(pixels[i]>220 && pixels[i+1]>200)light++;
        if(pixels[i]<90 && pixels[i+1]<120)dark++;
    }
    if(light<100 || dark<20 || getComputedStyle(poster).opacity!=='1')throw Error('Blank or dimmed poster');
}"""


def verify(browser, dist, width, animated):
    mobile = width == 320
    page = browser.new_page(viewport={'width':width,'height':640 if mobile else 860}, has_touch=mobile,
                            reduced_motion='no-preference' if animated else 'reduce', accept_downloads=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('('+PROBE+')()')
    page.set_default_timeout(10000)
    find = page.locator

    def serve(route):
        url = route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=dist / (urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()

    def click(key):
        button = find('#'+key)
        if key in ('poster-open', 'poster-win'):
            rect = button.bounding_box()
            assert rect and min(rect['width'], rect['height']) >= 44, (key, rect)
        if mobile:
            button.tap()
        else:
            button.click()

    def snapshot():
        return page.evaluate('() => [Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]')

    def download(filename, title):
        src = find('#poster').get_attribute('src')
        assert src.startswith('data:image/svg+xml')
        with page.expect_download() as pending:
            click('save-print')
        file = pending.value
        assert file.suggested_filename == filename
        raw = file.path().read_bytes()
        assert raw == unquote_to_bytes(src.split(',',1)[1])
        svg = ElementTree.fromstring(raw)
        assert svg.attrib['viewBox'] == '0 0 720 960'
        label = svg.findtext('{*}title')
        assert label.startswith(title+' · ') and label.endswith('№ '+filename[-8:-4]), label
        file.delete()

    def focus_visible():
        # Changing thumbnails previously reset the scroll offset to zero, leaving
        # keyboard focus behind the lower edge of the small-screen dialog.
        assert page.evaluate('''() => {
            const active=document.activeElement, d=document.getElementById('exhibit');
            const r=active.getBoundingClientRect(), box=d.getBoundingClientRect();
            return d.contains(active) && r.top>=box.top && r.bottom<=box.bottom &&
                active.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }'''), page.evaluate('document.activeElement.id')

    def current(index):
        expect(find('#print-position')).to_have_text(f'{index+1} из {len(titles)}')
        expect(find('#print-title')).to_have_text(titles[index])
        edition = f'Заказ {index+1}' if index < 6 else 'Реставрация 1'
        expect(find('#print-number')).to_have_text(edition)
        expect(find('#print-strip button')).to_have_count(5)
        expect(find('#print-strip [aria-pressed=true]')).to_have_count(1)
        expect(find('#print-thumb-'+str(index))).to_have_attribute('aria-pressed','true')
        assert find('#poster').get_attribute('alt').startswith(titles[index]+'. ')
        assert find('#prev-print').is_disabled() == (index == 0)
        assert find('#next-print').is_disabled() == (index == len(titles)-1)
        assert find('#poster').get_attribute('src') == find('#save-print').get_attribute('href')

    page.route('**/*', serve)
    page.goto(ORIGIN)
    initial = snapshot()
    assert not initial[0]
    click('poster-open')
    expect(find('#print-number')).to_have_text('Образец')
    for selector in ('#save-print','#print-strip','#shelf'):
        expect(find(selector)).to_be_hidden()
    assert find('#prev-print').is_disabled() and find('#next-print').is_disabled()
    page.evaluate(LAYOUT)
    assert page.evaluate('effects') == ([520] if animated else [])
    assert page.evaluate('cues') == []
    page.keyboard.press('Escape')
    expect(find('#exhibit')).to_be_hidden()
    assert initial == snapshot()

    titles = page.evaluate(PLAY, 6)
    assert find('#progress').evaluate('p=>p.value') == 6
    click('sound')
    saved = snapshot()
    click('poster-win')
    current(5)
    expect(find('#shelf')).to_be_hidden()
    page.wait_for_function('cues.includes(735)')
    click('prev-print')
    current(4)
    page.wait_for_function('cues.includes(135)')
    click('next-print')
    current(5)
    assert page.evaluate('effects') == ([520,520,215,215] if animated else [])
    download('inkfold-0006.svg', titles[5])
    click('exhibit-close')
    assert saved == snapshot()

    # An unfinished sheet has no poster, so the album starts at the first win.
    click('next')
    expect(find('#poster-win')).to_be_hidden()
    saved = snapshot()
    click('poster-open')
    current(0)
    click('exhibit-close')
    assert saved == snapshot()
    click('studio-open')
    click('restore-1')
    titles.extend(page.evaluate(PLAY, 1))
    saved = snapshot()
    click('poster-win')
    current(6)
    page.evaluate(LAYOUT)
    download('restoration-0001.svg', titles[6])
    click('print-thumb-2')
    current(2)
    focus_visible()
    page.keyboard.press('ArrowLeft')
    current(1)
    focus_visible()
    page.keyboard.press('ArrowRight')
    current(2)
    page.keyboard.press('ArrowRight')
    current(3)
    shelf = find('#print-select')
    expect(shelf.locator('option')).to_have_count(2)
    shelf.focus()
    shelf.select_option(index=1)
    current(6)
    focus_visible()
    shelf.select_option(index=0)
    focus_visible()
    current(0)
    page.evaluate(LAYOUT)
    assert saved == snapshot()
    page.reload()
    assert saved == snapshot()
    click('poster-win')
    current(6)
    click('exhibit-close')
    expect(find('#print-strip button')).to_have_count(0)
    assert not find('#poster').get_attribute('src')
    assert not find('#save-print').get_attribute('href')
    assert saved == snapshot()
    assert not errors, errors
    page.close()
    print(width,'animated' if animated else 'reduced','sample, six orders, restoration, two SVGs, sound, reload passed',flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path(__file__).resolve().parents[1] / 'dist')
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), 'Run npm run build first'
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=args.channel)
        for width in (320,1280):
            for animated in (True,False):
                verify(browser,args.dist.resolve(),width,animated)
        browser.close()
