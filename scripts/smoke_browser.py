"""Smoke the local production build in an isolated (signed-out) browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
import json
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
assert (root / 'dist/index.html').is_file(), 'Run npm run build first'
evidence = root / 'docs/evidence'
evidence.mkdir(exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root/'dist')))
url = f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'), headless=True)
        for width,height in [(320,568),(390,844),(820,1180),(1440,900)]:
            context = browser.new_context(viewport={'width':width,'height':height}, reduced_motion='reduce', has_touch=width<500, locale='ru-RU')
            page = context.new_page()
            external, errors = [], []
            page.on('request', lambda r: external.append(r.url) if not r.url.startswith(url) else None)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(url)
            hit = lambda selector: page.locator(selector).press('Enter') if width>=500 else page.locator(selector).tap()
            def accepted(n):
                assert page.locator(f'#album-IA-{n:04d}').inner_text().startswith('✓'), f'not accepted: {n}'
            def layout():
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), ('overflow',width)
                small=page.locator('button:visible').evaluate_all('(buttons)=>buttons.filter(b=>b.getBoundingClientRect().height<43.9 || b.getBoundingClientRect().width<43.9).map(b=>b.id)')
                assert not small, ('small target',small)
            layout()
            assert page.locator('#sheet [role=img]').get_attribute('aria-describedby')=='inspect'
            assert 'строка 1, столбец 1' in page.locator('#inspect').inner_text()
            hit('#press'); accepted(1); page.reload(); accepted(1)
            hit('#next'); hit('#p-square'); hit('#press'); hit('#p-tower'); hit('#press')
            assert not page.locator('#next').is_visible(), 'wrong print accepted'
            hit('#hint'); assert page.locator('#live').inner_text()
            hit('#undo'); hit('#undo'); hit('#p-tower'); hit('#press'); hit('#p-square'); hit('#press'); accepted(2)
            hit('#next')
            for i in range(3):
                hit('#rotate')
                assert 'строка' in page.locator('#live').inner_text()
            assert '270°' in page.locator('#live').inner_text()
            assert 'строка 1, столбцы 1, 2; строка 2, столбец 1' in page.locator('#live').inner_text()
            hit('#press'); accepted(3); hit('#next')
            hit('#p-posts'); hit('#press'); hit('#p-lintels'); hit('#press'); accepted(4)
            hit('#next'); hit('#p-lanterns'); hit('#press'); hit('#p-drain'); hit('#press'); hit('#p-street')
            assert 'строка 2, столбцы 1, 2, 3' in page.locator('#live').inner_text()
            assert page.locator('#press').get_attribute('aria-describedby')=='inspect'
            layout()
            if width in (390,1440) and os.environ.get("SMOKE_EVIDENCE","1")!="0":
                page.evaluate('window.scrollTo(0,0)')
                page.screenshot(path=str(evidence/f'inkfold-{width}.png'),full_page=True,animations='disabled')
                if width == 1440:
                    page.add_style_tag(content='html{filter:grayscale(1)}')
                    page.screenshot(path=str(evidence/'inkfold-monochrome.png'),full_page=True,animations='disabled')
            hit('#press'); accepted(5); assert page.locator('#next').is_visible()
            page.reload()
            for n in range(1,6):
                accepted(n)
            assert not errors and not external, (errors,external)
            print(f'{width}x{height}: five wins restored; invalid order rejected; target sizes/no overflow/no external requests')
            context.close()
        # Real browser migration: one unknown historic plate does not erase the album.
        manifest = json.loads((root/'docs/campaign-manifest.json').read_text(encoding='utf-8'))
        old_proofs = {order['id']:order['verifiedRecipe'] for order in manifest[:5]}
        old_proofs['IA-0001'] = [{'id':'retired-stamp','turn':0}]
        legacy = {'schema':1,'data':{'levelId':'IA-0001','moves':old_proofs['IA-0001'],
            'muted':True,'patterns':True,'album':old_proofs}}
        page = browser.new_page()
        page.add_init_script("(legacy=>{const key='inkfold.v1.primary';"
            "if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(legacy));})("
            + json.dumps(legacy) + ")")
        page.goto(url)
        for n in range(2,6):
            accepted(n)
        assert not page.locator('#album-IA-0001').inner_text().startswith('✓')
        assert 'сохранены отдельно' in page.locator('#warning').inner_text()
        page.locator('#press').press('Enter')
        page.reload()
        for n in range(1,6):
            accepted(n)
        payload = page.evaluate("JSON.parse(localStorage.getItem('inkfold.v1.primary'))")
        assert payload['schema']==2
        assert any(x['id']=='IA-0001' and x['value']['moves'][0]['id']=='retired-stamp' for x in payload['data']['held'])
        print('legacy browser storage: four matching completions survive unknown recipe; new entry persists')
        def seed_slots(test_page, primary, backup):
            test_page.add_init_script("((values)=>{if(location.protocol!=='http:'||sessionStorage.seeded)return;"
                "for(let i=0;i<2;i++)localStorage.setItem('inkfold.v1.'+['primary','backup'][i],values[i]);"
                "sessionStorage.seeded='yes';})(" + json.dumps([primary,backup]) + ")")
        unrecognized = browser.new_page()
        legacy['data']['levelId']='IA-000X'
        original=json.dumps(legacy)
        seed_slots(unrecognized, original, original)
        unrecognized.goto(url)
        warning=unrecognized.locator('#warning').inner_text()
        assert 'сохранены отдельно' in warning
        for button in ('#pattern','#sound'):
            unrecognized.locator(button).press('Enter')
        unrecognized.reload()
        assert unrecognized.evaluate("['primary','backup'].every(k=>JSON.parse(localStorage.getItem('inkfold.v1.'+k)).data.held.some(h=>h.kind==='raw'&&h.value.value.levelId==='IA-000X'))")
        unrecognized.close()

        oversized=browser.new_page()
        unknown=json.dumps({'schema':3,'data':{'archive':'q'*450010}})
        seed_slots(oversized,original,unknown)
        oversized.goto(url)
        assert 'Перезапись отключена' in oversized.locator('#warning').inner_text()
        for button in ('#pattern','#sound'):
            oversized.locator(button).press('Enter')
        oversized.reload()
        assert oversized.evaluate("(values)=>['primary','backup'].every((key,i)=>localStorage.getItem('inkfold.v1.'+key)===values[i])",[original,unknown])
        oversized.close()
        print('browser persistence: two writes retain malformed active ID; oversized future backup stays byte-identical')
        browser.close()
finally:
    server.shutdown()
    server.server_close()
