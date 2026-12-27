"""Play a real proof and test interruption, manual seeking and reduced motion."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'
TRACE = """
window.flips = [];
window.sounds = [];
const animate = Element.prototype.animate, start = AudioBufferSourceNode.prototype.start;
Element.prototype.animate = function(...args){
    const a=animate.apply(this,args);
    if(this.matches('#enlarged .grid')) flips.push(a.effect.getTiming().duration);
    return a;
};
AudioBufferSourceNode.prototype.start = function(...args){
    sounds.push(Math.round(this.buffer.duration * 1000));
    return start.apply(this,args);
};
"""
SNAPSHOT = """() => [localStorage.getItem('inkfold.v1.primary'),localStorage.getItem('inkfold.v1.backup'),
    document.querySelector('#counter').textContent,document.querySelector('#sheet').textContent]"""


def run(browser, dist, width, animated):
    page = browser.new_page(viewport={'width': width, 'height': 760}, service_workers='block',
                            reduced_motion='no-preference' if animated else 'reduce')
    page.add_init_script(TRACE)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route(ORIGIN+'**', lambda r: r.fulfill(path=dist / (urlsplit(r.request.url).path[1:] or 'index.html')))
    page.goto(ORIGIN)
    by = page.locator
    player = by('#play-layers')
    current = by('#layers button[aria-pressed=true]')

    def hit(*ids):
        for name in ids:
            by('#'+name).click()

    def stopped():
        expect(player).to_have_attribute('aria-pressed', 'false')

    def play_from(label):
        # Capture the initial layer in the click itself. A slow automation
        # round trip may return after the 900 ms timer has already advanced.
        player.evaluate("""b=>{window.firstFrame=null;b.addEventListener('click',()=>{
            window.firstFrame=[document.querySelector('#layers button[aria-pressed=true]').textContent,
                b.getAttribute('aria-pressed')];
        },{once:true})}""")
        hit('play-layers')
        assert page.evaluate('window.firstFrame') == [label, 'true']

    def quiet():
        page.evaluate("window.sounds=[];window.flips=[]")
        page.wait_for_timeout(1100)
        assert page.evaluate("!sounds.includes(265) && !flips.length")

    hit('sound', 'compare')
    expect(player).not_to_be_visible()
    hit('close-proof', 'press', 'next', 'p-tower', 'press', 'p-square', 'press')
    original = page.evaluate(SNAPSHOT)
    hit('compare')
    expect(by('#layers button')).to_have_count(3)
    expect(by('#layer-description')).to_contain_text('Слой 2')
    page.evaluate("window.sounds=[];window.flips=[]")
    play_from('Чистый лист')
    stopped()
    expect(current).to_have_attribute('aria-label', by('#layers button').last.get_attribute('aria-label'))
    assert page.evaluate('sounds.filter(ms=>ms===265).length') == 3
    assert page.evaluate('flips') == ([140]*3 if animated else [])
    # Pause and resume, then take over by selecting a layer.
    page.evaluate("window.play=document.getElementById('play-layers');play.click();play.click()")
    stopped()
    quiet()
    page.evaluate("play.click();document.querySelectorAll('#layers button')[1].click()")
    stopped()
    expect(by('#layer-description')).to_contain_text('Слой 1')
    quiet()
    page.evaluate("play.click();window.dispatchEvent(new Event('xsen-channel-pause'))")
    stopped()
    quiet()
    hit('play-layers')
    page.keyboard.press('Escape')
    expect(by('#proof')).to_be_hidden()
    quiet()
    assert page.evaluate(SNAPSHOT) == original
    hit('studio-open', 'restore-1', 'p-b', 'press', 'compare')
    play_from('Основа')
    stopped()
    expect(by('#differences')).to_contain_text('Все клетки совпадают')
    hit('close-proof')
    assert not errors, errors
    page.close()
    print(width, 'animated' if animated else 'reduced', 'proof, sound, seek, pause, close, storage, restoration OK', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel)
        try:
            run(browser, args.dist.resolve(), 320, False)
            run(browser, args.dist.resolve(), 1280, True)
        finally:
            browser.close()
