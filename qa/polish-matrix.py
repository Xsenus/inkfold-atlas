"""50 isolated browser journeys against a built Inkfold preview (no accounts, no network APIs).
Usage: python qa/polish-matrix.py --dist dist --report <outside-repo-dir>
Needs Playwright Python and an installed Chromium/Edge. Does not install either.
"""
from __future__ import annotations
import argparse, json, re, threading
from collections import Counter
from contextlib import contextmanager
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, build_opener
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
MAN=json.loads((ROOT/"docs/campaign-manifest.json").read_text("utf-8"))
CHAPTERS=list(dict.fromkeys(x["seriesId"] for x in MAN))
WIDTHS=[(320,700),(390,844),(768,1024),(1024,768),(1440,900)]
KINDS=["keyboard shortcuts","paired print comparison","final-page series navigation",
       "valid/invalid series input","high-contrast selection / text zoom","sound and pattern persistence",
       "keyboard recipe / accepted print","hint, turn and undo","stale-tab write isolation","cancel unfinished switch"]
PKEY="inkfold.v1.primary"
BKEY="inkfold.v1.backup"
MOUNT="/exhibit/inkfold/"
ROWS={row["id"]:row for row in MAN}

@contextmanager
def host(dist,mount):
    # Separate origins: a nested page must never borrow an asset from the root host.
    files={p.relative_to(dist).as_posix():p.read_bytes() for p in dist.rglob("*") if p.is_file()}
    class Static(BaseHTTPRequestHandler):
        def do_GET(self):
            url=urlsplit(self.path)
            path=url.path
            if url.query or not path.startswith(mount):
                self.send_error(404);return
            rel=path[len(mount):] or "index.html"
            if rel not in files:self.send_error(404);return
            raw=files[rel];mime={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".html":"text/html; charset=utf-8"}.get(Path(rel).suffix,"application/octet-stream")
            self.send_response(200);self.send_header("Content-Type",mime);self.send_header("Content-Length",str(len(raw)));self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(raw)
        def log_message(self,*_):pass
    with ThreadingHTTPServer(("127.0.0.1",0),Static) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:yield f"http://127.0.0.1:{server.server_port}"
        finally:server.shutdown();thread.join(4)

def check_mount(origin,dist,mount):
    opener=build_opener(ProxyHandler({}))
    files=[p for p in sorted(dist.rglob("*")) if p.is_file()]
    assert len(files)>=3
    with opener.open(origin+mount,timeout=5) as r:
        assert r.status==200 and r.read()==(dist/"index.html").read_bytes()
    denied=[]
    for p in files:
        rel=p.relative_to(dist).as_posix()
        with opener.open(origin+mount+rel,timeout=5) as r:
            assert r.status==200 and r.read()==p.read_bytes(), rel
        if mount!="/":
            try:
                with opener.open(origin+"/"+rel,timeout=5):
                    raise AssertionError(f"absolute root file must not work in nested fixture: /{rel}")
            except HTTPError as e:
                with e:
                    assert e.code==404, (rel,e.code)
                denied.append("/"+rel)
    if mount!="/":
        try:
            with opener.open(origin+"/",timeout=5):
                raise AssertionError("root page must not work in nested fixture")
        except HTTPError as e:
            with e:
                assert e.code==404
            denied.append("/")
    return {"mount":mount,"verified_files":len(files),"root_paths_404":denied}


def level(page,n):
    item=MAN[n-1];series=CHAPTERS.index(item["seriesId"])+1
    dest=page.locator("#album-"+item["id"]);inp=page.locator("#album-series-number")
    if inp.input_value()!=str(series):inp.fill(str(series));inp.press("Enter")
    while not dest.is_visible():
        nxt=page.locator("#album-next-page")
        assert nxt.is_visible() and nxt.is_enabled(),"order inaccessible";nxt.click()
    dest.click()
    expect(page.locator("#title")).to_have_text(item["name"]);return item

def slots(page):
    return page.evaluate("keys=>keys.map(k=>localStorage.getItem(k))",[PKEY,BKEY])

def print_move(page,m):
    page.locator("#p-"+m["id"]).focus();page.keyboard.press("Enter")
    for _ in range(4):
        if f"», {m['turn']*90}°" in page.locator("#inspect").inner_text():break
        assert page.locator("#rotate").is_enabled();page.locator("#rotate").press("Enter")
    else:raise AssertionError("rotation not found")
    page.locator("#press").press("Enter")

