"""Play the six lessons and inspect a layered sheet on the actual press."""
import argparse
import base64
import shutil
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ORIGIN='http://localhost/'
WALKS=[[3,206,14,84,100],[2,15,16,32,48],[248,139,717,911,365],
       [276,25,82,62,748],[251,889,279,266,416],[243,66,463,615,588]]
MINIMUM=[[1,2,3,4,5],[2,3,4,5,6],[1,2,3,4,5],
         [2,3,4,5,6],[2,3,4,5,6],[2,3,4,5,5]]
TITLES=['Повороты','Порядок слоёв','Знак мастера','Белые поля','Двойной след','Два пути']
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
    expect(find('#practice summary')).to_contain_text('30 заказов')
    expect(find('#practice-tabs button')).to_have_count(6)
    picture('practice')
    total=0
    for group,walk in enumerate(WALKS):
        tab='practice-'+str(group+1)
        if group==3:
            page.reload()
            if not find('#practice').evaluate('e=>e.open'):
                find('#practice summary').click()
            for prior in range(1,4):
                expect(find('#practice-'+str(prior))).to_contain_text('5/5')
            expect(find('#master-total')).to_have_text('★ Знаки мастера · 5')
        play(tab)
        expect(find('#'+tab)).to_have_attribute('aria-pressed','true')
        expect(find('#'+tab)).to_have_text(TITLES[group]+' · 0/5')
        expect(find('#practice-list button')).to_have_count(5)
        for order in walk:
            expect(find('#lesson-'+str(order))).to_be_visible()
        assert find('#practice').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),(width,tab)
        assert find('#practice button').evaluate_all('a=>a.every(e=>e.scrollWidth<=e.clientWidth+1)'),(width,tab)
        play('lesson-'+str(walk[0]))
        for index,order in enumerate(walk):
            expect(find('#issue')).to_have_text(f'Заказ {order:02d} из 1000')
            expect(find('#practice-tip')).to_be_visible()
            expect(find('#practice-tip')).to_contain_text(TITLES[group]+f' · {index+1} из 5.')
            if group in (2,5):
                expect(find('#practice-tip')).to_contain_text('★ Нужен минимум.')
            if order==276:
                play('p-red','try-print')
                expect(find('#trial-after [data-change=spoiled]')).to_have_count(2)
                play('trial-turn')
                expect(find('#trial-after [data-change=spoiled]')).to_have_count(0)
                play('trial-close')
                expect(find('#undo')).to_be_disabled()
            if order in (248,243):
                # A correct long answer earns the album entry, but the lesson
                # remains on this stop until the player earns the medal.
                if order==248:
                    play('p-part-a','press','p-part-b','rotate','press')
                else:
                    play('p-tip','press','p-notch','press','p-line','press')
                expect(find('#'+tab)).to_contain_text('0/5')
                expect(find('#practice-next')).to_be_hidden()
                expect(find('#restart')).to_be_focused()
                page.keyboard.press('Enter')
            count=page.evaluate(SOLVE)
            assert count==MINIMUM[group][index],(order,count)
            if group in (2,5):
                expect(find('#practice-tip')).to_contain_text('★ Знак получен.')
            expect(find('#'+tab)).to_contain_text(f'{index+1}/5')
            total+=count
            if index<4:
                expect(find('#practice-next')).to_be_focused()
                page.keyboard.press('Enter')
            else:
                expect(find('#practice-return')).to_be_focused()
        play('practice-return')
        expect(find('#'+tab)).to_be_focused()
        expect(find('#practice-list .passed')).to_have_count(5)
        expect(find('#'+tab)).to_contain_text('5/5')
    assert total==109
    expect(find('#master-total')).to_have_text('★ Знаки мастера · 13')
    page.reload()
    if not find('#practice').evaluate('e=>e.open'):
        find('#practice summary').click()
    expect(find('#practice-tabs span')).to_have_count(6)
    expect(find('#master-total')).to_have_text('★ Знаки мастера · 13')
    for group in range(1,7):
        expect(find('#practice-'+str(group))).to_contain_text('5/5')
    # An ordinary order may use a longer path even if a medal is available.
    fresh=browser.new_page(viewport={'width':width,'height':850},reduced_motion='reduce')
    fresh.set_default_timeout(5500)
    fresh.on('pageerror',lambda e:errors.append(str(e)))
    fresh.route('**/*',serve)
    fresh.goto(ORIGIN)
    fresh.locator('#practice summary').click()
    for key in ('practice-5','lesson-251','p-mark','press','p-a','press','p-b','press'):
        fresh.locator('#'+key).click()
    expect(fresh.locator('#practice-next')).to_be_focused()
    expect(fresh.locator('#practice-5')).to_contain_text('1/5')
    expect(fresh.locator('#master-total')).to_contain_text('· 0')
    fresh.locator('#compare').click()
    fresh.locator('#trace-open').click()
    joint=fresh.locator('#trace-board button').nth(3)
    expect(joint).to_have_attribute('data-count','2')
    joint.click()
    expect(fresh.locator('#trace-rows .touches')).to_have_count(2)
    fresh.close()
    assert not errors,errors
    print(width,'ink trail, archive, fixed base, layered redo, 30 lessons, 109 optimal presses and 13 medals passed',flush=True)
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
        binary=shutil.which('chromium') if args.channel=='chromium' else None
        browser=pw.chromium.launch(**({'executable_path':binary} if binary else {'channel':args.channel}))
        for width in (320,768,1280):
            check(browser,width,args)
        browser.close()
