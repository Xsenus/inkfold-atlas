"""Check direct manipulation, opposite-edge entry, cancellation and timed foley."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--dist',type=Path,default=Path('dist'))
parser.add_argument('--channel',default='chromium')
args=parser.parse_args()
root=args.dist.resolve()
origin='http://localhost/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel=args.channel)
    for w,touch in [(320,True),(1280,False)]:
        p=browser.new_page(viewport={'width':w,'height':750}, has_touch=touch,service_workers='block', reduced_motion='reduce' if touch else 'no-preference')
        errors=[]
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.add_init_script("""window.clips=[];
          const start=AudioBufferSourceNode.prototype.start;
          AudioBufferSourceNode.prototype.start=function(...args){
            start.apply(this,args);
            const b=this.buffer;
            clips.push({ctx:this.context, ms:Math.round(b.duration*1000), stereo:b.numberOfChannels===2,
                        signal:b.getChannelData(0).some(x=>Math.abs(x)>.02), t:args[0]});
          };
        """)
        p.route(origin+'**',lambda r:r.fulfill(path=root/(urlsplit(r.request.url).path[1:] or 'index.html')))
        p.goto(origin)
        find=p.locator
        cdp=p.context.new_cdp_session(p)
        def event(action,x=0,y=0):
            if touch:
                cdp.send('Input.dispatchTouchEvent',{'type':'touch'+action,'touchPoints':[] if action=='End' else [{'x':x,'y':y}]})
            elif action=='End':p.mouse.up()
            else:
                p.mouse.move(x,y)
                if action=='Start':p.mouse.down()
        def wait(n):
            p.wait_for_function('n=>clips.length>=n',arg=n)
            assert p.evaluate('clips.every(c=>c.signal)')
        def read():
            return p.evaluate('clips.splice(0).map(c=>c.ms)')
        find('#folio-open').click()
        find('#folio-sound').click()
        find('#engraving-01').click()
        wait(2)
        assert read()==[115,325]
        board=find('#artboard')
        board.scroll_into_view_if_needed()
        box=board.bounding_box()
        x,y=box['x']+box['width']*.52,box['y']+box['height']*.25
        def displacement(sign):
            p.wait_for_function('s=>{const row=document.querySelectorAll(".fragment.held");return row.length===2&&'+
                'new DOMMatrix(getComputedStyle(row[0]).transform).e*s>20}',arg=sign)
            assert board.evaluate('''(b,s)=>{
                const row=b.querySelectorAll('.fragment.held'), wrap=b.querySelector('.wrap');
                const ghost=new DOMMatrix(getComputedStyle(wrap,'::after').transform);
                return wrap===row[s===1?1:0] && Math.abs(ghost.e+s*b.getBoundingClientRect().width)<1 &&
                    document.getElementById('folio-moves').textContent==='Ходов 0';
            }''',sign)
        event('Start',x,y)
        event('Move',x+30,y)
        displacement(1)
        wait(1)
        event('Move',x-28,y)
        displacement(-1)
        event('Move',x+3,y)
        event('End')
        wait(2)
        assert read()==[88,138]
        expect(find('#artboard .held')).to_have_count(0)
        expect(find('#folio-moves')).to_have_text('Ходов 0')
        event('Start',x,y)
        event('Move',x+52,y)
        wait(1)
        event('Move',x+75,y)
        event('End')
        wait(3)
        assert p.evaluate('clips[1].stereo && Math.abs(clips[2].t-clips[1].t-.24)<.00001')
        assert read()==[88,240,620]
        find('#live-open').click()
        wait(1)
        assert p.evaluate('clips.length===1&&clips[0].ms===960&&clips[0].stereo')
        p.evaluate("dispatchEvent(new Event('xsen-channel-pause'))")
        p.wait_for_function('clips[0].ctx.state==="closed"')
        assert not errors,errors
        print(w,'touch' if touch else 'mouse','lift once on reversal, settle no move, 240+620 ms shifted frame, 960 ms reveal and channel pause passed')
        p.close()
    browser.close()
