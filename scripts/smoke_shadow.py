"""Play all shadow performances through the same controls offered to the player."""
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
 const id=s=>document.getElementById('shadow-'+s);
 const pic=s=>[...id(s).querySelectorAll('.shadow-mask span')].map(b=>Number(b.classList.contains('dark'))).join('');
 const output=[];
 for(let i=start;i<end;i++){
   const title=id('title').textContent;
   function check(ok,label){if(!ok)throw Error((i+1)+' '+title+' '+label)}
   const click=b=>{
     check(b&&b.getClientRects().length&&!b.disabled&&b.clientWidth>=40,'unusable button');
     b.click();
   };
   const fits=()=>check(id('room').scrollWidth<=id('room').clientWidth+1,'overflow');
   const target=pic('goal'),opening=pic('sheet');
   const min=Number(id('min').textContent.split(' ').at(-1));
   check(target.length===25&&min>=1&&min<=7&&id('list').value===String(i),'setup');
   fits();
   for(let j=0;j<min;j++){
     const before=pic('sheet');
     check(target!==before&&id('next').hidden,'early win');
     const marks=id('sheet').querySelectorAll('.shadow-miss').length;
     check(marks===[...target].filter((c,k)=>c!==before[k]).length,'corner');
     click(id('hint'));
     const hint=id('lamps').querySelector('.shadow-tip');
     check(hint&&hint===document.activeElement&&pic('sheet')===before,'hint');
     const mask=[...hint.querySelectorAll('.shadow-mask span')].map(c=>c.classList.contains('dark'));
     check(mask.length===25&&id('sheet').querySelectorAll('.shadow-aim').length===mask.filter(Boolean).length,'preview');
     click(hint);
     check(pic('sheet')===[...before].map((v,k)=>Number(v)^Number(mask[k])).join(''),'wrong light');
   }
   check(target===pic('sheet')&&id('next')===document.activeElement,'curtain');
   check(id('list').selectedOptions[0].textContent.startsWith('★'),'record');
   check(id('steps').textContent==='Ходы '+min,'minimum');
   const story=id('line').textContent;
   click(id('undo'));
   check(target!==pic('sheet')&&id('line').textContent!==story,'undo');
   click(id('redo'));
   check(target===pic('sheet')&&id('line').textContent===story,'redo');
   fits();
   output.push({title,opening,target,min,story});
   if(i<124)click(id('next'));
 }
 return output;
}"""


def play(browser,url,width,report):
    mobile=width==320
    page=browser.new_page(viewport={'width':width,'height':720 if mobile else 940},
                          has_touch=mobile,reduced_motion='reduce' if mobile else 'no-preference')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url) if not r.url.startswith(url) else None)
    page.add_init_script("""(()=>{
      window.cues=[];
      const play=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        const b=this.buffer;
        if(b&&b.getChannelData(0).some(x=>Math.abs(x)>.001))
          window.cues.push(Math.round(b.duration*1000));
        return play.apply(this,args);
      };
    })()""")
    page.goto(url)
    page.locator('#p-stamp').wait_for()
    def click(name):
        node=page.locator('#shadow-'+name)
        if mobile:
            node.tap()
        else:
            node.click()
    def saved():
        return page.evaluate("""()=>JSON.stringify(Object.keys(localStorage).sort()
          .filter(k=>!k.includes('.shadow.v1.')).map(k=>[k,localStorage[k]]))""")
    before=saved()
    click('open')
    picker=page.locator('#shadow-list')
    expect(picker.locator('option')).to_have_count(125)
    if not mobile:
        picker.focus()
        page.keyboard.press('ArrowDown')
        page.keyboard.press('ArrowDown')
        expect(picker).to_be_focused()
        expect(picker).to_have_value('2')
        page.keyboard.press('Home')
    page.locator('#shadow-lamps button').first.press('Enter')
    expect(page.locator('#shadow-steps')).to_have_text('Ходы 1')
    page.reload()
    expect(page.locator('#shadow-room')).to_be_visible()
    expect(page.locator('#shadow-steps')).to_have_text('Ходы 1')
    click('reset')
    click('hint')
    if mobile:
        page.locator('.shadow-tip').tap()
    else:
        page.keyboard.press('Enter')
    expect(page.locator('#shadow-next')).to_be_visible()
    click('reset')
    book=[]
    for start,end in [(0,1),(1,25),(25,50),(50,75),(75,100),(100,124),(124,125)]:
        if report:
            page.locator('#shadow-room').screenshot(path=report/f'stage-{width}-{start+1}.png')
        book.extend(page.evaluate(PLAY, {'start':start,'end':end}))
    assert len({p['opening'] for p in book})==125
    assert len({p['target'] for p in book})==25
    assert sum(p['min'] for p in book)==411
    expect(page.locator('#shadow-score')).to_have_text('Сыграно 125 из 125')
    page.reload()
    expect(page.locator('#shadow-next')).to_be_visible()
    expect(page.locator('#shadow-score')).to_have_text('Сыграно 125 из 125')
    if report:
        page.locator('#shadow-room').screenshot(path=report/f'finale-{width}.png')
    page.keyboard.press('Escape')
    expect(page.locator('#shadow-room')).to_be_hidden()
    expect(page.locator('#shadow-open')).to_be_focused()
    assert saved()==before
    assert page.evaluate('cues.length===0')
    click('open')
    click('reset')
    click('sound')
    click('hint')
    page.locator('.shadow-tip').click()
    page.wait_for_function('cues.includes(174)',timeout=4000)
    picker.select_option('0')
    click('reset')
    click('hint')
    page.locator('.shadow-tip').click()
    page.wait_for_function('cues.includes(840)',timeout=4000)
    click('sound')
    assert not errors,errors
    page.close()
    print(width,'125 performances, 411 shutters, previews, records, undo, resume and finale passed',flush=True)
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
                    (args.report/'shadows.json').write_text(json.dumps(a,ensure_ascii=False,indent=2),encoding='utf-8')
                browser.close()
        finally:
            server.shutdown()


if __name__=='__main__':
    main()
