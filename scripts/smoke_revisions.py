"""Prove changed levels keep the historical receipts without accepting the new revision."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
assert (root/'dist/index.html').is_file(), 'Run npm run build first'
old=json.loads((root/'tests/fixtures/revisions-57-72-v1.json').read_text(encoding='utf-8'))['records']
manifest={x['id']:x for x in json.loads((root/'docs/campaign-manifest.json').read_text(encoding='utf-8'))}
earlier={'IA-0048':{'revision':manifest['IA-0048']['revision'],'moves':manifest['IA-0048']['verifiedRecipe']}}
legacy={e['level']['id']:{'revision':1,'moves':e['proof']['recipe']} for e in old}
alternate={'IA-0057':[('reversible',2),('ground',0),('correction',0),('index',0)],
    'IA-0072':[('bypass',0),('foundation',0),('repair',2),('seal',0)]}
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
            for ident in legacy:
                page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce')
                errors,ext=[],[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('request',lambda r:ext.append(r.url) if not r.url.startswith(url) else None)
                seed={'schema':2,'data':{'levelId':ident,'current':{'revision':1,'moves':legacy[ident]['moves'][:1]},
                    'album':{**earlier,**legacy},'muted':True,'patterns':True,'held':[]}}
                page.add_init_script("(value=>{const key='inkfold.v1.primary';"
                    "if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(value));})("
                    +json.dumps(seed)+")")
                page.goto(url)
                use=lambda sel:page.locator(sel).tap() if width<500 else page.locator(sel).press('Enter')
                assert not page.locator('#album-'+ident).inner_text().startswith('✓')
                assert page.locator('#counter').inner_text().startswith('Слои: 0 из ')
                assert 'сохранены отдельно' in page.locator('#warning').inner_text()
                recipe=manifest[ident]['verifiedRecipe'] if width<500 else [{'id':part,'turn':t} for part,t in alternate[ident]]
                for move in recipe:
                    use('#p-'+move['id'])
                    for _ in range(4):
                        if f"», {move['turn']*90}°" in page.locator('#inspect').inner_text(): break
                        use('#rotate')
                    else:
                        raise AssertionError(('turn unavailable',ident,move))
                    use('#press')
                assert page.locator('#album-'+ident).inner_text().startswith('✓')
                use('#pattern')
                page.reload()
                assert page.locator('#album-'+ident).inner_text().startswith('✓')
                for key in ('inkfold.v1.primary','inkfold.v1.backup'):
                    payload=page.evaluate("(k)=>JSON.parse(localStorage.getItem(k)).data",key)
                    assert payload['album'][ident]=={'revision':2,'moves':recipe}
                    assert payload['album']['IA-0048']==earlier['IA-0048']
                    found={x['id']:x['value'] for x in payload['held'] if x['kind']=='album'}
                    assert found==legacy
                assert not errors and not ext,(errors,ext)
                page.close()
            print(f'{width}x{height}: both revised orders accept only new proofs; original receipts survive both slots')
        browser.close()
finally:
    server.shutdown()
    server.server_close()
