"""Verify the old IA-0116 receipt is retained without being credited as v2."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
assert (root/'dist/index.html').is_file(), 'Run npm run build first'
legacy=json.loads((root/'tests/fixtures/revision-116-v1.json').read_text(encoding='utf-8'))
manifest=json.loads((root/'docs/campaign-manifest.json').read_text(encoding='utf-8'))
ident='IA-0116'
original={'revision':1,'moves':legacy['proof']['recipe']}
earlier={o['id']:{'revision':o['revision'],'moves':o['verifiedRecipe']} for o in manifest[:115]}
assert manifest[115]['id']==ident and manifest[115]['revision']==2
seed={'schema':2,'data':{'levelId':ident,'current':{'revision':1,'moves':original['moves'][:1]},
    'album':{**earlier,ident:original},'muted':True,'patterns':True,'held':[]}}
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'dist')))
url=f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'),headless=True)
        for width,height,target in ((390,844,1),(1440,900,3)):
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce')
            errors,ext=[],[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('request',lambda r:ext.append(r.url) if not r.url.startswith(url) else None)
            page.add_init_script("(value=>{const key='inkfold.v1.primary';"
                "if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(value));})("
                +json.dumps(seed)+")")
            page.goto(url)
            use=lambda selector:page.locator(selector).tap() if width<500 else page.locator(selector).press('Enter')
            order='#album-'+ident
            assert not page.locator(order).inner_text().startswith('✓')
            assert page.locator('#counter').inner_text().startswith('Слои: 0 из ')
            assert 'сохранены отдельно' in page.locator('#warning').inner_text()
            use('#p-imitation');use('#press')
            assert page.locator('#sheet .cell').nth(12).inner_text()=='≋'
            assert not page.locator('#next').is_visible()
            use('#undo')
            if target==3:
                use('#p-serial');use('#press')
            use('#p-pair');use('#rotate')
            if target==3:
                use('#rotate')
            assert f"», {target*90}°" in page.locator('#inspect').inner_text()
            use('#press')
            if target==1:
                use('#p-serial');use('#press')
            assert page.locator(order).inner_text().startswith('✓')
            assert page.locator('#sheet .cell').nth(12).inner_text()=='·'
            use('#pattern')
            page.reload()
            assert page.locator(order).inner_text().startswith('✓')
            for slot in ('inkfold.v1.primary','inkfold.v1.backup'):
                data=page.evaluate("(key)=>JSON.parse(localStorage.getItem(key)).data",slot)
                assert {k:data['album'][k] for k in earlier}==earlier
                assert data['album'][ident]['revision']==2
                assert {'kind':'album','id':ident,'value':original} in data['held']
            assert not errors and not ext,(errors,ext)
            print(f'{width}x{height}: IA-0116 v1 not credited; old record preserved in both slots; v2 verified at {target*90} deg')
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
