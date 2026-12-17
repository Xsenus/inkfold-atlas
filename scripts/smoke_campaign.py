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
first=int(os.environ.get('CAMPAIGN_SMOKE_START','1'))
assert 1<=first<=count, 'First order is outside the requested prefix'
sample=manifest[first-1:count]
previous={o['id']:{'revision':o['revision'],'moves':o['verifiedRecipe']} for o in manifest[:first-1]}
series_ids=list(dict.fromkeys(order['seriesId'] for order in manifest))
evidence=root/'docs/evidence'
viewports=((390,844),(1440,900))
requested_width=os.environ.get('CAMPAIGN_SMOKE_WIDTH')
if requested_width:
    viewports=tuple(v for v in viewports if v[0]==int(requested_width))
    assert viewports,'Unknown requested viewport'
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'dist')))
url=f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(channel=os.environ.get('SMOKE_CHANNEL','msedge'),headless=True)
        for width,height in viewports:
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500,reduced_motion='reduce')
            external,errors=[],[]
            page.on('request',lambda req: external.append(req.url) if not req.url.startswith(url) else None)
            page.on('pageerror',lambda err: errors.append(str(err)))
            if previous:
                opening=sample[0]
                seed={'schema':2,'data':{'levelId':opening['id'],'current':{'revision':opening['revision'],'moves':[]},
                    'album':previous,'muted':True,'patterns':True,'held':[]}}
                page.add_init_script("(value=>{const key='inkfold.v1.primary';"
                    "if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(value));})("
                    +json.dumps(seed)+")")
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
                if order['id']=='IA-0105':
                    use('#p-south')
                    assert page.locator('#rotate').is_disabled()
                    assert '», 180°' in page.locator('#inspect').inner_text()
                regression_wrong={
                    'IA-0505':[('b', 0), ('base', 0), ('o', 0)],
                    'IA-0506':[('a', 0), ('b', 0), ('line', 0), ('fix', 0)],
                    'IA-0507':[('staff', 0), ('b', 0), ('a', 0), ('tie', 0), ('fix', 0)],
                    'IA-0508':[('pace', 0), ('bar', 0), ('sign', 0), ('key', 0)],
                    'IA-0509':[('right', 0), ('p', 2), ('left', 0)],
                    'IA-0510':[('b', 0), ('fix', 0), ('a', 0), ('wide', 0), ('c', 0)],
                    'IA-0511':[('v', 0), ('wa', 0), ('u', 0), ('wb', 0), ('mark', 0)],
                    'IA-0512':[('a', 0), ('d', 0), ('b', 0), ('c', 0), ('e', 0)],
                    'IA-0513':[('hub', 0), ('rim', 0), ('spoke', 0)],
                    'IA-0514':[('w', 0), ('beam', 0), ('rim', 0), ('patch', 0)],
                    'IA-0515':[('a', 0), ('c', 0), ('b', 0), ('rep', 0)],
                    'IA-0516':[('a', 0), ('c', 0), ('b', 0), ('d', 0), ('e', 0)],
                    'IA-0517':[('curve', 0), ('bottom', 0), ('cap', 0), ('ribbon', 0)],
                    'IA-0518':[('b', 0), ('k', 0), ('o', 0)],
                    'IA-0519':[('a', 0), ('c', 0), ('b', 0), ('d', 0), ('e', 0)],
                    'IA-0520':[('b', 0), ('c', 0), ('a', 0), ('d', 0), ('e', 0)],
                    'IA-0521':[('c', 0), ('a', 0), ('b', 0)],
                    'IA-0522':[('a', 0), ('c', 0), ('b', 0), ('d', 0)],
                    'IA-0523':[('a', 0), ('b', 0), ('d', 0), ('c', 2)],
                    'IA-0524':[('base', 0), ('cap', 0), ('dot', 0), ('met', 0)],
                    'IA-0525':[('a', 0), ('c', 0), ('b', 0)],
                    'IA-0526':[('c', 0), ('a', 0), ('b', 0), ('d', 0)],
                    'IA-0527':[('base', 0), ('body', 0), ('splice', 0), ('grid', 0), ('fix', 0)],
                    'IA-0528':[('frame', 0), ('tail', 0), ('wall', 0), ('large', 0), ('seal', 0)],
                    'IA-0481':[('crack', 0), ('ring', 0), ('sand', 0), ('reed', 0)],
                    'IA-0482':[('a', 0), ('k', 0), ('o', 0)],
                    'IA-0483':[('water', 0), ('sand', 0), ('stone', 0), ('cap', 0)],
                    'IA-0484':[('a', 0), ('gate', 0), ('patch', 0), ('b', 0), ('stake', 0)],
                    'IA-0485':[('walk', 0), ('float', 0), ('sand', 0), ('wide', 0), ('shim', 0)],
                    'IA-0486':[('b', 0), ('a', 0), ('c', 0)],
                    'IA-0487':[('w', 0), ('bank', 0), ('x', 0), ('k', 0), ('spare', 0)],
                    'IA-0488':[('k', 0), ('b', 0), ('o', 0), ('ch', 0), ('tip', 0)],
                    'IA-0489':[('loom', 0), ('b', 0), ('c', 0), ('sh', 0)],
                    'IA-0490':[('start', 0), ('pin', 0), ('top', 0), ('loop', 0)],
                    'IA-0491':[('base', 0), ('hook', 0), ('broad', 0), ('red', 0), ('spare', 0)],
                    'IA-0492':[('needle', 0), ('weft', 0), ('back', 0), ('bar', 0)],
                    'IA-0493':[('a', 0), ('b', 0), ('lo', 0), ('tip', 0), ('fix', 0)],
                    'IA-0494':[('fin', 0), ('wide', 0), ('mark', 0)],
                    'IA-0495':[('c', 0), ('d', 0), ('a', 0), ('b', 0), ('e', 0)],
                    'IA-0496':[('base', 0), ('mark', 0), ('repair', 0), ('rip', 0), ('tag', 0)],
                    'IA-0497':[('b', 0), ('trim', 1), ('spark', 0), ('plate', 0), ('light', 0), ('side', 0)],
                    'IA-0498':[('o', 0), ('k', 0), ('fix', 2), ('shadow', 0), ('res', 0)],
                    'IA-0499':[('stair', 0), ('a', 0), ('cut', 2), ('end', 0), ('b', 0), ('cap', 0)],
                    'IA-0500':[('strip', 0), ('web', 0), ('pin', 0), ('wash', 0), ('glint', 0)],
                    'IA-0501':[('spot', 0), ('glaze', 2), ('scratch', 0), ('k', 0), ('shadow', 0)],
                    'IA-0502':[('frame', 0), ('shadow', 0), ('glow', 0)],
                    'IA-0503':[('slip', 0), ('thin', 2), ('dark', 0), ('paper', 0), ('res', 0), ('k', 0)],
                    'IA-0504':[('a', 0), ('b', 0), ('bed', 0), ('seal', 0), ('film', 0)],
                    'IA-0457':[('beak', 0), ('bird', 0), ('wing', 0), ('seed', 0), ('shadow', 0)],
                    'IA-0458':[('belly', 0), ('a', 0), ('b', 0), ('eye', 0)],
                    'IA-0459':[('foot', 0), ('an', 0), ('wing', 0), ('dot', 0)],
                    'IA-0460':[('breast', 0), ('sort', 0), ('wing', 0)],
                    'IA-0461':[('bed', 0), ('a', 0), ('b', 0), ('bead', 0), ('bar', 0)],
                    'IA-0462':[('w', 0), ('k', 0), ('ps', 0), ('tail', 0)],
                    'IA-0463':[('dark', 0), ('brace', 0), ('fix', 0), ('wide', 0)],
                    'IA-0464':[('gable', 0), ('join', 0), ('tile', 0), ('chim', 0)],
                    'IA-0465':[('saucer', 0), ('glaze', 0), ('cup', 0), ('steam', 0)],
                    'IA-0466':[('spoon', 0), ('wide', 0), ('cup', 0), ('bow', 0)],
                    'IA-0467':[('bed', 0), ('cup', 0), ('c', 0), ('b', 0)],
                    'IA-0468':[('top', 0), ('mid', 0), ('dish', 0), ('bottom', 0), ('peel', 0)],
                    'IA-0469':[('s', 0), ('b', 0), ('clamp', 0), ('fold', 0)],
                    'IA-0470':[('pot', 0), ('back', 0), ('light', 0), ('fog', 0)],
                    'IA-0471':[('sugar', 0), ('cube', 0), ('pot', 0), ('milk', 0), ('lid', 0)],
                    'IA-0472':[('table', 0), ('shade', 0), ('spoon', 0), ('dish', 0), ('cup', 0)],
                    'IA-0473':[('eye', 0), ('bed', 0), ('nose', 0), ('end', 0)],
                    'IA-0474':[('r', 0), ('b', 0), ('guard', 0), ('v', 0)],
                    'IA-0475':[('left', 0), ('right', 0), ('t', 0), ('spot', 0)],
                    'IA-0476':[('clasp', 0), ('ear', 0), ('belt', 0), ('an', 0), ('b', 0)],
                    'IA-0477':[('a', 0), ('b', 0), ('k', 0), ('c', 0), ('v', 0)],
                    'IA-0478':[('trace', 0), ('eye', 0), ('old', 0)],
                    'IA-0479':[('ink', 0), ('full', 0), ('t', 0), ('seal', 0)],
                    'IA-0480':[('dark', 0), ('eye', 0), ('big', 0), ('strap', 0), ('tag', 0)],
                    'IA-0433':[('tray', 0), ('b', 0), ('a', 0), ('c', 0)],
                    'IA-0434':[('bread', 0), ('shadow', 0), ('cut', 0), ('spot', 0)],
                    'IA-0435':[('seal', 0), ('long', 0), ('c', 0)],
                    'IA-0436':[('table', 0), ('dough', 0), ('scrape', 1), ('sieve', 0), ('end', 0), ('r', 0)],
                    'IA-0437':[('shadow', 0), ('bag', 0), ('stamp', 0), ('lip', 0)],
                    'IA-0438':[('wood', 0), ('knife', 0), ('bread', 0), ('heal', 0), ('seal', 0)],
                    'IA-0439':[('flour', 0), ('rack', 0), ('handle', 0), ('clasp', 0), ('pin', 0)],
                    'IA-0440':[('case', 0), ('shelf', 2), ('a', 0), ('b', 0), ('shade', 0), ('glow', 0)],
                    'IA-0441':[('ridge', 0), ('a', 0), ('b', 0), ('trail', 0), ('blue', 0)],
                    'IA-0442':[('flag', 0), ('a', 0), ('rock', 0), ('b', 0), ('pin', 0)],
                    'IA-0443':[('flag', 0), ('pillar', 0), ('down', 0)],
                    'IA-0444':[('dark', 0), ('orange', 0), ('tip', 0), ('a', 0), ('cloud', 0), ('mark', 0)],
                    'IA-0445':[('tag', 0), ('c', 0), ('a', 0), ('b', 0), ('base', 0), ('d', 0)],
                    'IA-0446':[('window', 2), ('rock', 0), ('flag', 0), ('l', 0), ('pin', 0)],
                    'IA-0447':[('b', 0), ('a', 0), ('c', 0), ('e', 0), ('f', 0)],
                    'IA-0448':[('ridge', 0), ('left', 1), ('right', 0), ('line', 0), ('pole', 0), ('tip', 0)],
                    'IA-0449':[('edge', 0), ('name', 0), ('glaze', 0)],
                    'IA-0450':[('b', 0), ('v', 0), ('h', 0), ('a', 0), ('r', 0), ('t', 0)],
                    'IA-0451':[('back', 0), ('s', 0), ('broad', 0)],
                    'IA-0452':[('b', 0), ('c', 0), ('a', 0), ('tag', 0)],
                    'IA-0453':[('r', 0), ('l', 0), ('c', 0), ('front', 0)],
                    'IA-0454':[('c', 0), ('a', 0), ('mark', 0), ('tag', 0), ('b', 0), ('seal', 0)],
                    'IA-0455':[('dark', 0), ('orange', 0), ('end', 0), ('k', 0), ('blue', 0)],
                    'IA-0456':[('patch', 0), ('body', 0), ('b', 0), ('a', 0), ('hook', 0), ('tail', 0)],
                    'IA-0409':[('bank', 0), ('water', 1), ('mark', 0), ('loop', 0), ('side', 0)],
                    'IA-0410':[('body', 0), ('keel', 0), ('one', 0), ('tail', 0)],
                    'IA-0411':[('tall', 2), ('anchor', 0), ('blue', 0)],
                    'IA-0412':[('foot', 0), ('end', 1), ('glass', 0), ('base', 0), ('shine', 0), ('rim', 0)],
                    'IA-0413':[('route', 0), ('a', 0), ('b', 0), ('pont', 0)],
                    'IA-0414':[('a', 0), ('pole', 0), ('shadow', 0), ('deck', 0)],
                    'IA-0415':[('left', 0), ('right', 0), ('line', 0), ('stop', 0), ('bank', 0), ('lock', 0)],
                    'IA-0416':[('span', 0), ('foot', 0), ('beam', 0), ('rail', 0), ('joint', 0), ('post', 0)],
                    'IA-0417':[('lane', 0), ('cap', 0), ('s', 0), ('bed', 0)],
                    'IA-0418':[('frame', 0), ('glass', 0), ('corner', 0), ('shade', 0)],
                    'IA-0419':[('wire', 0), ('rail', 0), ('sign', 0), ('switch', 0), ('dot', 0)],
                    'IA-0420':[('reading', 0), ('ticket', 0), ('stamp', 0), ('r', 0)],
                    'IA-0421':[('rack', 0), ('box', 2), ('under', 0), ('reserve', 0), ('clip', 0), ('beam', 0)],
                    'IA-0422':[('b', 0), ('ink', 0), ('a', 0), ('turn', 0), ('rest', 0), ('t', 0)],
                    'IA-0423':[('glass', 0), ('red', 0), ('brush', 2), ('stop', 0), ('patch', 0)],
                    'IA-0424':[('spar', 0), ('engine', 0), ('wing', 0), ('clip', 0), ('trim', 0), ('a', 0)],
                    'IA-0425':[('frame', 0), ('st', 0), ('r', 0), ('cond', 0), ('cloud', 0), ('hook', 0)],
                    'IA-0426':[('seed', 0), ('slit', 0), ('mold', 0), ('root', 0)],
                    'IA-0427':[('bed', 0), ('trace', 0), ('tag', 0)],
                    'IA-0428':[('plate', 0), ('a', 0), ('bed', 0), ('foot', 0)],
                    'IA-0429':[('st', 0), ('edge', 0), ('b', 0), ('a', 0), ('hook', 0), ('fix', 0)],
                    'IA-0430':[('second', 0), ('d', 0), ('s', 0), ('rim', 0), ('lower', 0), ('spot', 0)],
                    'IA-0431':[('strip', 0), ('right', 0), ('a', 0), ('left', 0), ('b', 0)],
                    'IA-0432':[('tip', 0), ('light', 0), ('right', 0), ('base', 0), ('arch', 1), ('left', 0)],
                    'IA-0385':[('bed', 0), ('line', 0), ('dial', 0), ('cap', 0), ('mark', 0)],
                    'IA-0386':[('axle', 0), ('spring', 2), ('rod', 0), ('foot', 0), ('side', 0)],
                    'IA-0387':[('blue', 0), ('line', 0)],
                    'IA-0388':[('head', 2), ('body', 0), ('bar', 0), ('spot', 0), ('seal', 0)],
                    'IA-0389':[('stripe', 0), ('pin', 0), ('wheel', 0), ('sign', 0)],
                    'IA-0390':[('ring', 0), ('blue', 2), ('o', 0), ('left', 0), ('tip', 0)],
                    'IA-0391':[('hook', 0), ('shell', 0), ('wire', 2), ('case', 0), ('cap', 0), ('patch', 0)],
                    'IA-0392':[('right', 0), ('body', 0), ('face', 0), ('label', 0), ('left', 0), ('wire', 0)],
                    'IA-0393':[('board', 0), ('num', 0), ('rim', 0), ('kind', 1), ('lock', 0)],
                    'IA-0394':[('back', 0), ('patch', 2), ('label', 0), ('cord', 0), ('mark', 0), ('slot', 0)],
                    'IA-0395':[('h', 0), ('a', 0)],
                    'IA-0396':[('wood', 0), ('lead', 2), ('blue', 0), ('black', 0), ('print', 0)],
                    'IA-0397':[('ground', 0), ('cloth', 2), ('side', 0), ('point', 0), ('small', 0), ('blue', 0)],
                    'IA-0398':[('right', 0), ('left', 0), ('dot', 2), ('pin', 0)],
                    'IA-0399':[('base', 0), ('row', 2), ('red', 0), ('shade', 0), ('blue', 0)],
                    'IA-0400':[('lid', 0), ('rope', 2), ('label', 0), ('stamp', 0), ('edge', 0), ('pin', 0)],
                    'IA-0401':[('frame', 0), ('left', 0), ('bridge', 0), ('right', 0), ('glow', 0)],
                    'IA-0402':[('outer', 0), ('o', 0), ('thin', 0), ('center', 0), ('top', 1)],
                    'IA-0403':[('b', 0), ('a', 0), ('c', 0)],
                    'IA-0404':[('blue', 2), ('edge', 0), ('base', 0), ('red', 0), ('white', 0)],
                    'IA-0405':[('left', 0), ('right', 0), ('wing', 1), ('point', 0), ('close', 0), ('spare', 0)],
                    'IA-0406':[('base', 0), ('ring', 2), ('a', 0), ('b', 0), ('c', 0)],
                    'IA-0407':[('slot', 0), ('lever', 1), ('hook', 0), ('pin', 0), ('dark', 0)],
                    'IA-0408':[('tail', 0), ('frame', 0), ('top', 0), ('red', 0), ('spot', 0), ('blade', 0)],
                    'IA-0361':[('base', 0), ('blue', 0), ('orange', 0), ('knife', 0), ('trim', 0)],
                    'IA-0362':[('label', 0), ('clay', 2), ('blue', 0), ('join', 0), ('left', 0)],
                    'IA-0363':[('glaze', 0), ('basin', 0)],
                    'IA-0364':[('b', 0), ('blur', 0), ('o', 0), ('op', 0), ('bp', 0), ('k', 0)],
                    'IA-0365':[('o', 2), ('base', 0), ('b', 0), ('s', 0), ('f', 0)],
                    'IA-0366':[('centre', 0), ('edge', 0), ('spot', 2), ('rest', 0), ('back', 0)],
                    'IA-0367':[('a', 0), ('c', 0), ('b', 0), ('d', 0), ('f', 0)],
                    'IA-0368':[('tag', 0), ('rack', 0), ('sample', 0), ('edge', 0), ('scratch', 0), ('seal', 0)],
                    'IA-0369':[('w', 0), ('slip', 2), ('mark', 0), ('top', 0), ('pin', 0)],
                    'IA-0370':[('grain', 0), ('wheel', 0)],
                    'IA-0371':[('screen', 2), ('grain', 0), ('drift', 0), ('patch', 0), ('rim', 0)],
                    'IA-0372':[('base', 0), ('head', 0), ('body', 0), ('fill', 0), ('repair', 0)],
                    'IA-0373':[('bend', 0), ('fill', 0), ('top', 0), ('paper', 0), ('ink', 0)],
                    'IA-0374':[('shade', 0), ('wave', 1), ('gauge', 0), ('wing', 0), ('spot', 0), ('fix', 0)],
                    'IA-0375':[('base', 0), ('valve', 1), ('upper', 0), ('lower', 0), ('dark', 0)],
                    'IA-0376':[('w1', 0), ('fluid', 0), ('w2', 0), ('cover', 0), ('p', 0), ('q', 0)],
                    'IA-0377':[('blue', 0), ('o', 0), ('side', 0), ('restore', 1), ('end', 0)],
                    'IA-0378':[('left', 0), ('mask', 1), ('right', 0), ('hook', 0), ('clip', 0)],
                    'IA-0379':[('stamp', 0), ('paper', 0)],
                    'IA-0380':[('k', 0), ('b', 0), ('bfix', 0), ('o', 0), ('last', 0), ('ofix', 0)],
                    'IA-0381':[('down', 0), ('fill', 0), ('lamp', 1), ('light', 0), ('tip', 0)],
                    'IA-0382':[('rope', 0), ('side', 0), ('hinge', 1), ('lower', 0), ('catch', 0), ('label', 0)],
                    'IA-0383':[('arch', 0), ('other', 2), ('pin', 0), ('kick', 0), ('point', 0)],
                    'IA-0384':[('arch', 0), ('red', 0), ('blue', 0), ('mark', 0), ('door', 0), ('lock', 0)],
                    'IA-0337':[('bank', 0), ('rim', 0), ('water', 0), ('toe', 0), ('name', 0), ('repair', 2)],
                    'IA-0338':[('shadow', 0), ('arrow', 0), ('lowtip', 0), ('label', 0)],
                    'IA-0339':[('tip', 0), ('tail', 2), ('edge', 0)],
                    'IA-0340':[('pad', 0), ('wash', 0), ('pool', 0), ('heel', 0), ('restore', 2), ('paperclip', 0)],
                    'IA-0341':[('wide', 0), ('ochre', 0), ('blue', 0), ('nick', 2), ('end', 0)],
                    'IA-0342':[('roof', 0), ('base', 0), ('beam', 2), ('plug', 0), ('pin', 0)],
                    'IA-0343':[('left', 0), ('trace', 0), ('right', 0), ('fleck', 0), ('hook', 0)],
                    'IA-0344':[('red', 0), ('blue', 0), ('seam', 0), ('tip', 0), ('base', 0), ('close', 0)],
                    'IA-0345':[('rule', 2), ('red', 0), ('blue', 0), ('seal', 0)],
                    'IA-0346':[('ray', 0), ('star', 0)],
                    'IA-0347':[('sky', 0), ('blue', 0), ('line', 0), ('red', 0), ('last', 0), ('lift', 0)],
                    'IA-0348':[('plate', 0), ('lens', 2), ('top', 0), ('red', 0), ('tail', 0)],
                    'IA-0349':[('base', 0), ('reserve', 0), ('join', 0), ('centre', 0), ('spot', 0)],
                    'IA-0350':[('back', 0), ('mist', 2), ('border', 0), ('fix', 2), ('guide', 0)],
                    'IA-0351':[('k', 0), ('b', 0), ('plate', 0), ('o', 0), ('tip', 0)],
                    'IA-0352':[('ground', 0), ('b', 0), ('o', 0), ('k', 0), ('r', 0), ('p', 0)],
                    'IA-0353':[('k', 0), ('a', 0), ('b', 0), ('d', 0)],
                    'IA-0354':[('line', 0), ('mark', 0), ('point', 3)],
                    'IA-0355':[('clamp', 0), ('long', 0), ('red', 0), ('restore', 0), ('keep', 0)],
                    'IA-0356':[('b', 0), ('o', 0), ('k', 0), ('x', 0), ('ot', 0)],
                    'IA-0357':[('base', 0), ('o', 0), ('blue', 0), ('black', 0), ('heel', 0), ('tab', 0)],
                    'IA-0358':[('e', 0), ('d', 0), ('a', 0), ('b', 2), ('c', 0)],
                    'IA-0359':[('red', 0), ('end', 0), ('blue', 2), ('band', 0), ('dark', 0)],
                    'IA-0360':[('start', 0), ('hinge', 2), ('cloud', 0), ('code', 0), ('edge', 0), ('last', 0)],
                    'IA-0169':[('pivot',0),('plain',0),('stop',0)],
                    'IA-0171':[('a',0),('prep',0),('o',0),('spare',0),('end',0)],
                    'IA-0173':[('a',3),('b',2),('repair',2)],
                    'IA-0174':[('base',0),('probe-a',0),('probe-b',0),('patch',0)],
                    'IA-0177':[('base',0),('trial',2),('cap',0)],
                    'IA-0178':[('first',0),('underline',0),('blue',0),('dark',0),('correct',2)],
                    'IA-0182':[('regulator',0),('body',0),('refine',0)],
                    'IA-0188':[('l',0),('r',0),('trial',0),('edge',0)],
                    'IA-0192':[('sheet',0),('o',0),('small-a',0),('small-b',0),('end',0)],
                    'IA-0145':[('blue',0),('restore',0),('orange',0)],
                    'IA-0147':[('blue',0),('base',0),('orange',3),('shade',0)],
                    'IA-0151':[('dot',0),('track',0),('pivot',2),('burn',0)],
                    'IA-0153':[('dark',0),('whole',0),('blue',0)],
                    'IA-0157':[('dark',0),('blue',0),('wrong',0)],
                    'IA-0161':[('form',0),('wide',0),('top',0),('low',0)],
                    'IA-0162':[('bar',0),('base',0),('shade',0),('extra-k',0)],
                    'IA-0168':[('piece-a',0),('spine',0),('cap',0),('piece-b',0),('tag',0)],
                    'IA-0124':[('leaf',0),('patch',0),('hinge-l',0),('zip',0),('hinge-r',0)],
                    'IA-0143':[('a',2),('z',0),('cap',0),('extra',1)],
                    'IA-0125':[('wedge',3),('dark',0)],
                    'IA-0129':[('right',0),('tag',1),('left',0),('north',0)],
                    'IA-0132':[('type',0),('test-bad',0),('shield',0)],
                    'IA-0137':[('upper',0),('trial',0),('lower',0),('connect',0)],
                    'IA-0141':[('b-a',0),('b-b',0),('floor',0),('gate',0)],
                    'IA-0144':[('edge',0),('back',0),('joined',0),('tag',0)],
                    'IA-0193':[('dark', 0), ('bar', 0), ('wide', 0), ('orange', 0)],
                    'IA-0194':[('line', 0), ('paper', 0), ('lock', 0), ('edge', 0), ('upper', 0)],
                    'IA-0195':[('a', 0), ('c', 0), ('b', 0), ('d', 0), ('e', 0)],
                    'IA-0200':[('dark', 0), ('fold', 0), ('tile', 0), ('end', 0)],
                    'IA-0202':[('blue',0),('dark',0),('red',0)],
                    'IA-0203':[('o-a', 0), ('blue', 0), ('o-b', 2)],
                    'IA-0205':[('a', 0), ('b', 2), ('redo', 0), ('patch', 0)],
                    'IA-0207':[('a', 0), ('trial', 0), ('b', 0)],
                    'IA-0209':[('blue', 0), ('red', 0), ('red-fix', 0), ('edge', 0)],
                    'IA-0212':[('z', 0), ('pair', 0), ('reserve', 0), ('finish', 0), ('edge', 0)],
                    'IA-0214':[('left', 0), ('dark', 0), ('mark', 0), ('backfill', 0), ('end', 0)],
                    'IA-0216':[('base', 0), ('mask', 0), ('whole', 0), ('cap', 0)],
                    'IA-0217':[('base', 0), ('a', 0), ('d', 0), ('patch', 0)],
                    'IA-0218':[('base', 0), ('edge', 0), ('dark', 0), ('trial', 2), ('pin', 0), ('cover', 0)],
                    'IA-0219':[('frame', 0), ('proof', 3), ('orange', 0), ('late', 0)],
                    'IA-0220':[('tile', 0), ('large', 0), ('dark', 0)],
                    'IA-0221':[('blue', 0), ('under', 0), ('k', 0), ('fix', 2), ('low', 0)],
                    'IA-0222':[('red', 0), ('dark', 0), ('blue', 0), ('edge', 0), ('repair', 0)],
                    'IA-0225':[('red', 0), ('upper', 0), ('dark', 0)],
                    'IA-0226':[('pole', 0), ('lamp', 2), ('trial', 0), ('shade', 0)],
                    'IA-0227':[('base', 0), ('blue', 0), ('dark', 0), ('tag', 0)],
                    'IA-0228':[('line', 0), ('wide', 0), ('dot', 0), ('spare', 0)],
                    'IA-0232':[('k', 0), ('wide', 0), ('b', 0)],
                    'IA-0237':[('body', 0), ('b', 0), ('a', 0), ('end', 0), ('fix', 2)],
                    'IA-0240':[('dark', 0), ('blue', 0), ('wide', 0), ('cap', 0)],
                    'IA-0241':[('rim', 0), ('north', 0), ('foot', 0), ('seal', 0)],
                    'IA-0242':[('plane', 0), ('turn', 0), ('bridge', 0), ('cut', 0), ('wide', 0)],
                    'IA-0243':[('notch', 2), ('line', 0)],
                    'IA-0246':[('left', 0), ('body', 0), ('gap', 0), ('right', 0), ('thorn', 0)],
                    'IA-0247':[('field', 0), ('bar', 0), ('trace', 1), ('orange', 0), ('blue', 0), ('name', 0)],
                    'IA-0248':[('whole', 0)],
                    'IA-0251':[('a', 0), ('mark', 0), ('b', 0)],
                    'IA-0253':[('rim', 0), ('cross', 1), ('rod', 0), ('pin', 2)],
                    'IA-0259':[('bank', 0), ('dock', 0), ('long', 0), ('tile', 0), ('early', 0)],
                    'IA-0260':[('b-wide', 0), ('k-wide', 0), ('k-thin', 0)],
                    'IA-0261':[('right', 0), ('roof', 0), ('left', 0), ('cap', 2), ('end', 0)],
                    'IA-0263':[('blue', 0), ('dark', 0), ('p', 2), ('r2', 0), ('check', 0)],
                    'IA-0264':[('dark', 0), ('first', 0), ('red', 0), ('second', 0), ('edge', 0)],
                    'IA-0265':[('body', 0), ('marks', 0), ('water', 0), ('bridge', 0), ('repair', 0)],
                    'IA-0266':[('pilings', 0), ('deck', 0), ('beam', 0), ('stop', 0), ('marker', 2)],
                    'IA-0267':[('lamp-a', 0), ('lamp-b', 0)],
                    'IA-0270':[('b', 0), ('o', 0), ('k', 0), ('r', 0)],
                    'IA-0271':[('a', 0), ('k', 0), ('b', 0)],
                    'IA-0274':[('case', 0), ('hand', 1), ('tick', 0), ('base', 0)],
                    'IA-0275':[('o', 0), ('dark', 0), ('b', 0), ('patch', 0), ('edge', 0)],
                    'IA-0276':[('blue', 0), ('red', 1)],
                    'IA-0277':[('dark', 0), ('arc', 0), ('red', 0), ('fix', 0), ('num', 0), ('reserve', 2)],
                    'IA-0278':[('o', 0), ('needle', 0), ('k', 0), ('stem', 0), ('tail', 0)],
                    'IA-0281':[('rail', 0), ('track', 0), ('end', 0), ('fat', 0)],
                    'IA-0283':[('window', 0), ('warm', 2), ('spare', 0), ('k', 0)],
                    'IA-0285':[('start', 0), ('path', 0), ('finish', 0), ('dark', 0), ('seal', 0)],
                    'IA-0286':[('blue',0),('a',0),('b',2)],
                    'IA-0288':[('base', 0), ('blue', 0), ('lower', 0), ('bracket', 0), ('end', 0), ('tag', 0)],
                    'IA-0289':[('seal', 0), ('flap', 0), ('mark', 0), ('pin', 0), ('edge', 0)],
                    'IA-0290':[('top', 0), ('low', 0), ('post', 2), ('footer', 0)],
                    'IA-0291':[('line', 0), ('wrong', 0), ('cover', 0)],
                    'IA-0292':[('track', 1), ('line', 0), ('dot', 0), ('corner', 0), ('earth', 0)],
                    'IA-0293':[('cap', 0), ('b', 0), ('o', 0), ('restore', 2), ('side', 0)],
                    'IA-0294':[('b-wide', 0), ('o-wide', 0), ('k-wide', 0), ('k-thin', 0)],
                    'IA-0295':[('bottom', 0), ('handle', 2), ('rim', 0), ('tag', 0), ('foot', 0)],
                    'IA-0296':[('k', 0), ('b', 0), ('end', 0), ('row', 0), ('stamp', 0), ('code', 2)],
                    'IA-0297':[('k', 0), ('o', 0), ('b', 0), ('end', 0)],
                    'IA-0298':[('seal', 0), ('flap', 0), ('dark', 0), ('patch', 0)],
                    'IA-0300':[('under', 0), ('blue', 0), ('dot', 0), ('o', 0)],
                    'IA-0301':[('o', 0), ('turn', 2), ('fix', 0), ('b', 0)],
                    'IA-0302':[('base', 0), ('flag', 0), ('o', 0), ('line', 2)],
                    'IA-0303':[('k', 0), ('trial', 0), ('spot', 0)],
                    'IA-0305':[('b', 0), ('stand', 0), ('fix', 0), ('o', 0)],
                    'IA-0304':[('base', 0), ('red', 2), ('blue', 0), ('end', 0)],
                    'IA-0307':[('leg', 0), ('row', 0), ('key', 0)],
                    'IA-0309':[('o', 0), ('end', 0), ('b', 0), ('k', 2)],
                    'IA-0310':[('b', 0), ('o', 0), ('k', 0), ('dot', 0)],
                    'IA-0312':[('a', 0), ('b', 0), ('k', 0), ('o', 0), ('mark', 0), ('end', 0)],
                    'IA-0313':[('wax', 0), ('draft', 0), ('edge', 0), ('arrow', 0), ('shine', 0)],
                    'IA-0314':[('scale', 0), ('depth', 0), ('bend', 0), ('coast', 0), ('check', 2)],
                    'IA-0315':[('a', 0), ('b', 0)],
                    'IA-0316':[('blue', 0), ('arrow', 0), ('spot', 0), ('dark', 0), ('seal', 0)],
                    'IA-0317':[('name', 2), ('body', 0), ('flash', 0), ('cap', 0), ('pin', 0)],
                    'IA-0318':[('k', 0), ('b', 0), ('thin', 0), ('o', 0), ('end', 2)],
                    'IA-0319':[('needle', 1), ('pin', 0)],
                    'IA-0320':[('route', 0), ('base', 0), ('k', 0), ('left', 0), ('right', 0), ('cap', 0)],
                    'IA-0321':[('num', 0), ('hold', 2), ('tag', 0), ('join', 0)],
                    'IA-0322':[('blue', 0), ('black', 2), ('orange', 0), ('tip', 0)],
                    'IA-0323':[('k', 0), ('b', 2), ('other', 0)],
                    'IA-0324':[('orange', 0), ('wide', 0), ('blue', 0)],
                    'IA-0325':[('b', 0), ('o', 0), ('fix', 2), ('dark', 0), ('end', 0)],
                    'IA-0326':[('round', 0), ('red', 0), ('blue', 0), ('fix', 0)],
                    'IA-0327':[('b', 0), ('o', 0), ('k', 0)],
                    'IA-0328':[('b', 0), ('c', 0), ('marker', 0), ('seal', 0), ('a', 0)],
                    'IA-0329':[('base', 0), ('o', 0), ('k', 0), ('fix', 2), ('blue', 0)],
                    'IA-0330':[('btrim', 0), ('otrim', 0), ('o', 0), ('b', 0), ('cap', 0)],
                    'IA-0331':[('a', 0), ('wide', 0), ('rail', 0), ('lit', 0)],
                    'IA-0332':[('k', 0), ('o', 0), ('end', 0), ('b', 2), ('tip', 0)],
                    'IA-0333':[('base', 0), ('rail', 0), ('letter', 0), ('rim', 2)],
                    'IA-0334':[('left', 0), ('right', 2), ('blue', 0), ('orange', 0)],
                    'IA-0335':[('o', 0), ('k', 0), ('b', 1), ('spare', 0)],
                    'IA-0336':[('k', 0), ('b', 0), ('o', 0), ('edge', 0), ('shine', 0), ('last', 2)],
                }
                wrong=regression_wrong.get(order['id'])
                if wrong:
                    for part,turn in wrong:
                        lay({'id':part,'turn':turn},order['id'])
                    assert not page.locator('#next').is_visible(), ('decoy accepted',order['id'])
                    assert not page.locator('#album-'+order['id']).inner_text().startswith('✓'), order['id']
                    for _ in wrong:
                        use('#undo')
                solution=order['verifiedRecipe']
                if width>=500 and order['id']=='IA-0101':
                    original=next(m['turn'] for m in solution if m['id']=='end-ink')
                    solution=[{'id':part,'turn':turn} for part,turn in
                        [('bridge',0),('end-ink',2-original),('binder',0),('stripe',0),('note',0)]]
                if width>=500:
                    alternatives={
                        'IA-0505':[('b', 0), ('base', 0), ('o', 0), ('short', 0)],
                        'IA-0506':[('up', 0), ('b', 0), ('fix', 0), ('a', 0), ('low', 0)],
                        'IA-0507':[('staff', 0), ('b', 0), ('a', 0), ('tie', 0), ('alt', 0), ('fix', 0)],
                        'IA-0508':[('pace', 0), ('sign', 0), ('pin', 0), ('key', 0)],
                        'IA-0509':[('p', 2), ('left', 0), ('right', 0)],
                        'IA-0510':[('b', 0), ('fix', 0), ('wide', 0), ('a', 0), ('c', 0)],
                        'IA-0511':[('v', 0), ('wa', 0), ('u', 0), ('wb', 0), ('pin', 0), ('mark', 0)],
                        'IA-0512':[('a', 0), ('d', 0), ('alt', 0), ('c', 0), ('e', 0)],
                        'IA-0513':[('hub', 0), ('spoke', 0), ('narrow', 0)],
                        'IA-0514':[('w', 0), ('beam', 0), ('short', 0), ('patch', 0)],
                        'IA-0515':[('a', 0), ('c', 0), ('b', 0), ('loin', 0), ('rep', 0)],
                        'IA-0516':[('a', 0), ('c', 0), ('b', 0), ('reserve', 0), ('d', 0), ('e', 0)],
                        'IA-0517':[('bottom', 0), ('curve', 0), ('ribbon', 0), ('top', 0)],
                        'IA-0518':[('b', 0), ('k', 0), ('alt', 0)],
                        'IA-0519':[('a', 0), ('c', 0), ('b', 0), ('d', 0), ('tip', 0), ('e', 0)],
                        'IA-0520':[('b', 0), ('c', 0), ('r', 0), ('d', 0), ('e', 0)],
                        'IA-0521':[('c', 0), ('r', 0), ('b', 0)],
                        'IA-0522':[('a', 0), ('c', 0), ('e', 0), ('d', 0)],
                        'IA-0523':[('a', 0), ('c', 0), ('b', 0), ('d', 0)],
                        'IA-0524':[('base', 0), ('cap', 0), ('dot', 0), ('less', 0)],
                        'IA-0525':[('a', 0), ('c', 0), ('d', 0)],
                        'IA-0526':[('a', 0), ('c', 0), ('b', 0), ('f', 0), ('e', 0), ('d', 0)],
                        'IA-0527':[('base', 0), ('grid', 0), ('body', 0), ('splice', 0), ('fix', 0)],
                        'IA-0528':[('tail', 0), ('frame', 0), ('wall', 0), ('seal', 0), ('small', 0)],
                        'IA-0481':[('crack', 0), ('ring', 0), ('plug', 0), ('sand', 0), ('reed', 0)],
                        'IA-0482':[('a', 0), ('k', 0), ('b', 0), ('o', 0)],
                        'IA-0483':[('sand', 0), ('step', 0), ('water', 0), ('pool', 0), ('stone', 0), ('cap', 0)],
                        'IA-0484':[('a', 0), ('gate', 0), ('patch', 0), ('lake', 0), ('stake', 0)],
                        'IA-0485':[('walk', 0), ('float', 0), ('sand', 0), ('thin', 0), ('shim', 0)],
                        'IA-0486':[('b', 0), ('flat', 0), ('c', 0)],
                        'IA-0487':[('w', 0), ('k', 0), ('bank', 0), ('spare', 0), ('t', 0)],
                        'IA-0488':[('k', 0), ('thin', 0), ('o', 0), ('ch', 0), ('tip', 0)],
                        'IA-0489':[('loom', 0), ('a', 0), ('b', 0), ('sh', 0), ('tap', 0)],
                        'IA-0490':[('pin', 0), ('loop', 0), ('top', 0), ('start', 0)],
                        'IA-0491':[('base', 0), ('hook', 0), ('small', 0), ('red', 0), ('spare', 0)],
                        'IA-0492':[('needle', 0), ('weft', 0), ('res', 0), ('back', 0), ('bar', 0)],
                        'IA-0493':[('a', 0), ('b', 0), ('tip', 0), ('lo', 0), ('c', 0), ('fix', 0)],
                        'IA-0494':[('fin', 0), ('mark', 0), ('narrow', 0)],
                        'IA-0495':[('c', 0), ('d', 0), ('t', 0), ('b', 0), ('e', 0)],
                        'IA-0496':[('repair', 0), ('tag', 0), ('a', 0), ('base', 0), ('mark', 0)],
                        'IA-0497':[('trim', 0), ('b', 0), ('light', 0), ('side', 0), ('spark', 0)],
                        'IA-0498':[('o', 0), ('fix', 2), ('k', 0), ('shadow', 0), ('res', 0)],
                        'IA-0499':[('cut', 2), ('stair', 0), ('a', 0), ('end', 0), ('b', 0), ('cap', 0)],
                        'IA-0500':[('strip', 0), ('web', 0), ('pin', 0), ('wet', 0), ('glint', 0)],
                        'IA-0501':[('glaze', 2), ('spot', 0), ('scratch', 0), ('k', 0), ('shadow', 0)],
                        'IA-0502':[('shadow', 0), ('frame', 0), ('n', 0)],
                        'IA-0503':[('slip', 0), ('thin', 0), ('paper', 0), ('res', 0), ('k', 0)],
                        'IA-0504':[('patch', 0), ('a', 0), ('bed', 0), ('b', 0), ('seal', 0), ('film', 0)],
                        'IA-0457':[('beak', 0), ('feather', 0), ('wing', 0), ('seed', 0), ('shadow', 0)],
                        'IA-0458':[('belly', 0), ('c', 0), ('a', 0), ('eye', 0)],
                        'IA-0459':[('foot', 0), ('dot', 0), ('bn', 0), ('wing', 0)],
                        'IA-0460':[('breast', 0), ('split', 0), ('wing', 0)],
                        'IA-0461':[('bed', 0), ('bead', 0), ('c', 0), ('bar', 0), ('b', 0)],
                        'IA-0462':[('w', 0), ('tail', 0), ('ks', 0), ('ps', 0)],
                        'IA-0463':[('dark', 0), ('brace', 0), ('fix', 0), ('thin', 0)],
                        'IA-0464':[('b', 0), ('gable', 0), ('a', 0), ('tile', 0), ('chim', 0)],
                        'IA-0465':[('saucer', 0), ('right', 0), ('glaze', 0), ('left', 0), ('steam', 0)],
                        'IA-0466':[('spoon', 0), ('bow', 0), ('cup', 0), ('narrow', 0)],
                        'IA-0467':[('bed', 0), ('c', 0), ('cup', 0), ('b', 0)],
                        'IA-0468':[('mid', 0), ('dish', 0), ('top', 0), ('alt', 0), ('peel', 0)],
                        'IA-0469':[('fold', 0), ('clamp', 0), ('s', 0), ('b', 0)],
                        'IA-0470':[('pot', 0), ('light', 0), ('top', 0), ('fog', 0)],
                        'IA-0471':[('sugar', 0), ('cube', 0), ('pot', 0), ('short', 0), ('lid', 0)],
                        'IA-0472':[('table', 0), ('shade', 0), ('spoon', 0), ('dish', 0), ('small', 0)],
                        'IA-0473':[('one', 0), ('bed', 0), ('nose', 0), ('two', 0), ('end', 0)],
                        'IA-0474':[('r', 0), ('c', 0), ('guard', 0), ('v', 0)],
                        'IA-0475':[('spot', 0), ('right', 0), ('left', 0), ('short', 0)],
                        'IA-0476':[('clasp', 0), ('ear', 0), ('tail', 0), ('an', 0), ('b', 0)],
                        'IA-0477':[('a', 0), ('b', 0), ('k', 0), ('p', 0), ('v', 0)],
                        'IA-0478':[('eye', 0), ('glaze', 0), ('new', 0)],
                        'IA-0479':[('left', 0), ('ink', 0), ('right', 0), ('seal', 0), ('t', 0)],
                        'IA-0480':[('dark', 0), ('eye', 0), ('narrow', 0), ('strap', 0), ('tag', 0)],
                        'IA-0433':[('tray', 0), ('c', 0), ('tip', 0), ('b', 0)],
                        'IA-0434':[('bread', 0), ('shadow', 0), ('scar', 0), ('spot', 0)],
                        'IA-0435':[('seal', 0), ('b', 0), ('a', 0)],
                        'IA-0436':[('dough', 0), ('scrape', 0), ('sieve', 0), ('table', 0), ('end', 0), ('r', 0)],
                        'IA-0437':[('shadow', 0), ('lab', 0), ('stamp', 0), ('lip', 0)],
                        'IA-0438':[('wood', 0), ('knife', 0), ('bread', 0), ('short', 0), ('heal', 0), ('seal', 0)],
                        'IA-0439':[('flour', 0), ('rack', 0), ('handle', 0), ('clasp', 0), ('rise', 0), ('pin', 0)],
                        'IA-0440':[('shelf', 0), ('case', 0), ('b', 0), ('a', 0), ('shade', 0), ('glow', 0)],
                        'IA-0441':[('ridge', 0), ('a', 0), ('b', 0), ('spare', 0), ('blue', 0)],
                        'IA-0442':[('flag', 0), ('c', 0), ('rock', 0), ('b', 0), ('pin', 0)],
                        'IA-0443':[('flag', 0), ('up', 0), ('pillar', 0)],
                        'IA-0444':[('dark', 0), ('orange', 0), ('tip', 0), ('a', 0), ('cloud', 3), ('mark', 0)],
                        'IA-0445':[('c', 0), ('b', 0), ('a', 0), ('tag', 0), ('base', 0), ('d', 0)],
                        'IA-0446':[('small', 0), ('rock', 0), ('flag', 0), ('l', 0), ('pin', 0)],
                        'IA-0447':[('a', 0), ('c', 0), ('b', 0), ('e', 0), ('f', 0)],
                        'IA-0448':[('left', 0), ('ridge', 0), ('right', 0), ('pole', 0), ('tip', 0), ('line', 0)],
                        'IA-0449':[('edge', 0), ('alt', 0), ('glaze', 0)],
                        'IA-0450':[('b', 0), ('h', 0), ('r', 0), ('a', 0), ('t', 0)],
                        'IA-0451':[('small', 0), ('broad', 0), ('lig', 0)],
                        'IA-0452':[('b', 0), ('a', 0), ('c', 0), ('tag', 0)],
                        'IA-0453':[('r', 0), ('c', 0), ('front', 0), ('l2', 0)],
                        'IA-0454':[('a', 0), ('b', 0), ('tag', 0), ('c', 0), ('seal', 0)],
                        'IA-0455':[('dark', 0), ('orange', 0), ('k', 0), ('tiny', 0), ('end', 0)],
                        'IA-0456':[('patch', 0), ('body', 0), ('b', 3), ('a', 0), ('hook', 0), ('tail', 0)],
                        'IA-0409':[('loop', 0), ('mark', 0), ('bank', 0), ('water', 0), ('side', 0)],
                        'IA-0410':[('three', 0), ('keel', 0), ('body', 0), ('tail', 0), ('two', 0)],
                        'IA-0411':[('anchor', 0), ('tall', 0), ('blue', 0)],
                        'IA-0412':[('end', 0), ('glass', 0), ('base', 0), ('foot', 0), ('shine', 0), ('rim', 0)],
                        'IA-0413':[('route', 0), ('a', 0), ('b', 0), ('small', 0)],
                        'IA-0414':[('a', 0), ('pole', 0), ('shadow', 0), ('deck', 0), ('hook', 0)],
                        'IA-0415':[('stop', 0), ('right', 0), ('bank', 0), ('left', 0), ('lock', 0), ('line', 0)],
                        'IA-0416':[('span', 0), ('foot', 2), ('beam', 0), ('joint', 0), ('rail', 0), ('post', 0)],
                        'IA-0417':[('ring', 0), ('s', 0), ('lane', 0), ('bed', 0), ('cap', 0)],
                        'IA-0418':[('a', 0), ('frame', 0), ('corner', 0), ('shade', 0), ('b', 0)],
                        'IA-0419':[('rail', 0), ('wire', 0), ('sign', 0), ('switch', 0), ('dot', 0)],
                        'IA-0420':[('reading', 0), ('ticket', 0), ('r', 0), ('stamp', 0)],
                        'IA-0421':[('reserve', 0), ('clip', 0), ('rack', 0), ('beam', 0), ('under', 0)],
                        'IA-0422':[('a', 0), ('rest', 0), ('ink', 0), ('b', 0), ('t', 0), ('turn', 0)],
                        'IA-0423':[('red', 0), ('stop', 0), ('glass', 0), ('brush', 0), ('patch', 0)],
                        'IA-0424':[('engine', 0), ('wing', 0), ('spar', 0), ('clip', 0), ('trim', 0), ('a', 0)],
                        'IA-0425':[('st', 0), ('frame', 0), ('r', 0), ('cond', 0), ('cloud', 0), ('hook', 0)],
                        'IA-0426':[('seed', 0), ('slit', 0), ('mold', 0), ('part', 0)],
                        'IA-0427':[('tag', 1), ('trace', 0), ('tab', 0), ('bed', 0)],
                        'IA-0428':[('a', 0), ('plate', 0), ('bed', 0), ('b', 0), ('foot', 0)],
                        'IA-0429':[('st', 0), ('edge', 0), ('b', 0), ('a', 2), ('hook', 0), ('fix', 0)],
                        'IA-0430':[('second', 0), ('d', 1), ('s', 0), ('rim', 0), ('lower', 0), ('spot', 0)],
                        'IA-0431':[('strip', 0), ('right', 0), ('a', 0), ('left', 1), ('b', 0)],
                        'IA-0432':[('tip', 0), ('left', 0), ('arch', 1), ('light', 0), ('right', 0), ('base', 0)],
                        'IA-0385':[('bed', 0), ('line', 0), ('cap', 0), ('mark', 0), ('repair', 0)],
                        'IA-0386':[('spring', 2), ('rod', 0), ('axle', 0), ('foot', 0), ('side', 0)],
                        'IA-0387':[('blue', 0), ('line', 0), ('low', 0)],
                        'IA-0388':[('seal', 0), ('spot', 0), ('head', 0), ('bar', 0), ('body', 0)],
                        'IA-0389':[('sign', 0), ('pin', 0), ('stripe', 0), ('wheel', 0)],
                        'IA-0390':[('tip', 0), ('o', 0), ('ring', 0), ('blue', 0), ('left', 0)],
                        'IA-0391':[('wire', 0), ('cap', 0), ('hook', 0), ('shell', 0), ('patch', 0), ('case', 0)],
                        'IA-0392':[('body', 0), ('face', 2), ('label', 0), ('left', 0), ('right', 0), ('wire', 0)],
                        'IA-0393':[('board', 0), ('num', 0), ('kind', 1), ('rim', 0), ('lock', 0)],
                        'IA-0394':[('label', 0), ('back', 0), ('slot', 0), ('cord', 0), ('mark', 0)],
                        'IA-0395':[('x', 0), ('h', 0)],
                        'IA-0396':[('lead', 2), ('wood', 0), ('blue', 0), ('black', 0), ('print', 0)],
                        'IA-0397':[('cloth', 2), ('ground', 0), ('side', 0), ('point', 0), ('small', 0), ('blue', 0)],
                        'IA-0398':[('right', 0), ('short', 0), ('dot', 2), ('pin', 0)],
                        'IA-0399':[('row', 2), ('base', 0), ('red', 0), ('shade', 0), ('blue', 0)],
                        'IA-0400':[('lid', 0), ('rope', 1), ('label', 0), ('stamp', 0), ('edge', 0), ('pin', 0)],
                        'IA-0401':[('frame', 0), ('left', 0), ('bridge', 0), ('glow', 0), ('spare', 0)],
                        'IA-0402':[('top', 1), ('outer', 0), ('o', 0), ('thin', 0), ('center', 0)],
                        'IA-0403':[('b', 0), ('c', 0), ('r', 0)],
                        'IA-0404':[('edge', 0), ('blue', 0), ('base', 0), ('red', 0), ('white', 0)],
                        'IA-0405':[('close', 0), ('right', 0), ('wing', 0), ('left', 0), ('point', 0)],
                        'IA-0406':[('ring', 2), ('base', 0), ('a', 0), ('b', 0), ('c', 0)],
                        'IA-0407':[('lever', 1), ('slot', 0), ('hook', 0), ('pin', 0), ('dark', 0)],
                        'IA-0408':[('top', 1), ('frame', 0), ('red', 0), ('spot', 0), ('blade', 0), ('tail', 0)],
                        'IA-0361':[('knife', 0), ('trim', 0), ('orange', 0), ('base', 0), ('blue', 0)],
                        'IA-0362':[('label', 0), ('clay', 0), ('blue', 0), ('join', 0), ('left', 0)],
                        'IA-0363':[('rim', 0), ('basin', 0), ('spot', 0)],
                        'IA-0364':[('blur', 0), ('o', 0), ('b', 0), ('op', 0), ('k', 0)],
                        'IA-0365':[('fix', 0), ('base', 0), ('b', 0), ('s', 0), ('f', 0)],
                        'IA-0366':[('centre', 0), ('spot', 0), ('edge', 0), ('rest', 0), ('back', 0)],
                        'IA-0367':[('a', 0), ('c', 0), ('d', 0), ('e', 0), ('f', 0)],
                        'IA-0368':[('sample', 0), ('rack', 0), ('tag', 0), ('edge', 0), ('seal', 0), ('scratch', 0)],
                        'IA-0369':[('mark', 0), ('top', 0), ('w', 0), ('slip', 0), ('pin', 0)],
                        'IA-0370':[('grain', 0), ('p', 0)],
                        'IA-0371':[('screen', 0), ('patch', 0), ('grain', 0), ('drift', 0), ('rim', 0)],
                        'IA-0372':[('base', 0), ('body', 0), ('head', 0), ('fill', 0), ('repair', 0)],
                        'IA-0373':[('bend', 0), ('paper', 0), ('top', 0), ('fill', 0), ('ink', 0)],
                        'IA-0374':[('wave', 1), ('shade', 0), ('gauge', 0), ('wing', 0), ('spot', 0), ('fix', 0)],
                        'IA-0375':[('lower', 0), ('upper', 0), ('dark', 0), ('valve', 0), ('base', 0)],
                        'IA-0376':[('q', 0), ('w2', 0), ('w1', 0), ('p', 0), ('cover', 0), ('fluid', 0)],
                        'IA-0377':[('side', 0), ('o', 0), ('blue', 0), ('end', 0)],
                        'IA-0378':[('clip', 0), ('right', 0), ('left', 0), ('mask', 0), ('hook', 0)],
                        'IA-0379':[('stamp', 0), ('paper', 0), ('pin', 0)],
                        'IA-0380':[('ofix', 0), ('o', 0), ('k', 0), ('bfix', 0), ('b', 0), ('last', 0)],
                        'IA-0381':[('lamp', 1), ('down', 0), ('light', 0), ('tip', 0), ('fill', 0)],
                        'IA-0382':[('rope', 0), ('side', 0), ('hinge', 0), ('lower', 0), ('catch', 0), ('label', 0)],
                        'IA-0383':[('arch', 0), ('pin', 0), ('kick', 0), ('point', 0), ('spare', 0)],
                        'IA-0384':[('arch', 0), ('mark', 0), ('door', 0), ('blue', 0), ('lock', 0), ('red', 0)],
                        'IA-0337':[('bank', 0), ('rim', 0), ('water', 0), ('toe', 0), ('name', 0), ('repair', 0)],
                        'IA-0338':[('shadow', 0), ('arrow', 0), ('uptip', 0), ('label', 0)],
                        'IA-0339':[('tip', 0), ('tail', 2), ('edge', 0), ('foot', 0)],
                        'IA-0340':[('wash', 0), ('pad', 0), ('pool', 0), ('paperclip', 0), ('heel', 0)],
                        'IA-0341':[('wide', 0), ('ochre', 0), ('nick', 2), ('blue', 0), ('end', 0)],
                        'IA-0342':[('roof', 0), ('base', 0), ('beam', 2), ('plug', 0), ('pin', 0), ('bracket', 0)],
                        'IA-0343':[('left', 0), ('right', 0), ('trace', 0), ('hook', 0), ('repair', 0)],
                        'IA-0344':[('base', 0), ('blue', 0), ('seam', 0), ('tip', 0), ('close', 0), ('red', 0)],
                        'IA-0345':[('rule', 2), ('red', 0), ('blue', 0), ('small', 0), ('seal', 0)],
                        'IA-0346':[('star', 2), ('ray', 0)],
                        'IA-0347':[('lift', 0), ('red', 0), ('line', 0), ('blue', 0), ('last', 0), ('sky', 0)],
                        'IA-0348':[('plate', 0), ('lens', 0), ('bottom', 0), ('red', 0)],
                        'IA-0349':[('join', 0), ('centre', 0), ('spot', 0), ('reserve', 0), ('base', 0)],
                        'IA-0350':[('back', 0), ('mist', 2), ('fix', 2), ('border', 0), ('guide', 0)],
                        'IA-0351':[('k', 0), ('b', 0), ('o', 0), ('plate', 0), ('tip', 0)],
                        'IA-0352':[('r', 0), ('b', 0), ('k', 0), ('o', 2), ('p', 0), ('ground', 0)],
                        'IA-0353':[('k', 0), ('a', 0), ('b', 0), ('c', 0), ('d', 0)],
                        'IA-0354':[('line', 0), ('mark', 0), ('point', 0)],
                        'IA-0355':[('clamp', 0), ('long', 0), ('restore', 0), ('red', 0), ('keep', 0)],
                        'IA-0356':[('b', 0), ('o', 0), ('k', 0), ('x', 0), ('bt', 0)],
                        'IA-0357':[('o', 0), ('black', 0), ('blue', 0), ('base', 0), ('tab', 0), ('heel', 0)],
                        'IA-0358':[('a', 0), ('b', 2), ('c', 0), ('d', 0), ('e', 0)],
                        'IA-0359':[('end', 0), ('red', 0), ('band', 0), ('dark', 0)],
                        'IA-0360':[('hinge', 2), ('start', 0), ('cloud', 0), ('code', 0), ('edge', 0), ('last', 0)],
                        'IA-0057':[('reversible', 2), ('ground', 0), ('correction', 0), ('index', 0)],
                        'IA-0072':[('bypass', 0), ('foundation', 0), ('repair', 2), ('seal', 0)],
                        'IA-0096':[('background', 0), ('left-cap', 0), ('arrow', 1), ('right-cap', 0), ('ribbon', 0), ('seal', 0)],
                        'IA-0111':[('pair-a', 2), ('pair-b', 2), ('divider', 0), ('check', 0)],
                        'IA-0115':[('field', 0), ('cap', 0), ('half-one', 0), ('half-two', 0), ('serial', 0)],
                        'IA-0124':[('leaf', 0), ('hinge-l', 0), ('zip', 0), ('hinge-r', 0), ('patch', 0)],
                        'IA-0125':[('wedge', 2), ('dark', 0)],
                        'IA-0129':[('north', 0), ('right', 0), ('tag', 3), ('left', 0)],
                        'IA-0132':[('type', 0), ('test-good', 0), ('shield', 0)],
                        'IA-0137':[('trial', 0), ('lower', 0), ('upper', 0), ('connect', 0)],
                        'IA-0141':[('b-a', 2), ('b-b', 0), ('gate', 0), ('floor', 0)],
                        'IA-0143':[('a', 2), ('z', 0), ('cap', 0), ('extra', 0)],
                        'IA-0144':[('edge', 0), ('back', 0), ('wide', 0), ('tag', 0)],
                        'IA-0147':[('blue', 0), ('base', 0), ('orange', 0), ('shade', 0)],
                        'IA-0151':[('track', 0), ('dot', 0), ('pivot', 2), ('burn', 0)],
                        'IA-0153':[('blue', 0), ('dark', 0), ('thin', 0)],
                        'IA-0157':[('dark', 0), ('blue', 0), ('spot', 0)],
                        'IA-0161':[('wide', 0), ('form', 0), ('top', 0), ('low', 0)],
                        'IA-0162':[('bar', 0), ('base', 0), ('shade', 0), ('extra-o', 0)],
                        'IA-0167':[('base', 0), ('riser', 0), ('edge', 0), ('shade', 0), ('lower', 0)],
                        'IA-0168':[('piece-a', 0), ('piece-b', 0), ('spine', 0), ('cap', 0), ('tag', 0)],
                        'IA-0169':[('pivot', 2), ('stop', 0), ('plain', 0)],
                        'IA-0171':[('a', 0), ('prep', 0), ('spare', 0), ('o', 0), ('end', 0)],
                        'IA-0173':[('a', 3), ('b', 2), ('repair', 0)],
                        'IA-0174':[('base', 0), ('probe-b', 0), ('patch', 2)],
                        'IA-0177':[('base', 0), ('trial', 0), ('cap', 0)],
                        'IA-0178':[('first', 0), ('blue', 0), ('dark', 0), ('underline', 0), ('correct', 2)],
                        'IA-0182':[('stop', 0), ('body', 0), ('regulator', 2), ('refine', 0)],
                        'IA-0188':[('l', 0), ('r', 0), ('trial', 2), ('edge', 0)],
                        'IA-0192':[('sheet', 0), ('small-a', 0), ('small-b', 0), ('o', 0), ('end', 0)],
                        'IA-0193':[('dark', 0), ('wide', 0), ('bar', 0), ('orange', 0)],
                        'IA-0194':[('line', 0), ('paper', 2), ('lock', 0), ('edge', 0), ('upper', 0)],
                        'IA-0200':[('fold', 0), ('dark', 0), ('tile', 0), ('end', 0)],
                        'IA-0202':[('blue',0),('dark',2),('red',0)],
                        'IA-0203':[('o-b', 2), ('blue', 0), ('o-a', 0)],
                        'IA-0205':[('b', 2), ('a', 0), ('redo', 0), ('patch', 0)],
                        'IA-0207':[('b', 0), ('a', 0), ('trial', 1)],
                        'IA-0209':[('red', 0), ('blue', 0), ('red-fix', 0), ('edge', 0)],
                        'IA-0212':[('z', 0), ('reserve', 0), ('pair', 0), ('edge', 0), ('finish', 0)],
                        'IA-0214':[('left', 0), ('dark', 0), ('backfill', 0), ('mark', 0), ('end', 0)],
                        'IA-0216':[('base', 0), ('mask', 0), ('small-a', 0), ('small-b', 0), ('cap', 0)],
                        'IA-0217':[('base', 0), ('c', 0), ('d', 0), ('patch', 2)],
                        'IA-0218':[('base', 0), ('trial', 2), ('edge', 0), ('dark', 0), ('pin', 0), ('cover', 0)],
                        'IA-0219':[('proof', 3), ('frame', 0), ('orange', 0), ('late', 0)],
                        'IA-0220':[('tile', 0), ('large', 0), ('dark', 0), ('repair', 0)],
                        'IA-0221':[('blue', 0), ('under', 0), ('k', 0), ('fix', 0), ('low', 0)],
                        'IA-0222':[('red', 0), ('dark', 0), ('blue', 0), ('repair', 0), ('edge', 0)],
                        'IA-0225':[('red', 0), ('upper', 2), ('dark', 0)],
                        'IA-0226':[('lamp', 2), ('trial', 0), ('shade', 0), ('pole', 0)],
                        'IA-0227':[('base', 0), ('blue', 0), ('dark', 0), ('tag', 3)],
                        'IA-0228':[('dot', 0), ('wide', 0), ('line', 0), ('spare', 0)],
                        'IA-0232':[('k', 0), ('fine', 0), ('b', 0)],
                        'IA-0237':[('body', 0), ('b', 0), ('a', 0), ('end', 0), ('fix', 0)],
                        'IA-0240':[('a', 0), ('dark', 0), ('blue', 0), ('b', 0), ('cap', 0)],
                        'IA-0241':[('foot', 0), ('north', 0), ('rim', 0), ('seal', 0)],
                        'IA-0242':[('plane', 0), ('turn', 0), ('bridge', 0), ('wide', 0), ('cut', 0)],
                        'IA-0243':[('notch', 2), ('line', 0), ('tip', 0)],
                        'IA-0246':[('left', 0), ('body', 2), ('gap', 0), ('right', 0), ('thorn', 0)],
                        'IA-0247':[('field', 0), ('bar', 0), ('trace', 2), ('blue', 0), ('name', 0)],
                        'IA-0248':[('part-a', 0), ('part-b', 1)],
                        'IA-0251':[('mark', 0), ('b', 0), ('a', 0)],
                        'IA-0253':[('rim', 0), ('cross', 1), ('rod', 0), ('pin', 0)],
                        'IA-0259':[('bank', 0), ('dock', 0), ('long', 0), ('early', 0), ('tile', 0)],
                        'IA-0260':[('b-wide', 0), ('k-wide', 0), ('b-thin', 0)],
                        'IA-0261':[('right', 0), ('roof', 0), ('left', 0), ('cap', 0), ('end', 0)],
                        'IA-0263':[('blue', 0), ('dark', 0), ('p', 2), ('r1', 0), ('check', 0)],
                        'IA-0264':[('first', 0), ('red', 0), ('dark', 0), ('second', 0), ('edge', 0)],
                        'IA-0265':[('body', 0), ('marks', 0), ('water', 0), ('bridge', 0), ('repair', 2)],
                        'IA-0266':[('pilings', 0), ('deck', 0), ('stop', 0), ('beam', 0), ('marker', 0)],
                        'IA-0267':[('lamp-a', 2), ('lamp-b', 3)],
                        'IA-0270':[('b', 0), ('o', 0), ('k', 0), ('r', 0), ('rs', 0)],
                        'IA-0271':[('a', 0), ('k', 0), ('b', 0), ('pin', 0)],
                        'IA-0275':[('o', 0), ('dark', 0), ('b', 0), ('edge', 0), ('patch', 0)],
                        'IA-0277':[('dark', 0), ('arc', 0), ('red', 0), ('fix', 0), ('num', 0), ('reserve', 0)],
                        'IA-0278':[('o', 0), ('needle', 2), ('k', 0), ('stem', 0), ('tail', 0)],
                        'IA-0281':[('rail', 0), ('end', 0), ('fat', 0), ('track', 0)],
                        'IA-0283':[('warm', 2), ('window', 0), ('k', 0), ('spare', 0)],
                        'IA-0285':[('start', 0), ('path', 0), ('finish', 0), ('dark', 0), ('repair', 0), ('seal', 0)],
                        'IA-0286':[('b',0),('blue',0),('a',2)],
                        'IA-0288':[('base', 0), ('blue', 0), ('bracket', 0), ('tag', 0), ('lower', 0), ('end', 0)],
                        'IA-0289':[('seal', 0), ('flap', 0), ('pin', 0), ('mark', 0), ('edge', 0)],
                        'IA-0290':[('top', 0), ('post', 2), ('low', 0), ('footer', 0)],
                        'IA-0291':[('wrong', 0), ('line', 0), ('right', 0)],
                        'IA-0293':[('cap', 0), ('o', 0), ('b', 0), ('restore', 0), ('side', 0)],
                        'IA-0294':[('b-wide', 0), ('o-wide', 0), ('k-wide', 0), ('b-thin', 0)],
                        'IA-0295':[('handle', 2), ('rim', 0), ('bottom', 0), ('tag', 0), ('foot', 0)],
                        'IA-0297':[('k', 0), ('o', 2), ('b', 0), ('end', 0)],
                        'IA-0298':[('seal', 0), ('flap', 0), ('dark', 2), ('patch', 0)],
                        'IA-0301':[('o', 0), ('fix', 0), ('turn', 0), ('b', 0)],
                        'IA-0302':[('flag', 2), ('o', 0), ('base', 0), ('line', 2)],
                        'IA-0303':[('trial', 0), ('k', 0), ('spot', 0)],
                        'IA-0305':[('b', 0), ('o', 0), ('fix', 0), ('stand', 0)],
                        'IA-0304':[('red', 2), ('base', 0), ('blue', 0), ('end', 0)],
                        'IA-0307':[('key', 0), ('other', 0)],
                        'IA-0296':[('k', 0), ('b', 0), ('row', 0), ('end', 0), ('stamp', 0), ('code', 2)],
                        'IA-0309':[('o', 0), ('b', 0), ('k', 2), ('end', 0)],
                        'IA-0310':[('k', 0), ('o', 0), ('dot', 0), ('b', 0)],
                        'IA-0312':[('a', 0), ('end', 0), ('k', 0), ('b', 0), ('o', 0), ('mark', 0)],
                        'IA-0313':[('wax', 0), ('draft', 0), ('edge', 0), ('arrow', 2), ('shine', 0)],
                        'IA-0314':[('scale', 0), ('depth', 0), ('bend', 0), ('coast', 0), ('check', 0)],
                        'IA-0315':[('q', 0), ('a', 0), ('p', 0)],
                        'IA-0316':[('blue', 0), ('arrow', 2), ('dark', 0), ('spot', 0), ('seal', 0)],
                        'IA-0317':[('name', 2), ('body', 0), ('cap', 0), ('flash', 0), ('pin', 0)],
                        'IA-0318':[('thin', 0), ('o', 0), ('k', 0), ('b', 0), ('end', 2)],
                        'IA-0319':[('pin', 0), ('needle', 0)],
                        'IA-0320':[('base', 0), ('k', 0), ('route', 0), ('right', 0), ('left', 0), ('cap', 0)],
                        'IA-0321':[('num', 0), ('hold', 2), ('tag', 0), ('join', 2)],
                        'IA-0322':[('blue', 0), ('black', 2), ('orange', 0), ('tip', 2)],
                        'IA-0323':[('k', 0), ('b', 2), ('dot', 0), ('other', 0)],
                        'IA-0324':[('orange', 0), ('wide', 2), ('blue', 0)],
                        'IA-0325':[('b', 0), ('o', 0), ('fix', 0), ('dark', 0), ('end', 0)],
                        'IA-0326':[('round', 0), ('blue', 0), ('fix', 0), ('red', 0)],
                        'IA-0327':[('k', 0), ('o', 0), ('b', 0), ('trial', 0)],
                        'IA-0328':[('b', 0), ('marker', 0), ('c', 0), ('seal', 0), ('a', 0)],
                        'IA-0329':[('base', 0), ('o', 0), ('fix', 2), ('k', 0), ('blue', 0)],
                        'IA-0330':[('btrim', 0), ('otrim', 0), ('o', 2), ('b', 2), ('cap', 0)],
                        'IA-0331':[('a', 0), ('wide', 1), ('rail', 0), ('lit', 0)],
                        'IA-0332':[('k', 0), ('o', 0), ('b', 2), ('end', 0), ('tip', 0)],
                        'IA-0333':[('base', 0), ('rail', 0), ('fold', 0), ('rim', 2)],
                        'IA-0334':[('right', 2), ('blue', 0), ('left', 2), ('orange', 0)],
                        'IA-0335':[('o', 0), ('b', 1), ('k', 0), ('spare', 0)],
                        'IA-0336':[('k', 0), ('b', 0), ('o', 0), ('edge', 0), ('last', 2), ('shine', 0)],
                    }
                    chosen=alternatives.get(order['id'])
                    if chosen:
                        solution=[{'id':part,'turn':turn} for part,turn in chosen]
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
                    continue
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
            assert end==len(sample)
            if previous:
                data=page.evaluate("JSON.parse(localStorage.getItem('inkfold.v1.primary')).data")
                assert {k:data['album'][k] for k in previous}==previous
                assert len(data['album'])==count
            assert page.locator('#title').inner_text()==sample[-1]['name']  # album browsing must not switch the game
            assert not external and not errors, (external,errors)
            if os.environ.get('SMOKE_EVIDENCE','1')!='0' and count in (24,48,72,96,120,144,168,192,208,216,232,240,264,288,312,336,360,384,408,432,456,480,504,528):
                page.screenshot(path=str(evidence/({24:'series-album',48:'secondary',72:'tertiary',96:'quaternary',120:'fifth',144:'sixth',168:'seventh',192:'eighth',208:'ninth-workshop',216:'ninth',232:'tenth-window',240:'tenth',264:'eleventh',288:'twelfth',312:'thirteenth',336:'fourteenth',360:'fifteenth',384:'sixteenth',408:'seventeenth',432:'eighteenth',456:'nineteenth',480:'twentieth',504:'twenty-first',528:'twenty-second'}[count]+f'-{width}.png')),full_page=True,animations='disabled')
            print(f'{width}x{height}: {len(sample)} accepted and restored, {len(previous)} earlier recipes preserved, bounded series pages, exact plate poses/cells, local only')
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
