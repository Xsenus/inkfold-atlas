"""Open a V2 save from the previous fixed catalog and cross into the next series."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
assert (root/'dist/index.html').is_file(), 'Run npm run build first'
manifest=json.loads((root/'docs/campaign-manifest.json').read_text(encoding='utf-8'))
checkpoint=int(os.environ.get('CAMPAIGN_UPGRADE_FROM','48'))
assert checkpoint in (48,72,96,120,144,168,192,216,240,264,288,312,336,360,384,408,432,456,480,504,528,552,576,600,624,648,672,696,720,744,768,792,816,840,864,888,912,936,960,984) and len(manifest)>checkpoint, 'Requires the next checkpoint'
earlier,active,following=manifest[:checkpoint-1],manifest[checkpoint-1],manifest[checkpoint]
older_album={entry['id']:{'revision':entry['revision'],'moves':entry['verifiedRecipe']} for entry in earlier}
recipe=active['verifiedRecipe']
stopped=len(recipe)-2
assert stopped>=1 and active['id']==f'IA-{checkpoint:04d}' and following['id']==f'IA-{checkpoint+1:04d}'
snapshot={'schema':2,'data':{'levelId':active['id'],'current':{'revision':active['revision'],'moves':recipe[:stopped]},
    'album':older_album,'muted':True,'patterns':True,'held':[]}}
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
            ext,errors=[],[]
            page.on('request',lambda r:ext.append(r.url) if not r.url.startswith(url) else None)
            page.on('pageerror',lambda e:errors.append(str(e)))
            key='inkfold.v1.primary'
            page.add_init_script("(value=>{const key='inkfold.v1.primary';"
                "if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(value));})("
                +json.dumps(snapshot)+")")
            page.goto(url)
            use=lambda sel:page.locator(sel).tap() if width<500 else page.locator(sel).press('Enter')
            def lay(move):
                use('#p-'+move['id'])
                for _ in range(4):
                    if f"», {move['turn']*90}°" in page.locator('#inspect').inner_text():
                        break
                    use('#rotate')
                else:
                    raise AssertionError(('expected turn was missing',move))
                use('#press')
            assert page.locator('#title').inner_text()==active['name']
            assert page.locator('#counter').inner_text().startswith(f'Слои: {stopped} из ')
            assert page.locator('#album-series-title').inner_text().endswith('7/8')
            assert page.locator('#warning').inner_text()==''
            for move in recipe[stopped:]: lay(move)
            assert page.locator('#album-'+active['id']).inner_text().startswith('✓')
            assert page.locator('#album-series-title').inner_text().endswith('8/8')
            use('#next')
            assert page.locator('#album-'+active['id']).count()==0
            assert page.locator('#album-'+following['id']).get_attribute('aria-current')=='page'
            assert page.locator('#album-series-title').inner_text().startswith(following['series']+' · ')
            for move in following['verifiedRecipe']: lay(move)
            if checkpoint in (408,432,456,480,504,528,552,576,600,624,648,672,696,720,744,768,792,816):
                assert page.locator('#sound').get_attribute('aria-pressed')=='false'
                assert page.locator('#pattern').get_attribute('aria-pressed')=='true'
                use('#sound')
                use('#pattern')
                assert page.locator('body').evaluate("(e) => e.classList.contains('soft-pattern')")
            page.reload()
            assert page.locator('#title').inner_text()==following['name']
            assert page.locator('#album-'+following['id']).inner_text().startswith('✓')
            assert page.locator('#album-series-title').inner_text().endswith('1/8')
            saved=page.evaluate("(k)=>JSON.parse(localStorage.getItem(k))",key)
            assert saved['schema']==2
            data=saved['data']
            assert data['held']==[] and len(data['album'])==checkpoint+1
            if checkpoint in (408,432,456,480,504,528,552,576,600,624,648,672,696,720,744,768,792,816):
                assert (data['muted'],data['patterns'])==(False,False)
                assert page.locator('#sound').get_attribute('aria-pressed')=='true'
                assert page.locator('#pattern').get_attribute('aria-pressed')=='false'
                assert page.locator('body').evaluate("(e) => e.classList.contains('soft-pattern')")
                print(f'{width}x{height}: V2 retains both settings through reload')
            assert {k:data['album'][k] for k in older_album}==older_album
            assert data['album'][active['id']]['moves']==recipe
            assert not ext and not errors,(ext,errors)
            print(f'{width}x{height}: historical V2 resumes {active["id"]} at step {stopped}, preserves {checkpoint-1}, crosses to {following["id"]} and restores {checkpoint+1}')
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
