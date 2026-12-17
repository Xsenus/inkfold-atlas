"""Replay the fixed control campaign through real keyboard/touch controls."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
assert (root/'dist/index.html').is_file(), 'Run npm run build first'
manifest=json.loads((root/'docs/campaign-manifest.json').read_text(encoding='utf-8'))
assert len(manifest)>=24, 'The regression anchor requires the first 24 orders'
requested=os.environ.get('CAMPAIGN_SMOKE_COUNT','24')
count=len(manifest) if requested=='all' else int(requested)
assert 1<=count<=len(manifest), 'Requested count is outside the fixed manifest'
sample=manifest[:count]
series_ids=list(dict.fromkeys(order['seriesId'] for order in manifest))
evidence=root/'docs/evidence'
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'dist')))
url=f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'),headless=True)
        for width,height in ((390,844),(1440,900)):
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce')
            external,errors=[],[]
            page.on('request',lambda req: external.append(req.url) if not req.url.startswith(url) else None)
            page.on('pageerror',lambda err: errors.append(str(err)))
            page.goto(url)
            use=lambda selector: page.locator(selector).tap() if width<500 else page.locator(selector).press('Enter')
            for i,order in enumerate(sample):
                assert page.locator('#title').inner_text()==order['name'], order['id']
                if order['id']=='IA-0011':
                    use('#p-test-ink');use('#press');assert not page.locator('#next').is_visible()
                    use('#undo')
                for move in order['verifiedRecipe']:
                    use('#p-'+move['id'])
                    for _ in range(4):
                        if f"», {move['turn']*90}°" in page.locator('#inspect').inner_text():
                            break
                        use('#rotate')
                    else:
                        raise AssertionError(('turn unreachable',order['id'],move))
                    use('#press')
                assert page.locator('#album-'+order['id']).inner_text().startswith('✓'),order['id']
                assert page.locator('#target .cell').all_text_contents()==page.locator('#sheet .cell').all_text_contents()
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (width,order['id'])
                if i+1<len(sample):
                    use('#next')
            assert page.locator('#next').is_visible()==(count<len(manifest))
            page.reload()
            end=0
            for i,series in enumerate(series_ids):
                prefix=[o for o in sample if o['seriesId']==series]
                if not prefix:
                    break
                if len(series_ids)>1:
                    page.locator('#album-series-number').fill(str(i+1))
                    page.locator('#album-series-number').press('Enter')
                assert page.locator('#album-series-title').inner_text().endswith('/'+str(sum(o['seriesId']==series for o in manifest)))
                seen=set()
                while True:
                    assert 1<=page.locator('#album-orders button').count()<=8
                    for order in prefix:
                        b=page.locator('#album-'+order['id'])
                        if b.count():
                            assert b.inner_text().startswith('✓'),order['id']
                            seen.add(order['id'])
                    if len(seen)==len(prefix):
                        break
                    use('#album-next-page')
                end+=len(seen)
            assert end==count
            assert not external and not errors, (external,errors)
            if os.environ.get('SMOKE_EVIDENCE','1')!='0' and count==24:
                page.screenshot(path=str(evidence/f'series-album-{width}.png'),full_page=True,animations='disabled')
            print(f'{width}x{height}: {count} accepted and restored, bounded series pages, exact plate poses/cells, local only')
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
