"""Open, stamp and save artwork from the actual game, including its single-file build."""
import argparse
from pathlib import Path
from struct import unpack
from playwright.sync_api import expect, sync_playwright
from smoke_hand_roll import PROBE


def check(browser, args, width):
    touch=width<500
    page=browser.new_page(viewport={'width':width,'height':740 if touch else 920},has_touch=touch,
                          is_mobile=touch,offline=True,reduced_motion='reduce' if width==320 else 'no-preference')
    page.set_default_timeout(5500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('('+PROBE+')()')
    page.add_init_script("""(()=>{
        window.tears=[];
        const original=Element.prototype.animate;
        Element.prototype.animate=function(f,o){
          if(this.id==='post-paper'&&o.duration===360)tears.push(f.length);
          return original.call(this,f,o);
        }
    })()""")
    if args.served:
        page.route('**/*',lambda r:r.fulfill(path=args.file.resolve()) if r.request.url=='http://localhost/' else r.abort())
        page.goto('http://localhost/')
    else:
        page.goto(args.file.resolve().as_uri())
    find=page.locator
    room=find('#post')
    def play(*keys):
        for key in keys:
            b=find('#'+key)
            if touch:
                b.tap()
            else:
                b.press('Enter')
    def settle():
        page.evaluate("""async()=>{
          await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished));
        }""")
        assert room.evaluate('e=>e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth')
    def storage():
        return page.evaluate('JSON.stringify([localStorage,sessionStorage])')
    def export(name):
        # Unlike tap(), press('Enter') can run while new SVG plates are
        # still decoding and the save button is disabled.
        expect(find('#post-save')).to_be_enabled()
        with page.expect_download() as d:
            play('post-save')
        assert d.value.suggested_filename==name
        raw=d.value.path().read_bytes()
        assert raw[:8]==b'\x89PNG\r\n\x1a\n' and unpack('>II',raw[16:24])==(1440,960)
        if args.report and width==1280:
            d.value.save_as(args.report/name)
        return raw
    play('sound','post-open')
    expect(find('#post-save')).to_be_hidden()
    expect(find('#post-count')).to_have_text('Собрано 0 из 8')
    play('post-prev')
    expect(find('#post-series')).to_have_value('130')
    play('post-next','post-go','press')
    before=storage()
    play('post-win')
    expect(find('#post-series option')).to_have_count(131)
    expect(find('#post-count')).to_have_text('Собрано 1 из 8')
    expect(find('#post-save')).to_be_enabled()
    page.wait_for_function('rollSounds.includes(760)')
    settle()
    if args.report:
        room.screenshot(path=args.report/f'postage-{width}.png')
    struck=export('atlas-0001-post.png')
    page.wait_for_function('rollSounds.includes(360)')
    assert page.evaluate('tears')==([] if width==320 else [4])
    play('post-seal')
    expect(find('#post-ink')).to_be_hidden()
    clean=export('atlas-0001.png')
    assert struck!=clean
    play('post-seal')
    page.wait_for_function('rollSounds.includes(214)')
    assert export('atlas-0001-post.png')==struck
    assert storage()==before
    first=find('#post-list button').first
    first.press('ArrowUp')
    expect(find('#post-number')).to_have_text('Заказ № 5')
    expect(find('#post-save')).to_be_hidden()
    find('#post-list button:focus').press('End')
    expect(find('#post-number')).to_have_text('Заказ № 8')
    find('#post-list button:focus').press('Home')
    expect(first).to_be_focused()
    first.press('ArrowRight')
    settle()
    play('post-go','p-tower','press','post-open')
    expect(find('#post-title')).to_have_text('Башня на площади')
    # A visit never discards the open sheet while the choice is pending.
    draft=storage()
    first.press('ArrowRight')
    play('post-go')
    expect(find('#switch-order')).to_be_visible()
    play('stay')
    assert storage()==draft
    expect(find('#counter')).to_have_text('Слои: 1 из 2')
    play('p-square','press','post-win')
    expect(find('#post-count')).to_have_text('Собрано 2 из 8')
    expect(find('#post-number')).to_have_text('Заказ № 2')
    find('#post-series').select_option('125')
    play('post-go','p-b','press','post-win')
    expect(find('#post-number')).to_have_text('Реставрация № 1')
    assert export('atlas-r0001-post.png')!=struck
    play('post-close','back-to-order')
    page.reload()
    play('post-open')
    expect(find('#post-count')).to_have_text('Собрано 2 из 8')
    page.keyboard.press('Escape')
    expect(room).to_be_hidden()
    expect(find('#post-open')).to_be_focused()
    assert not errors,errors
    print(width,'offline postage, pixels, audio, keyboard, draft protection and restore passed',flush=True)
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--file',type=Path,default=Path('offline-dist/inkfold-atlas.html'))
    parser.add_argument('--served',action='store_true',help='Serve local HTML in memory if file URLs are disabled')
    parser.add_argument('--channel',default='chromium')
    parser.add_argument('--report',type=Path)
    args=parser.parse_args()
    if args.report:
        args.report.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel)
        for width in (320,390,768,1280):
            check(browser,args,width)
        browser.close()
