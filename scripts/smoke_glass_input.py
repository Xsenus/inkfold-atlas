"""Test ring geometry, pointer capture, keyboard control and real Web Audio in a built game."""
import argparse
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'

# Observe actual sources and the browser-assigned pointer id without replacing any interaction.
PROBE = """
window.clips = [];
window.lost = 0;
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this, args);
    window.lastContext = this.context;
    const b = this.buffer;
    clips.push({ctx:this.context, ms:Math.round(b.duration*1000),
        signal:b.getChannelData(0).some(x => Math.abs(x) > .01)});
};
document.addEventListener('pointerdown', e => {
    if (e.target.id === 'rose') window.pointer = e.pointerId;
}, true);
document.addEventListener('lostpointercapture', e => { if (e.target.id === 'rose') lost++; }, true);
"""

# Measure the centres of the visible badges in the SVG coordinate system.
# Neither inline transform strings nor the stored puzzle state are the geometric oracle.
GEOMETRY = """() => {
    const svg = document.querySelector('#rose svg');
    const inverse = svg.getScreenCTM().inverse();
    return Array.from(svg.querySelectorAll('.rose-marker'), marker => {
        const circle = marker.querySelector('circle'), box = circle.getBoundingClientRect();
        const centre = new DOMPoint(box.x+box.width/2, box.y+box.height/2).matrixTransform(inverse);
        const label = marker.querySelector('text');
        const pose = inverse.multiply(label.getScreenCTM());
        const matrix = inverse.multiply(circle.getScreenCTM());
        return {x:centre.x, y:centre.y, radius:circle.r.baseVal.value*Math.hypot(matrix.a,matrix.b),
                label:label.textContent, upright:Math.abs(pose.b)<.001 && pose.a>.98};
    });
}"""


