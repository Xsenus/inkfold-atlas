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
            def lay(move,order_id):
                use('#p-'+move['id'])
                for _ in range(4):
                    if f"», {move['turn']*90}°" in page.locator('#inspect').inner_text():
                        break
                    use('#rotate')
                else:
                    raise AssertionError(('turn unreachable',order_id,move))
                use('#press')
            for i,order in enumerate(sample):
                assert page.locator('#title').inner_text()==order['name'], order['id']
                assert page.locator('#album-'+order['id']).get_attribute('aria-current')=='page', order['id']
                if not i or sample[i-1]['seriesId']!=order['seriesId']:
                    assert page.locator('#album-series-title').inner_text().startswith(order['series']+' · ')
                    assert page.locator('#album-orders button').count()<=8
                    if i:
                        assert page.locator('#album-'+sample[i-1]['id']).count()==0
                if order['id']=='IA-0011':
                    use('#p-test-ink');use('#press');assert not page.locator('#next').is_visible()
                    use('#undo')
                if order['id']=='IA-0028':
                    for id in ('patch','tunnel','edge'):
                        lay({'id':id,'turn':0},order['id'])
                    assert not page.locator('#next').is_visible(), 'Cover applied too early accepted'
                    for _ in range(3):
                        use('#undo')
                if order['id']=='IA-0049':
                    use('#p-slots');use('#rotate')
                    assert '180°' in page.locator('#inspect').inner_text()
                    use('#rotate')
                    assert '», 0°' in page.locator('#inspect').inner_text()
                if order['id']=='IA-0069':
                    lay({'id':'outside','turn':0},order['id'])
                    assert page.locator('#counter').inner_text().startswith('1 /')
                    assert not page.locator('#next').is_visible()
                    use('#undo')
                if order['id']=='IA-0088':
                    for id in ('flap','ink-blue','ink-orange','ink-dark'):
                        lay({'id':id,'turn':0},order['id'])
                    assert not page.locator('#next').is_visible(), 'Cover applied before the disputed intersection accepted'
                    for _ in range(4):
                        use('#undo')
                solution=order['verifiedRecipe']
                if width>=500 and order['id'] in ('IA-0057','IA-0072','IA-0096'):
                    alternatives={
                        'IA-0057':[('reversible',2),('ground',0),('correction',0),('index',0)],
                        'IA-0072':[('bypass',0),('foundation',0),('repair',2),('seal',0)],
                        'IA-0096':[('background',0),('left-cap',0),('arrow',1),('right-cap',0),('ribbon',0),('seal',0)],
                    }
                    solution=[{'id':part,'turn':turn} for part,turn in alternatives[order['id']]]
                for move in solution:
                    lay(move,order['id'])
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
            assert page.locator('#title').inner_text()==sample[-1]['name']  # album browsing must not switch the game
            assert not external and not errors, (external,errors)
            if os.environ.get('SMOKE_EVIDENCE','1')!='0' and count in (24,48,72,96):
                page.screenshot(path=str(evidence/({24:'series-album',48:'secondary',72:'tertiary',96:'quaternary'}[count]+f'-{width}.png')),full_page=True,animations='disabled')
            print(f'{width}x{height}: {count} accepted and restored, bounded series pages, exact plate poses/cells, local only')
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
