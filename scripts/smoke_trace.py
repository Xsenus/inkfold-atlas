"""Play the three lessons and inspect a layered sheet on the actual press."""
import argparse
import base64
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ORIGIN='http://localhost/'
WALKS=[[3,206,14,84,100],[2,15,16,32,48],[248,139,717,911,365]]
SOLVE=r"""()=>{
  const get=id=>document.getElementById(id),click=id=>get(id).click();
  let count=0;
  while(!get('hint').disabled){
    if(++count>6)throw Error('loop');
    click('hint');click('hint');
    const plate=document.querySelector('.plate.suggested');
    const angle=get('live').textContent.match(/\((\d+)°\)/)?.[1];
    if(!plate||!angle)throw Error('hint');
    plate.click();
    for(let i=0;i<4&&!get('inspect').textContent.includes('», '+angle+'°');i++)click('rotate');
    click('press');
  }
  return count;
}"""


def check(browser,width,args):
    touch=width<500
    page=browser.new_page(viewport={'width':width,'height':850},has_touch=touch,
                          reduced_motion='reduce' if touch else 'no-preference')
    page.set_default_timeout(5500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))

    def serve(route):
        url=route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=args.dist.resolve()/(urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()
    page.route('**/*',serve)
    page.goto(ORIGIN)
    find=page.locator

    def play(*keys):
        for key in keys:
            b=find('#'+key)
            if touch:
                b.tap()
            else:
                b.press('Enter')

    def picture(key):
        panel=find('#'+key)
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),(width,key)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if args.report and width in (320,768,1280):
            name=key+'-'+str(width)
            panel.screenshot(path=args.report/(name+'.png'),animations='disabled')
            if args.thumbnails and (key=='trace-area' or width==1280):
                raw=panel.screenshot(type='jpeg',quality=32,animations='disabled')
                if len(raw)<70000:
                    data=base64.b64encode(raw).decode('ascii')
                    print('::group::Preview '+name)
                    for i in range(0,len(data),4000):
                        print('JPEG/'+name.replace('-area','')+' '+data[i:i+4000])
                    print('::endgroup::')

    def sheet():
        return find('#sheet .grid').get_attribute('aria-label')

    def storage():
        return page.evaluate('JSON.stringify([localStorage,sessionStorage])')

    play('album-IA-0002','p-tower','press','p-square','press')
    saved=storage()
    complete=sheet()
    play('compare','play-layers','trace-open')
    expect(find('#play-layers')).to_have_attribute('aria-pressed','false')
    center=find('#trace-board button').nth(4)
    expect(center).to_have_attribute('data-count','2')
    expect(center).to_have_attribute('aria-pressed','true')
    expect(find('#trace-report')).to_contain_text('Башня (синяя полоса) → Площадь (кирпичный круг)')
    assert 'синяя полоса' in find('#trace-rows').aria_snapshot()
    expected='Лист после снятия. '+'. '.join(f'Строка {i}: бумага, синяя полоса, бумага' for i in (1,2,3))
    expect(find('#trace-preview')).to_have_accessible_name(expected)
    assert expected in find('#trace-preview').aria_snapshot()
    expect(find('#trace-rows .touches')).to_have_count(2)
    picture('trace-area')
    center.press('ArrowLeft')
    expect(find('#trace-report')).to_contain_text('столбец 1')
    expect(find('#trace-rows .touches')).to_have_count(1)
    page.keyboard.press('ArrowRight')
    expect(center).to_be_focused()
    play('trace-open','first-print','trace-open')
    find('#trace-rows button').first.click()
    expect(find('#trace-cut')).to_have_text('Снять слои 1–2')
    assert storage()==saved
    play('trace-cut')
    expect(find('#undo')).to_be_disabled()
    expect(find('#p-tower')).to_have_attribute('aria-pressed','true')
    play('redo','redo')
    assert sheet()==complete
    play('undo','compare','trace-open','trace-cut','redo','redo')
    assert sheet()==complete
    play('compare','trace-open','trace-cut','p-square','press')
    expect(find('#redo')).to_be_hidden()
    play('studio-open','restore-1','compare','trace-open')
    expect(find('#trace-cut')).to_be_hidden()
    expect(find('#trace-rows button')).to_be_disabled()
    play('close-proof','p-b','press','compare','trace-open','trace-cut')
    expect(find('#undo')).to_be_disabled()
    play('redo','back-to-order')
    assert sheet()==complete
    # Fresh profile for a complete first-time practice walk.
    page.close()
    assert not errors,errors
    page=browser.new_page(viewport={'width':width,'height':850},has_touch=touch,reduced_motion='reduce')
    page.set_default_timeout(5500)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',serve)
    page.goto(ORIGIN)
    find=page.locator
    find('#practice summary').click()
    expect(find('#lesson-3')).to_be_visible()
    picture('practice')
    total=0
    for group,walk in enumerate(WALKS):
        tab='practice-'+str(group+1)
        play(tab,'lesson-'+str(walk[0]))
        for index,order in enumerate(walk):
            expect(find('#issue')).to_have_text(f'Заказ {order:02d} из 1000')
            expect(find('#practice-tip')).to_be_visible()
            if order==248:
                # A correct long answer earns the album entry, but the lesson
                # remains on this stop until the player earns the medal.
                play('p-part-a','press','p-part-b','rotate','press')
                expect(find('#practice-next')).to_be_hidden()
                expect(find('#restart')).to_be_focused()
                page.keyboard.press('Enter')
            count=page.evaluate(SOLVE)
            assert count==1+index+int(group==1),(order,count)
            total+=count
            if index<4:
                expect(find('#practice-next')).to_be_focused()
                page.keyboard.press('Enter')
            else:
                expect(find('#practice-return')).to_be_focused()
        play('practice-return')
        expect(find('#'+tab)).to_contain_text('5/5')
    assert total==50
    page.reload()
    if not find('#practice').evaluate('e=>e.open'):
        find('#practice summary').click()
    expect(find('#practice-tabs span')).to_have_count(3)
    for group in range(1,4):
        expect(find('#practice-'+str(group))).to_contain_text('5/5')
    assert not errors,errors
    print(width,'ink trail, archive, fixed base, layered redo, 15 lessons and 50 presses passed',flush=True)
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--channel',default='chromium')
    parser.add_argument('--dist',type=Path,default=Path('dist'))
    parser.add_argument('--report',type=Path)
    parser.add_argument('--thumbnails',action='store_true')
    args=parser.parse_args()
    if args.report:
        args.report.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel)
        for width in (320,768,1280):
            check(browser,width,args)
        browser.close()
