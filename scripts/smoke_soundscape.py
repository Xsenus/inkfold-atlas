"""Check the built game's opt-in ambience with real Web Audio and local assets."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ORIGIN = 'http://localhost/'
# Observe the browser's sources without mocking activation, playback or the audio clock.
PROBE = """
const started = AudioBufferSourceNode.prototype.start;
const stopped = AudioBufferSourceNode.prototype.stop;
window.sounds = [];
AudioBufferSourceNode.prototype.start = function(...args) {
    const b = this.buffer;
    const item = {
        source:this, ctx:this.context, loop:this.loop, stereo:b.numberOfChannels===2,
        duration:Math.round(b.duration*1000), signal:b.getChannelData(0).some(x => Math.abs(x) > .001)
    };
    this.addEventListener('ended', () => item.ended = true);
    started.apply(this, args);
    sounds.push(item);
};
AudioBufferSourceNode.prototype.stop = function(...args) {
    stopped.apply(this, args);
    const item = sounds.find(x => x.source === this);
    if (item) item.stopped = true;
};
window.playing = () => sounds.filter(s => s.ctx.state === 'running' && !s.ended && !s.stopped);
"""


def check(page, dist):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(PROBE)

    def serve(route):
        url = route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=dist / (urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()

    page.route('**/*', serve)
    page.set_default_timeout(7000)
    page.goto(ORIGIN)
    sound = page.locator('#sound')
    ambience = page.locator('#ambience')
    expect(ambience).to_be_disabled()
    assert page.evaluate('sounds.length === 0')
    sound.click()
    page.wait_for_function('sounds.length > 0')
    assert page.evaluate('sounds.every(s => !s.loop && !s.stereo && s.signal)')
    ambience.click()

    def room(count):
        page.wait_for_function("""n => sounds.filter(s => s.loop).length === n
            && playing().filter(s => s.loop).length === 1
            && playing().filter(s => s.stereo).length === 1""", arg=count)
        assert page.evaluate('sounds.every(s => s.signal)')

    room(1)
    # One natural event ends on its own. The next must be scheduled exactly once.
    page.wait_for_function('sounds.filter(s => s.stereo).length >= 2')
    room(1)
    for count, number in enumerate((9, 17), start=2):
        order = page.locator('#album-order-number')
        order.fill(str(number))
        order.press('Enter')
        room(count)
    page.locator('#compare').click()
    page.wait_for_function('sounds.some(s => s.duration === 315)')
    page.locator('#close-proof').click()
    order.fill('4')
    order.press('Enter')
    room(4)
    page.locator('#press').click()
    page.locator('#album-IA-0002').click()
    page.locator('#leave').click()
    page.wait_for_function('sounds.some(s => s.duration === 365)')
    page.locator('#draft-open').click()
    page.locator('#draft-select').select_option(index=1)
    page.locator('#draft-apply').click()
    page.wait_for_function('sounds.some(s => s.duration === 455)')
    room(4)
    page.locator('#studio-open').click()
    page.locator('#restore-1').click()
    page.wait_for_function('sounds.filter(s => s.duration === 455).length === 2')
    room(4)

    page.evaluate("dispatchEvent(new Event('xsen-channel-pause'))")
    page.wait_for_function('sounds.every(s => s.ctx.state === "closed")')
    expect(ambience).to_have_attribute('aria-pressed', 'true')
    page.reload()
    expect(ambience).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('sounds.length === 0')
    page.locator('#compare').click()
    room(1)
    page.locator('#close-proof').click()
    ambience.click()
    page.wait_for_function('playing().every(s => !s.loop && !s.stereo)')
    assert page.evaluate('sounds[0].ctx.state === "running"')
    sound.click()
    page.wait_for_function('sounds.every(s => s.ctx.state === "closed")')
    page.reload()
    expect(ambience).to_be_disabled()
    sound.click()
    page.wait_for_function('sounds.length > 0')
    expect(ambience).to_have_attribute('aria-pressed', 'false')
    assert page.evaluate('sounds.every(s => !s.loop && !s.stereo)')
    assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path(__file__).resolve().parents[1] / 'dist')
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        try:
            check(browser.new_page(service_workers='block'), args.dist.resolve())
            print(args.channel, browser.version, 'opt-in, three rooms, comparison, drafts, restoration, pause, mute and reload passed')
        finally:
            browser.close()
