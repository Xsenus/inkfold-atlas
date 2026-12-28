"""Play all twelve routes from a clean album, using the built game's hints."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'http://localhost/'

# Read the map itself. No game imports, precomputed solutions or injected saves.
# Inspect animations in the same browser task that creates them, before the next
# control cancels them. CSS hover transitions are not workshop animations.
PLAY = r"""({route, animated, review}) => {
  const el = id => document.getElementById(id);
  const read = id => el(id).textContent;
  const all = selector => [...document.querySelectorAll(selector)];
  const dialog = el('route-map');
  function check(ok, reason) {
    if (!ok) throw Error('Route ' + route + ', ' + read('issue') + ': ' + reason + ' — ' + read('live'));
  }
  function click(id) {
    const b = el(id);
    check(b && !b.disabled && b.getClientRects().length, 'unavailable #' + id);
    b.click();
  }
  function motion(selector, count = 1) {
    const targets = all(selector);
    check(targets.length === count, 'missing ' + selector);
    for (const target of targets) {
      const playing = target.getAnimations().some(a => a.constructor === Animation);
      check(playing === animated, 'motion ' + selector);
    }
  }
  function layout() {
    check(document.documentElement.scrollWidth <= innerWidth, 'page overflow');
    check(!read('warning'), 'save warning');
    if (!dialog.open) return;
    const rect = dialog.getBoundingClientRect();
    check(rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
          'map outside viewport');
    check(dialog.scrollWidth <= dialog.clientWidth, 'map overflow ' + dialog.scrollWidth + '/' + dialog.clientWidth);
    for (const b of all('#stops button'))
      check(b.scrollWidth <= b.clientWidth, 'overflow #' + b.id);
    // A completion badge intentionally hangs over the edge of each round pin.
    for (const b of all('#pins button:not([hidden])')) {
      const pin = b.getBoundingClientRect();
      check(pin.left >= rect.left && pin.right <= rect.right, 'pin outside map ' + b.id);
    }
  }
  function opened() {
    check(dialog.open, 'map did not open');
    motion('.cartography');
    const island=dialog.classList.contains('islands');
    motion('#pins button:not([hidden])', island?4:8);
    if(island){
      motion('#beacon-ray');
      motion('#island-needle');
      motion('#island-boat');
    }
    motion('#stops');
    layout();
  }
  function complete() {
    check(el('route-' + route).classList.contains('charted'), 'missing route mark');
    check(read('route-score').includes('8 из 8') && el('follow').hidden, 'route incomplete');
    check(all('#stops .finished').length === 8 && !all('#stops [aria-current]').length, 'missing stops');
    check(all('#pins .charted').length === (review ? 12 : route), 'wrong pin count');
  }
  if (route === 1) {
    click('routes-open');
    opened();
  }
  check(dialog.open, 'expected map');
  const side=route>8?'map-island':'map-mainland';
  if(el(side).getAttribute('aria-pressed')!=='true'){
    click(side);
    opened();
  }
  check(el(side).getAttribute('aria-pressed')==='true','map tab');
  click('route-' + route);
  motion('#stops');
  layout();
  const title = read('route-heading');
  check(el('route-' + route).getAttribute('aria-pressed') === 'true' && title && read('route-intro'), 'selection');
  if (review) {
    complete();
    return;
  }
  const stops = all('#stops button').map(b => {
    const meta = b.querySelector('small').textContent;
    const order = Number(meta.match(/№ (\d+)/)?.[1]);
    const required = Number(meta.match(/★ Минимум (\d+)/)?.[1] ?? 0);
    check(order && (required || meta.includes('Любое решение')), 'invalid stop');
    return {order, required};
  });
  check(stops.length === 8 && read('route-score') === '0 из 8', 'route not fresh');
  check(read('follow').includes('№ ' + stops[0].order + ' '), 'first order');
  click('follow');
  const cells = id => all('#' + id + ' .cell').map(c => c.textContent).join('');
  let presses = 0, stars = 0, medals = 0;
  for (const [index, {order, required}] of stops.entries()) {
    check(!dialog.open && !el('trip').hidden && read('trip-map') === title, 'inactive route');
    check(read('trip-status') === 'Остановка ' + (index+1) + ' из 8', 'wrong stop');
    check(Number(read('issue').match(/\d+/)[0]) === order, 'wrong order ' + order);
    check(read('trip-tip') && read('trip-tip').includes('★') === !!required, 'stop tip');
    check(!el('hint').disabled && el('undo').disabled, 'used sheet');
    const goal = Number(read('pose').match(/Цель мастера.*?(\d+)/)?.[1] ?? 0);
    if (required) {
      check(goal === required, 'map and press disagree');
      stars++;
    }
    let layers = 0;
    while (!el('hint').disabled) {
      check(layers < 6, 'too many layers');
      const before = cells('sheet');
      click('hint');
      const clue = all('#sheet .cell').findIndex(c => c.classList.contains('clue'));
      check(clue >= 0 && all('#target .cell')[clue].classList.contains('clue'), 'no clue');
      check(read('hint-label') === 'Показать ход' && before[clue] !== cells('target')[clue], 'invalid clue');
      layout();
      click('hint');
      const suggested = document.querySelector('#plates .suggested');
      const angle = read('live').match(/\((\d+)°\)/)?.[1];
      check(suggested && angle && cells('sheet') === before, 'no usable move');
      click(suggested.id);
      const ready = () => read('inspect').includes('», ' + angle + '°');
      for (let i=0; i<4 && !ready(); i++) click('rotate');
      check(ready(), 'unreachable pose');
      click('press');
      layers++;
      check(cells('sheet')[clue] === cells('target')[clue], 'wrong ink');
      layout();
    }
    presses += layers;
    const proof = el('album-IA-' + String(order).padStart(4,'0'));
    check(cells('sheet') === cells('target') && proof.classList.contains('finished'), 'missing win');
    check(proof.classList.contains('mastered') === !!goal && el('medal').hidden === !goal, 'medal');
    if (goal) {
      check(goal === layers, 'missed minimum');
      motion('#medal svg');
      medals++;
    }
    const routeState=JSON.stringify(sessionStorage);
    click('post-win');
    check(read('post-title')===read('title'),'wrong stop on stamp');
    click('post-go');
    check(!el('trip').hidden&&read('trip-map')===title&&JSON.stringify(sessionStorage)===routeState,'stamp exited route');
    check(document.activeElement===el('title'),'route focus after stamp');
    check(read('next').includes(index === 7 ? 'К карте маршрутов' : 'Следующая остановка'), 'next label');
    click('next');
  }
  opened();
  complete();
  return {presses, stars, medals, orders: stops.map(s => s.order)};
}"""


def verify_routes(page, animated):
    assert page.locator('#progress').evaluate('e => e.value') == 0
    orders = set()
    presses = stars = medals = 0
    for route in range(1, 13):
        result = page.evaluate(PLAY, dict(route=route, animated=animated, review=False))
        orders.update(result['orders'])
        presses += result['presses']
        stars += result['stars']
        medals += result['medals']
        if route == 8:
            assert (len(orders), presses, stars, medals) == (64, 244, 28, 42)
    assert (len(orders), presses, stars, medals) == (96, 394, 49, 63), (len(orders), presses, stars, medals)
    page.reload()
    expect(page.locator('#issue')).to_contain_text('250 из 1000')
    expect(page.locator('#trip-status')).to_have_text('Остановка 8 из 8')
    expect(page.locator('#master-total')).to_have_text(f'★ Знаки мастера · {medals}')
    assert page.locator('#progress').evaluate('e => e.value') == len(orders)
    for route in range(1, 13):
        page.evaluate(PLAY, dict(route=route, animated=animated, review=True))
    print('96 stops, 394 presses, 49 required stars, 63 medals, 12 routes after reload', flush=True)


def verify_retry(page, touch):
    def play(*ids):
        for name in ids:
            button = page.locator('#' + name)
            if touch:
                button.tap()
            else:
                button.press('Enter')

    play('routes-open', 'map-island', 'route-11')
    expect(page.locator('#follow')).to_contain_text('№ 742')
    play('map-mainland','route-3','map-island')
    expect(page.locator('#route-11')).to_have_attribute('aria-pressed','true')
    play('map-mainland')
    expect(page.locator('#follow')).to_contain_text('№ 248')
    play('follow')
    expect(page.locator('#issue')).to_have_text('Заказ 248 из 1000')
    expect(page.locator('#trip-status')).to_have_text('Остановка 1 из 8')
    play('p-part-a', 'press', 'hint')
    expect(page.locator('#undo.suggested')).to_have_count(1)
    expect(page.locator('#live')).to_contain_text('Снимите последний слой')
    # Ignore the recommendation to finish the longer but still valid print.
    play('p-part-b', 'rotate', 'press')
    expect(page.locator('#medal')).to_be_hidden()
    expect(page.locator('#album-IA-0248')).to_contain_text('✓')
    expect(page.locator('#next')).to_contain_text('Попробовать за минимум')
    play('next')
    expect(page.locator('#undo')).to_be_disabled()
    play('p-whole', 'rotate', 'press')
    expect(page.locator('#medal')).to_be_visible()
    expect(page.locator('#next')).to_contain_text('Следующая остановка')
    page.reload()
    expect(page.locator('#medal')).to_be_visible()
    expect(page.locator('#album-IA-0248.mastered')).to_have_count(1)
    expect(page.locator('#warning')).to_be_empty()
    saved = page.evaluate("JSON.parse(localStorage.getItem('inkfold.v1.primary')).data")
    assert saved['current']['moves'] == [{'id': 'whole', 'turn': 2}]
    assert saved['album']['IA-0248']['moves'] == [{'id': 'part-a', 'turn': 0}, {'id': 'part-b', 'turn': 1}]
    play('trip-map')
    expect(page.locator('#route-score')).to_have_text('1 из 8')
    expect(page.locator('#stop-1.finished')).to_have_count(1)
    play('follow')
    expect(page.locator('#issue')).to_have_text('Заказ 291 из 1000')
    print('248 retry preserved the two-layer receipt and advanced to 291', flush=True)


def run(browser, dist, width, animated):
    touch = width < 500
    for retry in (False, True):
        page = browser.new_page(viewport=dict(width=width, height=780), has_touch=touch,
                                reduced_motion='no-preference' if animated else 'reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(10000)

        def serve(route):
            if route.request.url.startswith(ORIGIN):
                route.fulfill(path=dist / (urlsplit(route.request.url).path[1:] or 'index.html'))
            else:
                errors.append(route.request.url)
                route.abort()

        page.route('**/*', serve)
        page.goto(ORIGIN)
        print(width, 'animated' if animated else 'reduce', end=' — ', flush=True)
        if retry:
            verify_retry(page, touch)
        else:
            verify_routes(page, animated)
        assert not errors, errors
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=ROOT / 'dist')
    parser.add_argument('--channel', default=os.environ.get('SMOKE_CHANNEL', 'msedge'))
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), 'Run npm run build first'
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=None if args.channel == 'bundled' else args.channel)
        for width, animated in [(320, False), (1280, True)]:
            run(browser, args.dist.resolve(), width, animated)
        browser.close()
