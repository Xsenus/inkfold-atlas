"""Play every restoration using only the built UI, including dead ends and undo."""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
ORIGIN = "http://localhost/"
PLAY = """([index, animate])=>{
  const id = x => document.getElementById(x);
  function check(ok,why){if(!ok)throw Error(index+' '+why+' '+id('live').textContent)}
  function click(key){
    const b=id(key);
    check(b && !b.disabled && !b.hidden,key);
    b.click();
  }
  const cells = key => [...id(key).querySelectorAll('.cell')].map(c=>c.textContent).join('');
  const ink = () => Number(id('counter').textContent.match(/(\\d+)/)[1]);
  check(id('issue').textContent==='Реставрация '+index+' из 32','index');
  check(id('undo').disabled && id('archive').hidden,'base');
  check(document.documentElement.scrollWidth<=innerWidth,'overflow');
  check([...document.querySelectorAll('.plate.locked')].every(p=>p.disabled),'locked');
  const limit=ink(),base=cells('sheet'),target=cells('target');
  check(base!==target && limit>0,'unsolved');
  let count=0;
  while(!id('hint').disabled){
    check(count<limit,'budget');
    click('hint');
    check(id('hint-label').textContent==='Показать ход','reveal');
    const before=cells('sheet');
    click('hint');
    const plate=document.querySelector('.plate.suggested');
    const angle=id('live').textContent.match(/\\((\\d+)°\\)/)?.[1];
    check(plate&&angle&&before===cells('sheet'),'hint');
    click(plate.id);
    for(let i=0;i<4&&!id('inspect').textContent.includes('», '+angle+'°');i++)click('rotate');
    check(id('inspect').textContent.includes('», '+angle+'°'),'angle');
    click('press');
    check(ink()===limit-++count,'count');
  }
  const selector=['.streetcar','.petals','.glints use'][document.body.dataset.edition];
  check(!!document.querySelector(selector).getAnimations().length===animate,'illustration');
  check(cells('sheet')===target && count===limit && id('press').disabled,'win');
  check(id('next').hidden===(index===32),'next');
  check(!id('warning').textContent && document.documentElement.scrollWidth<=innerWidth,'layout/save');
  click('compare');
  check(id('layers').childElementCount===count+1,'timeline length');
  check(!!document.querySelector('#enlarged .grid').getAnimations().length===animate,'compare');
  const history=()=>[...document.querySelectorAll('#enlarged>div:last-child .cell')].map(c=>c.textContent).join('');
  id('layers').firstChild.click();
  check(history()===base && cells('sheet')===target,'read-only');
  check(!!document.querySelector('#enlarged>div:last-child .grid').getAnimations().length===animate,'layer');
  id('layers').lastChild.click();
  check(history()===target,'proof');
  click('close-proof');
  for(let n=0;n<count;n++)click('undo');
  check(id('undo').disabled && cells('sheet')===base && ink()===limit,'undo floor');
  for(let n=0;n<count;n++)click('redo');
  check(id('redo').hidden && cells('sheet')===target && !id('stamp').hidden,'redo win');
  return count;
}"""


def run(browser, width, animate):
    page = browser.new_page(viewport={"width":width,"height":780},has_touch=width < 500,
                            reduced_motion="no-preference" if animate else "reduce")
    errors = []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(5000)

    def serve(route):
        if route.request.url.startswith(ORIGIN):
            route.fulfill(path=DIST / (urlsplit(route.request.url).path[1:] or "index.html"))
        else:
            errors.append(route.request.url)
            route.abort()

    page.route("**/*",serve)
    page.goto(ORIGIN)

    def play(*keys):
        for key in keys:
            b = page.locator("#"+key)
            if width < 500:
                b.tap()
            else:
                b.press("Enter")

    def campaign():
        return page.evaluate("['inkfold.v1.primary','inkfold.v1.backup'].map(k=>localStorage.getItem(k))")

    play("album-IA-0002","p-tower","press","p-square")
    saved = campaign()
    play("studio-open","restore-1","p-a","press","hint")
    expect(page.locator("#press")).to_be_disabled()
    expect(page.locator("#undo.suggested")).to_have_count(1)
    page.reload()
    expect(page.locator("#counter")).to_have_text("Запас: 0 из 1")
    play("undo","to-studio","restore-4","p-b","press","hint")
    expect(page.locator("#live")).to_contain_text("Запаса не хватит")
    play("undo","to-studio","restore-1")
    presses = 0
    for i in range(1,33):
        presses += page.evaluate(PLAY,[i,animate])
        if i!=32:
            page.locator("#next").evaluate("el=>el.click()")
    page.reload()
    expect(page.locator("#stamp")).to_be_visible()
    expect(page.locator("#next")).to_be_hidden()
    play("studio-open")
    expect(page.locator("#studio-progress")).to_have_text("Восстановлено 32 из 32")
    expect(page.locator("#studio-list .finished")).to_have_count(8)
    play("close-studio","restart")
    expect(page.locator("#undo")).to_be_disabled()
    play("back-to-order")
    expect(page.locator("#counter")).to_have_text("Слои: 1 из 2")
    assert campaign() == saved
    play("p-square","press","undo","studio-open","restore-26","back-to-order","redo")
    expect(page.locator("#stamp")).to_be_visible()
    play("compare")
    if width < 500:
        expect(page.locator("#zoom")).to_be_visible()
        left,right = page.locator("#enlarged .grid").all()
        assert left.bounding_box()["y"] == right.bounding_box()["y"]
        play("zoom")
        assert left.bounding_box()["y"] < right.bounding_box()["y"]
    play("close-proof")
    assert not errors, errors
    print(width, "animated" if animate else "reduce", "32 restored,",presses,"presses, undo/redo, playback, reload and campaign intact",flush=True)
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel=os.environ.get("SMOKE_CHANNEL","msedge"))
        for width,animate in [(320,False),(1280,True)]:
            run(browser,width,animate)
        browser.close()
