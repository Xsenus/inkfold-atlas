from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
import json
import os
root=Path(__file__).resolve().parents[1]
orders=json.loads((root/'docs/campaign-manifest.json').read_bytes())
a,b=orders[528:530]
P='inkfold.v1.primary'
B='inkfold.v1.backup'
short=[{'id':'thin','turn':0}]; long=short+[{'id':'wide','turn':0}]
active=a['verifiedRecipe'][:1]
older={'kind':'raw','id':b['id'],'value':{'unknown':True}}
archive=[{'kind':'current','id':b['id'],'value':{'revision':b['revision'],'moves':m}} for m in [short,long]]+[older]
seed={'schema':2,'data':{'levelId':a['id'],'current':{'revision':a['revision'],'moves':active},'held':archive,'album':{},'muted':False,'patterns':False}}
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'dist')))
url=f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever,daemon=True).start()
ev=Path(os.environ.get('INKFOLD_DRAFT_REPORT',root/'.test-build'/'draft-evidence'))
ev.mkdir(parents=True,exist_ok=True)
try:
 with sync_playwright() as p:
  channel=os.environ.get('SMOKE_CHANNEL','msedge')
  browser=p.chromium.launch(channel=None if channel=='bundled' else channel,headless=True)
  for w,h in [(320,740),(390,844),(1440,900)]:
   def new(mode,*,backup=False,preset=seed,backup_preset=None):
    page=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500,reduced_motion='reduce')
    errors=[]; external=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('request',lambda req:external.append(req.url)if not req.url.startswith(url) else None)
    init="""({seed,mode,backup,backupPreset,P,B})=>{
    if(!localStorage.getItem(P)&&!localStorage.getItem(B)){
     localStorage.setItem(backup?B:P,JSON.stringify(seed));
     if(backup)localStorage.setItem(P,'{');
     if(backupPreset!==null)localStorage.setItem(B,backupPreset);
    }
    window.draftWrites=[];
    const put=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
     if(this===localStorage){draftWrites.push(k);if(mode==='quota'&&k===P)throw new DOMException('quota','QuotaExceededError');}
     return put.call(this,k,v);
    }
    }"""
    page.add_init_script('('+init+')('+json.dumps(dict(seed=preset,mode=mode,backup=backup,backupPreset=backup_preset,P=P,B=B))+')')
    page.goto(url)
    assert page.locator('#title').inner_text()==orders[int(preset['data']['levelId'][3:])-1]['name']
    return page,errors,external
   def open_chooser(page):
    page.locator('#draft-open').click()
    assert page.locator('#draft-dialog').is_visible()
    assert page.locator('#draft-select').evaluate('(e)=>e.options.length')==3
    assert page.locator('#draft-apply').is_disabled()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('#draft-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
   def finish(page,errors,external):
    assert not errors and not external,(errors,external);page.close()
   page,errors,external=new('normal')
   original=page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")
   open_chooser(page);page.keyboard.press('Escape')
   assert not page.locator('#draft-dialog').is_visible()
   assert page.evaluate('draftWrites')==[]
   assert page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")==original
   open_chooser(page)
   page.locator('#draft-select').select_option('1')
   assert '→' in page.locator('#draft-detail').inner_text()
   page.screenshot(path=str(ev/f'draft-restore-{w}.png'),full_page=True,animations='disabled')
   page.locator('#draft-apply').click()
   assert not page.locator('#draft-dialog').is_visible()
   assert page.locator('#title').inner_text()==b['name']
   assert page.locator('#counter').inner_text().startswith('Слои: 2 из ')
   raw=page.evaluate(f"JSON.parse(localStorage.getItem('{P}')).data")
   assert raw['held']==[archive[0],older,{'kind':'current','id':a['id'],'value':seed['data']['current']}]
   assert not raw['album'] and not raw['muted'] and not raw['patterns']
   page.reload()
   assert page.locator('#counter').inner_text().startswith('Слои: 2 из ')
   assert page.locator('#title').inner_text()==b['name']
   assert page.locator('#album-'+b['id']).inner_text().startswith('✓') is False
   open_chooser(page)
   assert page.locator('#draft-select').evaluate('(e)=>Array.from(e.options,x=>x.value)')==['','0','2']
   page.locator('#draft-cancel').click()
   assert page.evaluate('draftWrites')==[]
   finish(page,errors,external)
   page,errors,external=new('quota',backup=True)
   open_chooser(page);page.locator('#draft-select').select_option('1')
   before=page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")
   page.locator('#draft-apply').click()
   assert 'не удалось' in page.locator('#draft-error').inner_text().lower()
   assert page.locator('#title').inner_text()==a['name']
   assert page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")==before
   assert page.evaluate('draftWrites')==[P]
   page.locator('#draft-cancel').click();finish(page,errors,external)
   page,errors,external=new('stale')
   open_chooser(page);page.locator('#draft-select').select_option('1')
   page.evaluate("([key,data])=>localStorage.setItem(key,data)",[B,json.dumps(seed)])
   before=page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")
   page.locator('#draft-apply').click()
   assert 'Обновите страницу' in page.locator('#draft-error').inner_text()
   assert page.evaluate(f"[localStorage.getItem('{P}'),localStorage.getItem('{B}')]")==before
   assert page.evaluate('draftWrites')==[B]
   page.locator('#draft-cancel').click()
   assert page.locator('#draft-open').is_disabled()
   finish(page,errors,external)
   alias=lambda moves:[{'turn':m['turn'],'id':m['id']} for m in moves]
   current_alias={**archive[1],'value':{'moves':alias(long),'revision':b['revision']}}
   short_alias={**archive[0],'value':{'moves':alias(short),'revision':b['revision']}}
   primary={**seed,'data':{**seed['data'],'levelId':b['id'],
                            'current':{'revision':b['revision'],'moves':alias(long)},'held':[archive[1]]}}
   older_backup=json.dumps({**seed,'data':{**seed['data'],
                            'held':[archive[0],archive[1],short_alias,current_alias,older]}})
   page,errors,external=new('history',preset=primary,backup_preset=older_backup)
   assert not page.locator('#draft-open').is_visible()
   page.locator('#draft-backup-open').click()
   assert page.locator('#draft-dialog').is_visible()
   assert 'более ранний снимок' in page.locator('#draft-historical-note').inner_text()
   assert page.locator('#draft-select').evaluate('(e)=>Array.from(e.options,x=>x.value)')==['','0']
   assert page.evaluate('draftWrites')==[]
   assert page.locator('#draft-dialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
   page.locator('#draft-select').select_option('0')
   page.locator('#draft-apply').click()
   assert not page.locator('#draft-dialog').is_visible()
   assert page.locator('#counter').inner_text().startswith('Слои: 1 из ')
   assert page.evaluate('draftWrites')==[P]
   assert page.evaluate("(key)=>localStorage.getItem(key)",B)==older_backup
   retained=page.evaluate("(key)=>JSON.stringify(JSON.parse(localStorage.getItem(key)).data.held)",P)
   # The current writer also retains unrecognized backup records verbatim.
   # Only playable backup drafts must stay out of the normal archive.
   assert retained==json.dumps([archive[1],older],separators=(',',':')),retained
   page.locator('#draft-backup-open').click()
   assert not page.locator('#draft-dialog').is_visible()
   assert 'Отдельных резервных черновиков нет' in page.locator('#draft-status').inner_text()
   finish(page,errors,external)
   if w==320:
    page,errors,external=new('undo-visibility',preset=primary)
    assert page.locator('#counter').inner_text().startswith('Слои: 2 из ')
    assert not page.locator('#draft-open').is_visible()
    page.locator('#undo').click()
    assert page.locator('#counter').inner_text().startswith('Слои: 1 из ')
    assert page.locator('#draft-open').is_visible(), 'Undo should expose the archived complete prefix'
    page.locator('#draft-open').click()
    assert page.locator('#draft-select').evaluate('(e)=>Array.from(e.options,x=>x.value)')==['','0']
    page.keyboard.press('Escape')
    page.locator('#press').click()
    assert page.locator('#counter').inner_text().startswith('Слои: 2 из ')
    assert not page.locator('#draft-open').is_visible(), 'printing the same prefix should hide its alias again'
    assert page.evaluate("(k)=>JSON.parse(localStorage.getItem(k)).data.held",P)==[archive[1]]
    finish(page,errors,external)
    variants=[[{'id':part,'turn':turn}] for part,turn in [
     ('thin',0),('wide',0),('cap',0),('cap',2),('o',0),('dot',0),('dot',1),('rain',0)]]+[long]
    nine=[{'kind':'current','id':b['id'],'value':{'revision':b['revision'],'moves':moves}} for moves in variants]
    many={**seed,'data':{**seed['data'],'held':nine}}
    page,errors,external=new('pagination',preset=many)
    page.locator('#draft-open').click()
    assert page.locator('#draft-select').evaluate('(e)=>e.options.length')==9
    page.locator('#draft-next').click()
    assert page.locator('#draft-select').evaluate('(e)=>e.options.length')==2
    assert page.locator('#draft-page').inner_text().endswith('2 из 2')
    assert page.locator('#draft-select').evaluate('(e)=>document.activeElement===e')
    page.locator('#draft-prev').click()
    assert page.locator('#draft-select').evaluate('(e)=>e.options.length')==9
    assert page.evaluate('draftWrites')==[]
    finish(page,errors,external)
   print(f'{w}x{h}: exact two drafts, Escape no writes, saved selection after reload; backup-only quota, historical read-only slot and stale tab unchanged')
  browser.close()
finally:
 server.shutdown();server.server_close()
