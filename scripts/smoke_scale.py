"""Benchmark bounded album DOM on 1000 deliberately repeated, synthetic records."""
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
with socket.socket() as probe:
    probe.bind(('127.0.0.1',0))
    port=probe.getsockname()[1]
base=f'http://127.0.0.1:{port}/'
process=subprocess.Popen(['node',str(root/'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',str(port),'--strictPort'],
    cwd=root,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
    creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
results=[]
try:
    for _ in range(80):
        assert process.poll() is None, 'Isolated Vite server stopped'
        try:
            with urlopen(base,timeout=.5) as response:
                if response.status==200:
                    break
        except OSError:
            time.sleep(.25)
    else:
        raise AssertionError('Isolated Vite server did not start')
    actual=(root/'dist/index.html').read_text(encoding='utf-8')
    assert 'scale-app' not in actual
    for bundle in (root/'dist/assets').glob('*.js'):
        assert 'Синтетический заказ' not in bundle.read_text(encoding='utf-8')
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'),headless=True)
        for width,height in ((390,844),(1440,900)):
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce')
            errors,external=[],[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('request',lambda r:external.append(r.url) if not r.url.startswith(base) else None)
            # Swap the entry only inside this test browser to run real gameplay/album code.
            page.route('**/src/main.ts',lambda route:route.fulfill(content_type='application/javascript',
                body="import '/tests/fixtures/scale-app.ts';"))
            stamp=[{'id':'scale-stamp','turn':0}]
            active='IA-0019'
            album={f'IA-{n:04d}':{'revision':1,'moves':stamp} for n in range(1,1001) if n!=19}
            data={'schema':2,'data':{'levelId':active,'current':{'revision':1,'moves':[]},
                'album':album,'muted':True,'patterns':True,'held':[]}}
            page.add_init_script("(value=>{const k='inkfold.v1.primary'; if(location.protocol==='http:'&&!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(value));})("
                +json.dumps(data)+")")
            page.goto(base)
            page.wait_for_selector('#album-IA-0019')
            press=lambda sel:page.locator(sel).tap() if width<500 else page.locator(sel).press('Enter')
            assert page.locator('#album-orders button').count()==4
            assert page.locator('#album-series-title').inner_text().endswith('19/20')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            result=page.evaluate("""() => {
                const album=document.querySelector('#album'), mark=document.querySelector('#album-IA-0019');
                const observer=new MutationObserver(()=>{}); observer.observe(album,{subtree:true,attributes:true,childList:true,characterData:true});
                const samples=(sel,n)=>Array.from({length:n},()=>{
                    const start=performance.now();document.querySelector(sel).click();return performance.now()-start;
                }).sort((a,b)=>a-b);
                const pick=samples('#p-scale-stamp',40); const pickChanges=observer.takeRecords().length;
                const saving=samples('#pattern',12); const saveChanges=observer.takeRecords().length;
                const press=samples('#press',1)[0];const pressChanges=observer.takeRecords().length;
                observer.disconnect();
                return {pick_p50:pick[19],pick_p95:pick[37],save_p50:saving[5],save_p95:saving[11],
                    winning_ms:press,pickChanges,saveChanges,pressChanges,same_node:mark===document.querySelector('#album-IA-0019'),
                    album_nodes:album.querySelectorAll('*').length};
            }""")
            assert result['pickChanges']==result['saveChanges']==0, result
            assert result['pressChanges']<=3 and result['same_node'] and result['album_nodes']<=35, result
            assert page.locator('#album-IA-0019').inner_text().startswith('✓')
            assert page.locator('#album-series-title').inner_text().endswith('20/20')
            # Jump to the tail and browse a full page then a short page, without changing the active game.
            page.locator('#album-series-number').fill('50'); page.locator('#album-series-number').press('Enter')
            assert page.locator('#album-orders button').count()==8 and page.locator('#album-IA-0981').count()==1
            press('#album-next-page');assert page.locator('#album-orders button').count()==8
            press('#album-next-page');assert page.locator('#album-orders button').count()==4
            assert page.locator('#title').inner_text().endswith('19')
            press('#album-IA-1000')
            page.reload();page.wait_for_selector('#album-IA-1000')
            assert page.locator('#title').inner_text().endswith('1000')
            assert page.locator('#album-IA-1000').get_attribute('aria-current')=='page'
            assert page.locator('#album-series-title').inner_text().endswith('20/20')
            assert page.evaluate("Object.keys(JSON.parse(localStorage.getItem('inkfold.v1.primary')).data.album).length")==1000
            assert not errors and not external,(errors,external)
            results.append({'width':width,'height':height,**result})
            page.close()
        browser.close()
    print(json.dumps({'synthetic':True,'records':1000,'results':results},indent=2))
finally:
    if process.poll() is None:
        process.terminate()
        process.wait(timeout=10)
