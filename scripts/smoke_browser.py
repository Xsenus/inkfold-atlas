"""Smoke the local production build in an isolated (signed-out) browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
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
            hit('#press'); accepted(1); page.reload(); accepted(1)
            hit('#next'); hit('#p-square'); hit('#press'); hit('#p-tower'); hit('#press')
            assert not page.locator('#next').is_visible(), 'wrong print accepted'
            hit('#hint'); assert page.locator('#live').inner_text()
            hit('#undo'); hit('#undo'); hit('#p-tower'); hit('#press'); hit('#p-square'); hit('#press'); accepted(2)
            hit('#next')
            for i in range(3):
                hit('#rotate')
            hit('#press'); accepted(3); hit('#next')
            hit('#p-posts'); hit('#press'); hit('#p-lintels'); hit('#press'); accepted(4)
            hit('#next'); hit('#p-lanterns'); hit('#press'); hit('#p-drain'); hit('#press'); hit('#p-street')
            layout()
            if width in (390,1440):
                page.evaluate('window.scrollTo(0,0)')
                page.screenshot(path=str(evidence/f'inkfold-{width}.png'),full_page=True,animations='disabled')
                if width == 1440:
                    page.add_style_tag(content='html{filter:grayscale(1)}')
                    page.screenshot(path=str(evidence/'inkfold-monochrome.png'),full_page=True,animations='disabled')
            hit('#press'); accepted(5); assert page.locator('#next').is_hidden()
            page.reload()
            for n in range(1,6):
                accepted(n)
            assert not errors and not external, (errors,external)
            print(f'{width}x{height}: five wins restored; invalid order rejected; target sizes/no overflow/no external requests')
            context.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
