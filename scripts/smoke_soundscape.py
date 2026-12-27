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
const connectSource = AudioBufferSourceNode.prototype.connect;
const mix = new WeakMap();
AudioBufferSourceNode.prototype.connect = function(output, ...ports) {
    mix.set(this, output.gain);
    return connectSource.call(this, output, ...ports);
};
window.sounds = [];
AudioBufferSourceNode.prototype.start = function(...args) {
    const b = this.buffer;
    const item = {
        source:this, ctx:this.context, loop:this.loop, stereo:b.numberOfChannels===2, gain:mix.get(this),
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
window.level = (loop, v) => Math.abs(sounds.findLast(s => !s.stereo && s.loop === loop)?.gain.value - v) < .001;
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
    mix = page.locator('#mix-open')
    close_mix = page.locator('#preferences-close')
    effects, air = page.locator('#effects-volume'), page.locator('#room-volume')
    expect(ambience).to_be_disabled()
    mix.click()
    expect(effects).to_have_value('100')
    expect(air).to_have_value('100')
    close_mix.click()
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
    mix.click()
    effects.press('Home')
    # Browsers can stop updating gain.value while a bus has no active sources.
    expect(effects).to_have_value('0')
    page.wait_for_function('level(true, 1) && playing().every(s => s.loop || s.stereo)')
    close_mix.click()
    page.locator('#routes-open').click()
    page.locator('#route-close').click()
    assert page.evaluate('!sounds.some(s => s.duration === 540)')
    mix.click()
    effects.fill('35')
    air.fill('50')
    page.wait_for_function('level(false, .35) && level(true, .5)')
    close_mix.click()
    page.locator('#routes-open').click()
    page.wait_for_function('sounds.some(s => s.duration === 540)')
    page.locator('#route-close').click()
    room(1)
    for count, number in enumerate((11, 17), start=2):
        order = page.locator('#album-order-number')
        order.fill(str(number))
        order.press('Enter')
        room(count)
        if number == 11:
            # A two-layer print wins a master badge. Only one press should play.
            for plate in ('tag', 'mark'):
                page.locator('#p-' + plate).click()
                page.locator('#press').press('Enter')
            page.wait_for_function('sounds.some(s => s.duration === 900)')
            assert page.evaluate('!sounds.some(s => s.duration === 780)')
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
    expect(effects).to_have_value('35')
    expect(air).to_have_value('50')
    assert page.evaluate('sounds.length === 0')
    page.locator('#compare').click()
    room(1)
    page.locator('#close-proof').click()
    page.wait_for_function('level(false, .35) && level(true, .5)')
    mix.click()
    air.press('Home')
    expect(air).to_have_value('0')
    page.wait_for_function('level(false, .35) && playing().every(s => !s.loop && !s.stereo)')
    air.press('End')
    room(2)
    close_mix.click()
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
            print(args.channel, browser.version, 'mix, map, master badge, three rooms, comparison, drafts, restoration, pause, mute and reload passed')
        finally:
            browser.close()
