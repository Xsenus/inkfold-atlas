"""Exercise the live album filter against a static build without seeding progress."""
import argparse
import os
from pathlib import Path
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost/'


def exercise(browser, dist, width):
    mobile = width == 320
    page = browser.new_page(viewport={'width': width, 'height': 640 if mobile else 850},
                            has_touch=mobile, is_mobile=mobile,
                            reduced_motion='reduce' if mobile else 'no-preference')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)

    def serve(route):
        url = route.request.url
        if url.startswith(ORIGIN):
            route.fulfill(path=dist / (urlsplit(url).path[1:] or 'index.html'))
        else:
            errors.append(url)
            route.abort()

    page.route('**/*', serve)
    page.goto(ORIGIN)
    find = page.locator
    field, clear = find('#album-search'), find('#album-search-clear')
    items, heading = find('#album-orders'), find('#album-series-title')
    cards = items.locator('button')

    def use(*ids):
        for key in ids:
            control = find('#'+key)
            if mobile:
                control.tap()
            else:
                control.click()

    def snapshot():
        return page.evaluate('()=>[JSON.stringify(localStorage), JSON.stringify(sessionStorage)]')

    def query(text, count):
        field.fill(text)
        expect(items).to_have_attribute('aria-busy', 'false')
        expect(cards).to_have_count(count)
        assert count <= 8
        assert page.evaluate("""()=>document.documentElement.scrollWidth<=innerWidth&&
            [...document.querySelectorAll('#album-filter input,#album-filter button,#album-orders button')].every(el=>{
                const b=el.getBoundingClientRect();return !b.width||b.height>=44&&b.width>=44
            })""")

    expect(cards).to_have_count(8)
    expect(clear).to_be_hidden()
    expect(field).to_have_accessible_name('Найти заказ')
    before = snapshot()
    field.evaluate("""el=>{
        for(const text of ['печат','ia-1000']){
            el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));
        }
    }""")
    page.wait_for_timeout(250)
    expect(cards).to_have_count(1)
    expect(cards.first).to_have_id('album-IA-1000')
    query('СЕРИЯ №125', 8)
    expect(cards.first).to_have_id('album-IA-0993')
    expect(cards.last).to_contain_text('Последняя печать')
    query('серия Улица', 8)
    expect(cards.first).to_have_id('album-IA-0001')
    query('№ 1001', 0)
    expect(heading).to_contain_text('Ничего не найдено')
    field.press('Enter')
    query('IA-0000', 0)
    query('  ПРОЛЕТ белом ', 1)
    expect(cards.first).to_have_id('album-IA-0026')
    query('окно', 8)
    expect(heading).to_contain_text('25')
    field.press('Enter')
    expect(cards.first).to_be_focused()
    cards.last.press('ArrowRight')
    expect(cards.first).to_be_focused()
    expect(find('.album-pages p')).to_have_text('Страница 2 из 4')
    page.keyboard.press('ArrowLeft')
    expect(cards.last).to_be_focused()
    for _ in range(3):
        use('album-next-page')
    expect(cards).to_have_count(1)
    expect(find('#album-next-page')).to_be_disabled()
    use('album-prev-page')
    expect(heading).to_be_focused()
    page.keyboard.press('Escape')
    expect(field).to_be_focused()
    expect(field).to_have_value('')
    expect(cards).to_have_count(8)
    expect(heading).to_contain_text('Улица')
    assert snapshot() == before

    query('площади Башня', 1)
    field.press('Enter')
    expect(find('#title')).to_have_text('Башня на площади')
    expect(cards.first).to_have_attribute('aria-current', 'page')
    use('p-tower','press')
    expect(find('#counter')).to_have_text('Слои: 1 из 2')
    draft = snapshot()
    query('IA-0004', 1)
    field.press('ArrowDown')
    expect(cards.first).to_be_focused()
    page.keyboard.press('Enter')
    expect(find('#switch-order')).to_be_visible()
    page.keyboard.press('Escape')
    expect(cards.first).to_be_focused()
    expect(field).to_have_value('IA-0004')
    use('album-IA-0004','stay')
    assert snapshot() == draft

    # The primary write fails once. Stay on the old sheet until a confirmed retry.
    page.evaluate("""()=>{
        const save=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
            if(k!=='inkfold.v1.primary')return save.call(this,k,v);
            Storage.prototype.setItem=save;
            throw new DOMException('Quota','QuotaExceededError');
        };
    }""")
    use('album-IA-0004','leave')
    expect(find('#leave')).to_be_disabled()
    expect(find('#counter')).to_have_text('Слои: 1 из 2')
    use('stay')
    assert snapshot() == draft
    use('album-IA-0004','leave')
    expect(find('#title')).to_have_text('Окно во дворе')
    expect(cards.first).to_have_attribute('aria-current', 'page')
    use('draft-open')
    find('#draft-select').select_option(index=1)
    use('draft-apply')
    expect(find('#p-tower')).to_be_disabled()
    use('album-search-clear')
    expect(field).to_be_focused()
    expect(find('#album-IA-0002')).to_have_attribute('aria-current', 'page')
    query('#2', 1)
    use('p-square','press')
    expect(cards.first).to_contain_text('✓')
    page.reload()
    expect(field).to_have_value('')
    expect(find('#album-IA-0002')).to_contain_text('✓')
    expect(find('#warning')).to_be_empty()
    assert not errors, errors
    page.close()
    print(width, 'album search, keyboard, bounded pages, cancel, failed save and draft recovery OK')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=os.environ.get('SMOKE_DIST','dist'))
    parser.add_argument('--channel', default=os.environ.get('SMOKE_CHANNEL','chromium'))
    args = parser.parse_args()
    with sync_playwright() as pw:
        binary = shutil.which('chromium') if args.channel == 'chromium' else None
        browser = pw.chromium.launch(**({'executable_path':binary} if binary else {'channel':args.channel}))
        for width in (1280,320):
            exercise(browser,args.dist.resolve(),width)
        browser.close()
