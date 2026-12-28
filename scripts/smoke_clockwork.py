"""Play all clock prints through the same controls offered to the player."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


PLAY = """({start,end})=>{
  const id=s=>document.getElementById('clock-'+s);
  const pic=s=>[...id(s).querySelectorAll('.cell')].map(el=>el.textContent).join('');
  const press=b=>{
    if(!b || b.disabled || !b.getClientRects().length)throw Error('unavailable button');
    b.click();
  };
  const rows=[];
  for(let i=start;i<end;i++){
    const title=id('title').textContent;
    const check=(b,msg)=>{if(!b)throw Error((i+1)+' '+title+' '+msg)};
    const fits=()=>check(id('room').scrollWidth<=id('room').clientWidth+1,'dialog overflow');
    const minimum=Number(id('min').textContent.split(' ').at(-1));
    check(id('list').value===String(i),'position');
    check(minimum>=1 && minimum<=8,'published difficulty');
    check(id('undo').disabled,'unexpected draft');
    const target=pic('goal');
    check(target.length>=4,'target');
    fits();
    for(let j=0;j<minimum;j++){
      const proof=pic('sheet');
      check(proof!==target,'early acceptance');
      check([...target].filter((v,k)=>v!==proof[k]).length===id('sheet').querySelectorAll('.clock-miss').length,'compare');
      press(id('hint'));
      check(pic('sheet')===proof,'hint changed sheet');
      const marked=id('wheels').querySelectorAll('button.clock-tip');
      check(marked.length===1 && document.activeElement===marked[0],'hint focus');
      press(marked[0]);
    }
    check(pic('sheet')===target && !id('next').hidden,'mismatch');
    check(id('steps').textContent==='Ходы '+minimum,'moves');
    check(document.activeElement===id('next'),'win focus');
    press(id('undo'));
    check(pic('sheet')!==target,'undo');
    press(id('redo'));
    check(pic('sheet')===target && !id('next').hidden,'redo');
    check(id('list').selectedOptions[0].textContent.startsWith('★'),'record');
    fits();
    rows.push({title,minimum,target});
    if(i<85)press(id('next'));
  }
  return rows;
}"""


def play(browser, url, width, report):
    mobile=width==320
    page=browser.new_page(viewport={'width':width,'height':680 if mobile else 900},
                          has_touch=mobile,reduced_motion='reduce' if mobile else 'no-preference')
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.on('request',lambda r:errors.append(r.url) if not r.url.startswith(url) else None)
    page.goto(url)
    page.locator('#p-stamp').wait_for()
    def click(s):
        b=page.locator('#clock-'+s)
        if mobile:
            b.tap()
        else:
            b.click()
    def original():
        return page.evaluate("""()=>JSON.stringify(Object.keys(localStorage).sort()
          .filter(k=>!k.includes('.clock.v1.')).map(k=>[k,localStorage[k]]))""")
    before=original()
    click('open')
    expect(page.locator('#clock-list option')).to_have_count(86)
    picker=page.locator('#clock-list')
    if not mobile:
        picker.focus()
        page.keyboard.press('ArrowDown')
        expect(picker).to_be_focused()
        page.keyboard.press('ArrowDown')
        expect(picker).to_have_value('2')
        expect(picker).to_be_focused()
        page.keyboard.press('Home')
        expect(picker).to_have_value('0')
    click('forward')
    click('hint')
    page.locator('.clock-tip').press('Enter')
    expect(page.locator('#clock-steps')).to_have_text('Ходы 1')
    page.reload()
    expect(page.locator('#clock-steps')).to_have_text('Ходы 1')
    click('reset')
    click('prev')
    book=[]
    for start,end in [(0,8),(8,19),(19,55),(55,85),(85,86)]:
        if report:
            page.wait_for_timeout(650)
            page.locator('#clock-room').screenshot(path=report/f'clock-{width}-{start+1}.png')
        book+=page.evaluate(PLAY,dict(start=start,end=end))
    assert len(book)==len({r['target'] for r in book})==86
    assert sum(r['minimum'] for r in book)==341
    expect(page.locator('#clock-score')).to_have_text('Собрано 86 из 86')
    click('close')
    expect(page.locator('#clock-open')).to_be_focused()
    assert before==original()
    page.reload()
    expect(page.locator('#clock-room')).to_be_hidden()
    click('open')
    expect(page.locator('#clock-score')).to_have_text('Собрано 86 из 86')
    click('order')
    expect(page.locator('#clock-room')).to_be_hidden()
    expect(page.locator('#title')).to_have_text(book[-1]['title'])
    # An unfinished campaign print needs confirmation. Staying should keep
    # the clock intact and focus the button that opened the prompt.
    page.locator('#plates button:enabled').first.click()
    page.locator('#press').click()
    click('open')
    click('prev')
    click('order')
    expect(page.locator('#switch-order')).to_be_visible()
    page.locator('#stay').click()
    expect(page.locator('#clock-room')).to_be_visible()
    expect(page.locator('#clock-order')).to_be_focused()
    expect(page.locator('#clock-title')).to_have_text(book[-2]['title'])
    click('order')
    page.locator('#leave').click()
    expect(page.locator('#clock-room')).to_be_hidden()
    expect(page.locator('#title')).to_have_text(book[-2]['title'])
    assert not errors, errors
    page.close()
    print(width,'86 clocks, 341 clicks, records, restore, undo, redo and order handoff passed',flush=True)
    return book


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,default=Path('dist'))
    parser.add_argument('--channel',default='chromium')
    parser.add_argument('--report',type=Path)
    args=parser.parse_args()
    assert (args.dist/'index.html').is_file()
    if args.report:
        args.report.mkdir(parents=True,exist_ok=True)
    handler=partial(Quiet,directory=str(args.dist.resolve()))
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(channel=args.channel)
                url=f'http://127.0.0.1:{server.server_port}/'
                a=play(browser,url,320,args.report)
                b=play(browser,url,1280,args.report)
                assert a==b
                if args.report:
                    (args.report/'clocks.json').write_text(json.dumps(a,ensure_ascii=False,indent=2),encoding='utf-8')
                browser.close()
        finally:
            server.shutdown()


if __name__=='__main__':
    main()