def common(page):
    assert page.locator("html").get_attribute("lang")=="ru"
    assert page.locator("h1").count()==1
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"horizontal overflow"
    assert page.locator(".chapter-orders button").count()<=8
    assert page.locator("button:visible").count()>0
    assert page.locator("button:visible").evaluate_all("(bs)=>bs.every(b=>b.getBoundingClientRect().height>=43.9)"),"target height"
    assert page.locator("[id]").evaluate_all("xs=>xs.length===new Set(xs.map(x=>x.id)).size"),"duplicate focus id"
    g=page.locator("#target .grid");h=page.locator("#sheet .grid")
    expect(g).to_be_visible();expect(h).to_be_visible()
    assert g.locator(".cell").count()==h.locator(".cell").count()

def run(page,ctx,origin,path,i,j,out):
    code=i*10+j+1
    page.goto(origin+path);page.locator("#plates button").first.wait_for();common(page)
    press=page.locator("#press");undo=page.locator("#undo")
    current=[1,33,177,641,1000][i]
    if j==0:
        page.keyboard.press("Tab");expect(page.locator('.shortcuts a').first).to_be_focused();page.keyboard.press("Enter")
        expect(page.locator("#workspace")).to_be_focused()
        page.locator('.shortcuts a').nth(1).focus();page.keyboard.press("Enter");expect(page.locator("#album-title")).to_be_focused()
    elif j==1:
        level(page,current);a=page.locator("#target .grid");b=page.locator("#sheet .grid")
        x,y=a.bounding_box(),b.bounding_box()
        assert abs(x["y"]-y["y"])<=1 and abs(x["width"]-y["width"])<=1 and x["x"]+x["width"]<y["x"]
        assert a.get_attribute("aria-label").startswith("Образец заказа.") and b.get_attribute("aria-label").startswith("Ваш оттиск.")
        assert a.locator(".cell").first.get_attribute("aria-hidden")=="true";expect(page.locator("figcaption")).to_have_text(["Образец заказа","Ваш оттиск"])
        if i in [0,2,4]:page.screenshot(path=str(out/f"paired-{WIDTHS[i][0]}.png"), full_page=True)
    elif j==2:
        item=level(page,1000);expect(page.locator("#album-next-series")).to_be_disabled()
        page.locator("#album-prev-series").press("Enter");expect(page.locator("#title")).to_have_text(item["name"])
        page.locator("#album-next-series").press("Enter");expect(page.locator("#album-series-title")).to_be_focused()
        assert page.locator("#album-"+item["id"]).get_attribute("aria-current")=="page"
    elif j==3:
        s=page.locator("#album-series-number");high=len(CHAPTERS);before=page.locator("#album-series-title").inner_text()
        for invalid in ["0",str(high+1),"1.5",""]:
            s.fill(invalid);s.press("Enter");assert not s.evaluate("x=>x.checkValidity()");expect(page.locator("#album-series-title")).to_have_text(before)
        dest=[2,5,50,100,high][i];s.fill(str(dest));s.press("Enter")
        expect(page.locator("#album-series-title")).to_be_focused();assert before!=page.locator("#album-series-title").inner_text()
    elif j==4:
        page.emulate_media(forced_colors="active");level(page,current);b=page.locator(".plate[aria-pressed=true]").first
        assert b.evaluate("x=>getComputedStyle(x).outlineStyle")=="dashed"
        page.add_style_tag(content=":root{font-size:200% !important}")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),page.evaluate("Array.from(document.querySelectorAll('main *')).filter(x=>x.getBoundingClientRect().right>innerWidth+1).slice(0,15).map(x=>[x.tagName,x.id,Math.round(x.getBoundingClientRect().right),x.textContent.slice(0,30)])")
        b.focus();assert b.evaluate("x=>getComputedStyle(x).outlineStyle")!="none"
    elif j==5:
        sound=page.locator("#sound");pattern=page.locator("#pattern");expect(sound).to_have_attribute("aria-pressed","false")
        sound.click();pattern.click();page.reload();expect(sound).to_have_attribute("aria-pressed","true")
        expect(pattern).to_have_attribute("aria-pressed","false");assert page.locator("body").evaluate("b=>b.classList.contains('soft-pattern')")
        sound.click();expect(sound).to_have_attribute("aria-pressed","false")
    elif j==6:
        item=level(page,current)
        for m in item["verifiedRecipe"]: print_move(page,m)
        assert page.locator("#target .cell").all_text_contents()==page.locator("#sheet .cell").all_text_contents()
        expect(press).to_be_disabled();expect(page.locator("#hint")).to_be_disabled()
        assert page.locator("#album-"+item["id"]).inner_text().startswith("✓")
        if current==1000:expect(page.locator("#next")).to_be_hidden();expect(undo).to_be_focused()
        else:expect(page.locator("#next")).to_be_focused()
        raw=slots(page);page.reload();expect(press).to_be_disabled();assert raw==slots(page)
    elif j==7:
        rec=next(r for r in MAN[i*100:i*100+100] if len(r["verifiedRecipe"])>=2 and any(m["turn"] for m in r["verifiedRecipe"]))
        item=level(page,int(rec["id"][3:]));page.locator("#hint").click();assert "строку" in page.locator("#live").inner_text()
        before=page.locator("#sheet .cell").all_text_contents();print_move(page,item["verifiedRecipe"][0]);undo.click()
        assert before==page.locator("#sheet .cell").all_text_contents();expect(press).to_be_focused()
        expect(page.locator("#counter")).to_have_text(re.compile(r"Слои: 0 из "))
    elif j==8:
        other=ctx.new_page()
        try:
            other.goto(origin+path);other.locator("#press").wait_for();page.locator("#pattern").click();fresh=slots(page)
            other.locator("#sound").click();expect(other.locator("#warning")).to_contain_text("другой вкладке")
            assert slots(other)==fresh;other.locator("#pattern").click();assert slots(other)==fresh
            other.reload();expect(other.locator("#warning")).to_be_empty();expect(other.locator("#pattern")).to_have_attribute("aria-pressed","false")
        finally:other.close()
    else:
        item=level(page,[2,4,6,7,8][i]);recipe=item["verifiedRecipe"];assert len(recipe)>=2
        print_move(page,recipe[0]);old=slots(page);other=page.locator("#album-IA-0001");events=[]
        def cancel(dialog):events.append(dialog.type);dialog.dismiss()
        page.once("dialog",cancel);other.click();assert events==["confirm"] and slots(page)==old
        expect(page.locator("#title")).to_have_text(item["name"]);page.reload()
        expect(undo).to_be_enabled();expect(page.locator("#title")).to_have_text(item["name"])
    common(page)
    return {"pass":code,"journey":KINDS[j],"viewport":WIDTHS[i],"route":path,"result":"pass"}

