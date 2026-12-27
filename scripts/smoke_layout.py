"""Read-only 320px narrow-layout proof for fixed orders; not a puzzle replay."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
assert (dist / 'index.html').is_file(), 'Run npm run build first'
manifest = json.loads((root / 'docs' / 'campaign-manifest.json').read_text(encoding='utf-8'))
first = int(os.environ.get('CAMPAIGN_LAYOUT_START', str(max(1, len(manifest) - 23))))
last = int(os.environ.get('CAMPAIGN_LAYOUT_END', str(len(manifest))))
assert 1 <= first <= last <= len(manifest), 'Layout range is outside the manifest'
series_ids = list(dict.fromkeys(row['seriesId'] for row in manifest))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(dist)))
url = f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever, daemon=True).start()
issues = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL', 'msedge'), headless=True)
        page = browser.new_page(viewport={'width':320, 'height':740}, has_touch=True, reduced_motion='reduce')
        external, errors = [], []
        page.on('request', lambda request: external.append(request.url) if not request.url.startswith(url) else None)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        current_series = None
        for row in manifest[first-1:last]:
            if current_series != row['seriesId']:
                page.locator('#album-series-number').fill(str(series_ids.index(row['seriesId'])+1))
                page.locator('form.album-jump button[type="submit"]').click()
                current_series = row['seriesId']
            page.locator('#album-'+row['id']).click()
            assert page.locator('#title').inner_text() == row['name'], row['id']
            assert page.locator('#album-'+row['id']).get_attribute('aria-current') == 'page', row['id']
            result = page.evaluate(r'''() => {
                const problems=[];
                const root=document.documentElement;
                const overflow=(name,node)=>{
                    const box=node.getBoundingClientRect();
                    if(node.scrollWidth>node.clientWidth+1 || box.left < -1 || box.right > innerWidth+1)
                        problems.push({name, width:node.clientWidth, scrollWidth:node.scrollWidth, left:box.left, right:box.right});
                    return box;
                };
                if(innerWidth!==320)problems.push({name:'viewport',width:innerWidth});
                overflow('html',root);
                overflow('body',document.body);
                for(const id of ['title','brief','album-series-title']){
                    const node=document.getElementById(id);
                    const box=overflow(id,node);
                    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
                    for(let text=walker.nextNode();text;text=walker.nextNode()){
                        for(const word of text.textContent.matchAll(/\S+/gu)){
                            const range=document.createRange();
                            range.setStart(text,word.index);range.setEnd(text,word.index+word[0].length);
                            const lines=[...range.getClientRects()];
                            if(lines.some(r=>r.left<box.left-1||r.right>box.right+1) ||
                               (id==='title'&&new Set(lines.map(r=>Math.round(r.y))).size>1))
                                problems.push({name:id, word:word[0], boxWidth:box.width});
                        }
                    }
                }
                return problems;
            }''')
            if result:
                issues.append({'id': row['id'], 'problems': result})
        assert not external and not errors, (external, errors)
        browser.close()
finally:
    server.shutdown()
    server.server_close()
assert not issues, json.dumps(issues, ensure_ascii=False)
print(f'320×740: {last-first+1} direct-render orders without horizontal scroll, clipped words or broken title words; no moves made')