def exercise(browser, dist, width, touch):
    page = browser.new_page(viewport={'width':width, 'height':568 if touch else 900},
                            reduced_motion='reduce' if touch else 'no-preference',
                            has_touch=touch, service_workers='block')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(5000)
    page.add_init_script(PROBE)

    def serve(route):
        if not route.request.url.startswith(ORIGIN):
            errors.append(route.request.url)
            route.abort()
            return
        path = urlsplit(route.request.url).path[1:] or 'index.html'
        route.fulfill(path=dist / path)

    page.route('**/*', serve)
    page.goto(ORIGIN)
    cdp = page.context.new_cdp_session(page)
    find = page.locator
    rose = find('#rose')
    mute = find('#glass-sound')

    def click(selector):
        button = find(selector)
        if touch and selector in ('#glass-open', '#glass-sound'):
            button.tap()
        else:
            button.click()

    def board(moves, sectors, values):
        expect(find('#glass-moves')).to_have_text(re.compile(r'^Ходы\s+'+str(moves)+r'\s*/'))
        page.wait_for_function("""Array.from(document.querySelectorAll('.rose-track,.rose-marker text'))
            .every(el => !el.getAnimations().length)""")
        markers = page.evaluate(GEOMETRY)
        assert len(markers) == len(values)
        scale = min(1.55, 159/(40*len(values)))
        for i, (m, step) in enumerate(zip(markers, values)):
            r = 49 + 159*(i+.5)/len(values)
            angle = step*math.tau/sectors
            error = math.hypot(m['x']-r*math.sin(angle), m['y']+r*math.cos(angle))
            assert error < .2 and abs(m['radius']-12.5*scale)<.2, (width, moves, i, values, m)
            assert m['upright'] and m['label'] == str(i+1), m

    def audio(expected):
        if expected is not None:
            page.wait_for_function('clips.length > 0')
        clips = page.evaluate('clips.splice(0).map(c => c.signal && c.ms)')
        assert clips == ([] if expected is None else [expected]), (width, expected, clips)

    def press(key):
        rose.focus()
        page.keyboard.press(key)

    def drag(ring, rings, degrees, cancel=None):
        rose.scroll_into_view_if_needed()
        box = rose.bounding_box()
        cx, cy = box['x']+box['width']/2, box['y']+box['height']/2
        radius = box['width']*(49+159*(ring+.5)/rings)/468

        def point(angle):
            return {'x':cx+radius*math.cos(math.radians(angle)),
                    'y':cy+radius*math.sin(math.radians(angle))}

        def finger(kind, location=None):
            cdp.send('Input.dispatchTouchEvent', {'type':kind, 'touchPoints':[location] if location else []})

        # Cross atan2's seam deliberately in both directions.
        start = 174 if degrees > 0 else -174
        a = point(start)
        # Follow the arc, including long gestures that wrap beyond half a turn.
        count = math.ceil(abs(degrees)/40)
        arc = [point(start+degrees*(i+1)/count) for i in range(count)]
        previous = page.evaluate(GEOMETRY)[ring]
        lost = page.evaluate('lost')
        if touch:
            finger('touchStart', a)
            for b in arc:
                finger('touchMove', b)
        else:
            page.mouse.move(**a)
            page.mouse.down()
            for b in arc:
                page.mouse.move(**b, steps=3)
        if abs(degrees) > 10:
            page.wait_for_function("""() => document.querySelector('#rose').hasPointerCapture(window.pointer)""")
            page.wait_for_function("([index,prev]) => { const m=("+GEOMETRY+")()[index]; "
                                   "return Math.hypot(m.x-prev.x,m.y-prev.y)>10; }", arg=[ring,previous])
        if cancel == 'pause':
            page.evaluate("dispatchEvent(new Event('xsen-channel-pause'))")
            page.wait_for_function("lastContext.state === 'closed'")
        elif cancel == 'visibility':
            # Headless Chromium keeps all tabs visible. Exercise the same cancellation listener.
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        elif cancel == 'capture':
            page.evaluate("document.querySelector('#rose').releasePointerCapture(window.pointer)")
        if touch:
            finger('touchCancel' if cancel == 'touch' else 'touchEnd')
        else:
            page.mouse.up()
        if cancel == 'capture':
            page.wait_for_function('before => lost > before', arg=lost)

    click('#glass-open')
    expect(mute).to_have_attribute('aria-pressed','false')
    audio(None)
    click('#glass-sound')
    audio(115)
    click('#rose-2')
    audio(620)
    board(0, 6, [1,5])
    # A complete sweep still advances by only one sector, in its original direction.
    for i, (degrees,loc) in enumerate([(245,[2,5]),(-245,[1,5]),(407,[2,5]),(-407,[1,5])],1):
        drag(0, 2, degrees)
        board(i, 6, loc)
        audio(250)
    click('#glass-reset')
    audio(455)
    board(0, 6, [1,5])
    drag(0, 2, 3)
    board(0, 6, [1,5])
    for reason in ['pause', 'visibility', 'capture'] + (['touch'] if touch else []):
        drag(0, 2, 42, reason)
        board(0, 6, [1,5])
        expect(find('#glass-undo')).to_be_disabled()
        audio(None)

    for moves, (ring, degrees, expected) in enumerate([
        (0, 42, [2,5]), (0, -42, [1,5]), (1, -42, [1,4]), (1, 42, [1,5])
    ], start=1):
        drag(ring, 2, degrees)
        board(moves, 6, expected)
        audio(250)
    click('#glass-undo')
    board(3, 6, [1,4])
    audio(250)
    click('#glass-redo')
    board(4, 6, [1,5])
    audio(250)
    press('ArrowUp')
    expect(find('#ring-1')).to_have_attribute('aria-pressed','true')
    page.keyboard.press('ArrowLeft')
    board(5, 6, [0,5])
    audio(445)
    page.keyboard.press('ArrowDown')
    expect(find('#ring-2')).to_have_attribute('aria-pressed','true')
    page.keyboard.press('ArrowRight')
    board(6, 6, [0,0])
    audio(1135)
    expect(find('#glass-next')).to_be_focused()
    click('#glass-undo')
    board(5, 6, [0,5])
    audio(250)

    page.reload()
    expect(find('#glass-id')).to_have_text('Витраж 02')
    expect(mute).to_have_attribute('aria-pressed','true')
    board(5, 6, [0,5])
    audio(None)
    click('#glass-redo')
    page.wait_for_function('clips.length===1')
    click('#glass-sound')
    page.wait_for_function("clips[0].ctx.state==='closed'")
    audio(1135)
    click('#glass-undo')
    board(5, 6, [0,5])
    audio(None)
    page.reload()
    expect(mute).to_have_attribute('aria-pressed','false')
    board(5, 6, [0,5])
    click('#glass-redo')
    board(6, 6, [0,0])
    audio(None)
    click('#glass-sound')
    audio(115)
    click('#glass-back')
    audio(325)

    # Opposed gears, then a third independent ring in the next chapter.
    click('#rose-5')
    board(0, 6, [2,5])
    audio(620)
    drag(0, 2, 45)
    board(1, 6, [3,4])
    audio(250)
    click('#glass-back')
    audio(325)
    click('#glass-more')
    audio(325)
    click('#rose-7')
    board(0, 8, [1,0,6])
    audio(620)
    drag(2, 3, 32)
    board(1, 8, [1,0,7])
    audio(250)
    click('#glass-back')
    audio(325)
    click('#glass-more')
    audio(325)
    click('#rose-13')
    board(0, 10, [9,0,4,8])
    audio(620)
    drag(3, 4, 28)
    board(1, 10, [9,0,3,9])
    audio(250)
    click('#glass-close')
    expect(find('#sound')).to_have_attribute('aria-pressed','true')
    assert not errors, errors
    page.close()
    print(width, 'touch' if touch else 'mouse', 'ring geometry, long drags, cancellation, arrows, audio, mute and reload passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel)
        try:
            print(args.channel, browser.version)
            for width in (320,1280):
                exercise(browser, args.dist.resolve(), width, width == 320)
        finally:
            browser.close()
