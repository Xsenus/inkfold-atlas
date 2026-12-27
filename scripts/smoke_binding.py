"""Play every binding from the visible controls. Check the pointers, keys, proofs and records."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ORIGIN = 'http://localhost/'
# These counts are independent of the displayed minimum and persisted best.
MINIMA = [1,1,2,2,3,3, 4,4,5,5,6,6, 7,7,8,8,9,10, 10,11,12,13,14,15]

PLAY_ALL = """({minimums,animate})=>{
  const get=id=>document.querySelector('#binding-'+id);
  const dialog=document.querySelector('#binding');
  const stack=get('stack');
  const press=id=>get(id).click();
  const read=id=>get(id).textContent;
  let steps=0,hidden=0,changed=0;
  function verify(condition,message){
    if(!condition)throw Error(read('number')+' '+message+' '+read('steps'));
  }
  for(const [i,min] of minimums.entries()){
    verify(dialog.scrollWidth===dialog.clientWidth,'overflow');
    verify(read('min')==='Минимум '+min,'minimum');
    verify(get('scene').querySelector('svg')!==null,'plate');
    verify(read('steps')==='Ходы 0','new puzzle');
    const leaves=Array.from(stack.querySelectorAll('.leaf'));
    for(let k=0;k<min;k++){
      for(const leaf of leaves){
        const box=leaf.getBoundingClientRect();
        const label=leaf.querySelector('.bind-title').getBoundingClientRect();
        verify(label.height<=box.height,'label '+leaf.innerText);
      }
      const old=read('proof');
      const order=leaves.map(b=>b.getAttribute('aria-label'));
      press('hint');
      const guided=stack.querySelector('.guided');
      verify(guided&&document.activeElement===guided,'hint focus');
      verify(read('proof')===old,'hint spent move');
      const dots=get('proof').querySelectorAll('.clue').length;
      verify(dots===get('goal').querySelectorAll('.clue').length,'highlight');
      if(innerWidth===320){
        const paper=get('goal').getBoundingClientRect();
        const button=guided.getBoundingClientRect();
        verify(paper.y>=0&&paper.bottom<innerHeight,'missing sample');
        verify(button.y>=paper.bottom&&button.bottom<=innerHeight,'hidden hint '+button.y);
      }
      guided.click();
      steps++;
      verify(leaves.filter((b,j)=>b.getAttribute('aria-label')!==order[j]).length===2,'adjacent leaves');
      verify(leaves.filter(b=>b.getAnimations().length).length===(animate?2:0),'move animation');
      const count=Array.from(read('proof')).filter((c,j)=>old[j]!==c).length;
      changed+=count;
      verify(count===dots,'predicted difference');
      verify(get('proof').querySelectorAll('.cell').length===get('goal').querySelectorAll('.cell').length,'cell count');
      verify(Array.from(get('proof').querySelectorAll('.cell')).filter(c=>c.getAnimations().length).length===
        (animate?count:0),'cell animation');
      if(!count)hidden++;
      verify(read('steps')==='Ходы '+(k+1),'incorrect step');
      verify(get('next').hidden===(k+1<min),'premature finish');
    }
    verify(read('proof')===read('goal')&&read('best').includes('★'),'mastery');
    verify(get('live').getAnimations().length===(animate?1:0),'seal');
    verify(document.activeElement===get('next'),'focus');
    verify(read('tally')===(i+1)+' / 24','count');
    press('undo');
    verify(read('proof')!==read('goal')&&read('best').includes('★'),'lost record');
    press('redo');
    verify(read('proof')===read('goal'),'redo');
    if(i+1<minimums.length)press('next');
  }
  return {steps,hidden,changed};
}"""


def exercise(browser, dist, width):
    touch = width == 320
    p = browser.new_page(viewport={'width':width, 'height':568 if touch else 900},
                         is_mobile=touch,has_touch=touch,reduced_motion='reduce' if touch else 'no-preference')
    p.set_default_timeout(15000)
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.route('**/*',lambda r:r.fulfill(path=dist/(urlsplit(r.request.url).path[1:] or 'index.html'))
            if r.request.url.startswith(ORIGIN) else r.abort())
    p.add_init_script("""window.sounds=[];
        const start=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(...args){
            if(this.buffer)sounds.push(Math.round(this.buffer.duration*1000));
            return start.apply(this,args);
        };""")
    p.goto(ORIGIN)
    q=p.locator
    click=lambda id:q('#binding-'+id).click()
    title=q('#title').inner_text()
    click('open')
    click('sound')
    click('01')
    p.wait_for_function('sounds.length>0')
    leaves=q('#binding-stack .leaf')
    first=leaves.first
    (first.tap if touch else first.click)()
    assert first.get_attribute('aria-pressed')=='true'
    assert q('#binding-proof .clue').count()>0
    p.wait_for_function('sounds.includes(105)')
    assert p.evaluate('sounds.filter(s=>s===105).length')==1
    (leaves.last.tap if touch else leaves.last.click)()
    p.wait_for_function('sounds.includes(590)')
    assert q('#binding-next').is_visible()
    click('undo')
    first.press('ArrowDown')
    assert q('#binding-next').is_visible()
    click('reset')
    p.evaluate("document.querySelector('#binding-stack').scrollIntoView({block:'center'})")
    p.wait_for_timeout(290)
    box=first.locator('.bind-grip').bounding_box()
    x,y=box['x']+box['width']/2,box['y']+box['height']/2
    cdp=p.context.new_cdp_session(p)

    def drag(stage,delta=0):
        if touch:
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+stage,
                'touchPoints':[] if stage=='End' else [{'x':x,'y':y+delta}]})
        elif stage=='Start':
            p.mouse.move(x,y)
            p.mouse.down()
        elif stage=='Move':
            p.mouse.move(x,y+delta)
        else:
            p.mouse.up()

    for stop in ('short','pause','finish'):
        drag('Start')
        drag('Move',9 if stop=='short' else 38)
        if stop=='pause':
            p.evaluate("window.dispatchEvent(new Event('xsen-channel-pause'))")
        drag('End')
        assert q('#binding-next').is_visible()==(stop=='finish'),stop
        assert not q('#binding-stack .lifted, #binding-stack .receiving').count()
    if touch:
        click('back')
        for _ in range(3):
            click('more')
        click('24')
        p.wait_for_timeout(350)
        def snapshot():
            return p.evaluate('''()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),
              document.querySelector('#binding-steps').textContent,
              [...document.querySelectorAll('.bind-title')].map(el=>el.textContent)]''')
        before=snapshot()
        rect=leaves.nth(2).locator('.bind-title').bounding_box()
        x,y=rect['x']+rect['width']/2,rect['y']+rect['height']/2
        assert 0<y<568
        drag('Start')
        for offset in [22,46,82,112,145]:
            drag('Move',-offset)
        drag('End')
        p.wait_for_function("document.querySelector('#binding').scrollTop>60")
        p.wait_for_timeout(520)
        assert snapshot()==before
        grip=leaves.nth(4).locator('.bind-grip')
        grip.scroll_into_view_if_needed()
        p.wait_for_timeout(220)
        rect=grip.bounding_box()
        x,y=rect['x']+rect['width']/2,rect['y']+rect['height']/2
        drag('Start')
        drag('Move',-36)
        drag('End')
        assert q('#binding-steps').inner_text()=='Ходы 1'
        click('reset')
        click('back')
        for _ in range(3):
            click('prev')
        click('01')
        print('320 native scroll over label, storage unchanged, grip exchanged one pair')
    click('close')
    click('open')
    assert p.evaluate('document.activeElement.closest("dialog")?.id')=='binding'
    click('01')
    click('reset')
    click('sound')
    result=p.evaluate(PLAY_ALL,{'minimums':MINIMA,'animate':not touch})
    assert result['steps']==sum(MINIMA)
    click('undo')
    p.reload()
    q('#binding[open]').wait_for()
    assert q('#binding-steps').inner_text()=='Ходы 14'
    assert q('#binding-tally').inner_text()=='24 / 24'
    click('redo')
    click('next')
    assert q('#binding-cards button').count()==6
    p.keyboard.press('Escape')
    assert q('#title').inner_text()==title and q('#progress').evaluate('x=>x.value')==0
    assert not errors,errors
    print(width,'touch, reduced' if touch else 'mouse, motion','24 bindings',result,'undo, redo, pause, keyboard, records OK')
    p.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,default=Path('dist'))
    parser.add_argument('--channel',default=os.environ.get('SMOKE_CHANNEL','chromium'))
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel)
        for width in (320,1280):
            exercise(browser,args.dist.resolve(),width)
        browser.close()
