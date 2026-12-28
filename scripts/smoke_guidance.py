"""Exercise undo and restart, then replay orders using the on-screen hints."""
import argparse
from check_postage import check_postage
from campaign_journal import write_journal
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--dist', type=Path, default=ROOT / 'dist')
parser.add_argument('--channel', default=os.environ.get('SMOKE_CHANNEL', 'msedge'))
parser.add_argument('--motion', action='store_true', help='check press, rotation and reward animations on every order')
parser.add_argument('--roller', action='store_true', help='print every layer with the manual roller and verify its trial impression')
parser.add_argument('--count', type=int, default=1000, help='play this many orders, starting at 1')
parser.add_argument('--journal', type=Path, help='write a standalone, searchable HTML replay of the full campaign')
args = parser.parse_args()
if args.journal and (args.count != 1000 or args.roller):
    parser.error('--journal requires a full campaign with the automatic press')
DIST = args.dist.resolve()
assert (DIST / 'index.html').is_file(), 'Run npm run build first'
orders = json.loads((ROOT / 'docs/campaign-manifest.json').read_text(encoding='utf-8'))
assert len(orders) == 1000 and 1 <= args.count <= len(orders)
orders = orders[:args.count]

# No game imports, internal state injection, recipe or localStorage seeding.
run = r"""({names, last, animate, roller, journal}) => {
  const el = id => document.getElementById(id);
  const read = id => el(id).textContent;
  function check(condition, label) {
    if (!condition) throw Error(read('issue') + ': ' + label + ' — ' + read('live'));
  }
  function click(id) {
    check(el(id) && !el(id).disabled && !el(id).hidden, id);
    el(id).click();
  }
  function motion(selector) {
    const node = document.querySelector(selector);
    check(node && !!node.getAnimations().length === animate, 'motion ' + selector);
  }
  const sheet = id => Array.from(el(id).querySelectorAll('.cell'), c => c.textContent).join('');
  if(!roller&&el('light-switch').getAttribute('aria-pressed')!=='true')click('light-switch');
  let presses = 0, goals = 0;
  const stamps=[], logs=[];
  const encode=id=>sheet(id).replace(/./gu,c=>({'·':'.','≋':'B','●':'O','×':'K'}[c]??'?'));
  for (const {id,name} of names) {
    check(read('title') === name, 'order');
    check(el('hint').disabled === false, 'order already complete');
    const goal = read('pose').match(/Цель мастера.*?(\d+)/);
    let layers = 0;
    const steps = [];
    if(journal)logs.push({id, goal:goal?Number(goal[1]):null, plates:el('plates').childElementCount,
        target:encode('target'), steps});
    while (!el('hint').disabled) {
      check(layers < 6, 'too many moves');
      const before = sheet('sheet');
      click('hint');
      check(read('hint-label') === 'Показать ход', 'no optional hint');
      const clue = Array.from(el('sheet').querySelectorAll('.cell')).findIndex(c => c.classList.contains('clue'));
      check(clue >= 0 && el('target').querySelectorAll('.cell')[clue].classList.contains('clue'), 'no cell clue');
      check(before[clue] !== sheet('target')[clue], 'wrong clue');
      check(document.documentElement.scrollWidth <= innerWidth, 'hint overflow');
      click('hint');
      const suggested = el('plates').querySelector('.suggested');
      const turn = read('live').match(/\((\d+)°\)/)?.[1];
      check(suggested && turn && before === sheet('sheet'), 'unusable hint');
      click(suggested.id);
      motion('.plate[aria-pressed=true] .miniature');
      if(!roller&&!el('angles').hidden){
        const exact='angle-'+(Number(turn)/90);
        check(el(exact),'missing permitted angle');
        if(el(exact).getAttribute('aria-pressed')!=='true'){
          click(exact);
          motion('#'+exact+' .miniature');
        }
        check(el(exact).getAttribute('aria-pressed')==='true','wrong tray position');
        check(read('inspect').includes('», '+turn+'°'),'direct turn');
      }
      for (let i=0; i<4 && !read('inspect').includes('», '+turn+'°'); i++) {
        click('rotate');
        motion('.plate[aria-pressed=true] .miniature');
      }
      check(read('inspect').includes('», '+turn+'°'), 'unreachable turn');
      const preview=roller?null:Array.from(el('sheet').querySelectorAll('.cell'),
        c=>c.querySelector('.test-ink')?.dataset.symbol??c.textContent).join('');
      if(!roller){
        check(el('light-report').dataset.outcome!=='blocked','reachable hint rejected');
        check(el('sheet').querySelectorAll('.test-ink').length>0,'missing light projection');
        check(before===sheet('sheet'),'projection used ink');
        const speech=read('light-cells');
        const side=Math.sqrt(before.length);
        for(const [change,label] of Object.entries({right:'Исправятся',cover:'Нужно будет перекрыть',
          same:'Без изменения цвета',stain:'Бумага будет закрашена'})){
          const rows=[];
          const fields=el('sheet').querySelectorAll('.cell');
          for(let row=0;row<side;row++){
            const columns=[];
            for(let col=0;col<side;col++){
              if(fields[row*side+col].querySelector('.test-ink')?.dataset.change===change)columns.push(col+1);
            }
            if(columns.length)rows.push('строка '+(row+1)+', '+(columns.length===1?'столбец ':'столбцы ')+columns.join(', '));
          }
          check(rows.length?speech.includes(label+' — '+rows.join('; ')+'.'):!speech.includes(label),'spoken mark '+change);
        }
      }
      if(roller){
        const handle=el('roll-handle');
        check(!handle.hidden,'roller unavailable');
        const key=k=>handle.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
        key('End');
        const sample=document.querySelector('.roll-impression');
        check(sample&&handle.getAttribute('aria-valuenow')==='100'&&before===sheet('sheet'),'trial');
        const expected=sample.textContent;
        key('Enter');
        check(!sample.isConnected&&expected===sheet('sheet'),'trial and print differ');
        check(!document.querySelector('.brayer').getAnimations().length,'second automatic pass');
      }else{
        click('press');
        motion('.brayer');
        check(preview===sheet('sheet'),'actual print differs from projection');
        check(!el('sheet').querySelector('.test-ink'),'stale projection');
      }
      motion('#sheet');
      motion('#sheet .cell:nth-child('+(clue+1)+')');
      layers++;
      if(journal){
        const plate = suggested.querySelector('.plate-name').firstChild.textContent;
        const angle = Number(suggested.querySelector('small').textContent.match(/(\d+)°$/)?.[1]);
        const actual = encode('sheet');
        check(plate && angle===Number(turn) && /^[.BOK]+$/.test(actual) && actual.length===before.length,'journal layer');
        steps.push({plate,angle,sheet:actual});
      }
      check(sheet('sheet')[clue] === sheet('target')[clue] && !read('warning'), 'print/save');
    }
    check(read('album-'+id).startsWith('✓') && sheet('sheet') === sheet('target'), 'wrong proof');
    motion(['.streetcar', '.petals', '.glints use', '.sailboat', '.cable-car', '.locomotive'][document.body.dataset.edition]);
    motion(goal ? '#medal svg' : '#stamp');
    motion('#post-proof');
    if (goal) {
      check(layers === Number(goal[1]) && read('inspect').includes('Цель мастера'), 'minimum not met');
      goals++;
    }
    check(el('next').hidden === (id === 'IA-1000'), 'unexpected next control');
    if(!roller){
      click('compare');
      click('trace-open');
      check(sheet('trace-board')===sheet('target'),'trace pixels');
      check(el('trace-rows').childElementCount===layers,'trace height');
      check(!el('trace-cut').hidden&&!el('trace-area').hidden,'missing stack');
      click('close-proof');
    }
    if(!roller)stamps.push({name,cells:sheet('sheet')});
    if (id !== last) click('next');
    presses += layers;
  }
  return {presses, goals, stamps, logs};
}"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def verify_alternative(browser, url, width):
    # Separate profiles keep this regression out of the campaign totals.
    touch = width < 500
    page = browser.new_page(viewport={'width': width, 'height': 844}, has_touch=touch)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)

    def play(*controls):
        for control in controls:
            button = page.locator('#' + control)
            if touch:
                button.tap()
            else:
                button.press('Enter')

    play('album-IA-0002', 'p-square', 'press', 'p-tower', 'press', 'hint')
    assert 'Снимите 2 слоя.' in page.locator('#live').inner_text()
    assert page.locator('#undo.suggested').count() == 1
    play('undo', 'hint')
    assert 'последний слой' in page.locator('#live').inner_text()
    play('undo', 'hint', 'hint')
    assert page.locator('#p-tower.suggested').count() == 1

    jump = page.locator('#album-series-number')
    jump.fill('31')
    jump.press('Enter')
    play('album-IA-0248', 'p-part-a', 'press', 'p-part-b', 'rotate', 'press')
    assert 'в альбом' in page.locator('#inspect').inner_text()
    play('restart', 'hint', 'hint')
    assert '180°' in page.locator('#live').inner_text()
    play('p-whole', 'rotate', 'press')
    assert 'Цель мастера выполнена' in page.locator('#inspect').inner_text()
    page.reload()
    assert 'Цель мастера выполнена' in page.locator('#inspect').inner_text()
    # Compare the two-plate first proof with a one-plate master solution.
    before = page.evaluate('JSON.stringify(localStorage)')
    play('compare', 'first-print')
    pair = page.locator('#enlarged')
    assert '2/2' in pair.inner_text() and '1/1' in pair.inner_text()
    assert pair.locator('.clue').count() == 0
    assert page.locator('#layers button').count() == 3
    page.locator('#layers button').nth(1).click()
    assert pair.locator('.clue').count() > 0
    assert pair.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    play('first-print')
    assert page.locator('#layers button').count() == 2
    assert 'Образец заказа' in pair.inner_text()
    play('close-proof')
    assert page.evaluate('JSON.stringify(localStorage)') == before
    play('restart', 'compare', 'first-print')
    assert 'чистый лист' in pair.inner_text() and '2/2' in pair.inner_text()
    play('play-layers','first-print')
    assert page.locator('#play-layers').get_attribute('aria-pressed') == 'false'
    assert not page.locator('#sequence').is_visible()
    play('close-proof')
    assert not page.locator('#warning').inner_text()
    assert not errors, errors
    page.close()


with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(DIST))) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel=None if args.channel == 'bundled' else args.channel, headless=True)
            page = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='no-preference' if args.motion else 'reduce')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            url = f'http://127.0.0.1:{server.server_port}/'
            for width in (390, 1440):
                verify_alternative(browser, url, width)
            page.on('request', lambda req: errors.append(req.url) if not req.url.startswith(url) else None)
            page.goto(url)
            print('Manual roller' if args.roller else 'Press', 'motion' if args.motion else 'reduced')
            stamps, logs = [], []
            presses = goals = 0
            for i in range(0, len(orders), 10):
                rows = [{'id': r['id'], 'name': r['name']} for r in orders[i:i + 10]]
                counts = page.evaluate(run, {'names': rows, 'last': orders[-1]['id'], 'animate': args.motion,
                                             'roller': args.roller, 'journal': bool(args.journal)})
                logs.extend(counts['logs'])
                stamps.extend(counts['stamps'])
                presses += counts['presses']
                goals += counts['goals']
                if i % 100 == 90 and len(rows) == 10:
                    print('Verified', i + 10, 'orders', presses, 'presses', goals, 'goals', flush=True)
            page.reload()
            assert page.locator('#title').inner_text() == orders[-1]['name']
            assert page.locator('#progress').evaluate('el => el.value') == len(orders)
            if len(orders) == 1000:
                assert page.locator('#master-total').inner_text().endswith('691')
                assert goals == 691, goals
                assert presses == 4174, presses
                if not args.roller:
                    check_postage(page,stamps)
                if args.journal:
                    write_journal(page, orders, logs, args.journal)
            assert not errors, errors
            print(f'{len(orders)} orders restored, {presses} presses, {goals} optional goals')
            browser.close()
    finally:
        server.shutdown()