def main():
    a=argparse.ArgumentParser();a.add_argument("--dist",type=Path,required=True);a.add_argument("--report",type=Path,required=True);a.add_argument("--channel",default="msedge")
    a.add_argument("--only",help="comma-separated journey numbers");args=a.parse_args()
    included={int(c) for c in args.only.split(",")} if args.only else set(range(1,51))
    assert included and included<=set(range(1,51))
    dist=args.dist.resolve();out=args.report.resolve();out.mkdir(parents=True,exist_ok=True);results=[]
    assert (dist/"index.html").exists()
    with host(dist,"/") as root_origin, host(dist,MOUNT) as nested_origin, sync_playwright() as pw:
        assert root_origin!=nested_origin
        mounts=[check_mount(root_origin,dist,"/"),check_mount(nested_origin,dist,MOUNT)]
        b=pw.chromium.launch(channel=args.channel,headless=True,args=["--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run","--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"])
        try:
            for i,(w,h) in enumerate(WIDTHS):
                for j in range(10):
                    code=i*10+j+1
                    if code not in included:continue
                    path=MOUNT if (i+j)%2 else "/";origin=nested_origin if path==MOUNT else root_origin
                    foreign=[];errors=[];failed=[]
                    ctx=b.new_context(viewport={"width":w,"height":h},reduced_motion="reduce" if i%2==0 else "no-preference",service_workers="block")
                    def route(r):
                        url=urlsplit(r.request.url)
                        if f"{url.scheme}://{url.netloc}"!=origin:foreign.append(r.request.url);r.abort()
                        else:r.continue_()
                    ctx.route("**/*",route);page=ctx.new_page();page.set_default_timeout(4000)
                    page.on("pageerror",lambda e:errors.append(str(e)));page.on("response",lambda r:failed.append([r.status,urlsplit(r.url).path]) if r.status>=400 else None)
                    try:
                        result=run(page,ctx,origin,path,i,j,out);assert not foreign and not errors and not failed,(foreign,errors,failed)
                    except Exception as e:
                        result={"pass":code,"journey":KINDS[j],"viewport":[w,h],"route":path,"result":"fail","error":str(e)[:650],"http_errors":failed}
                    finally:ctx.close()
                    results.append(result);print(code,result["result"],flush=True)
        finally:b.close()
        edge=b.version
    receipt={"browser":edge,"assertion":"isolated real browser, local synthetic actions only","index_sha256":sha256((dist/"index.html").read_bytes()).hexdigest(),"mount_checks":mounts,"results":results,"totals":dict(Counter(x["result"] for x in results))}
    (out/"polish-results.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if any(x["result"]!="pass" for x in results):raise SystemExit(1)
if __name__=="__main__":main()
