"""Compare identical Inkfold UI startup conditions on two local static builds."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import gzip
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from statistics import median
from threading import Thread
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import expect,sync_playwright

PREFIX = "/exhibit/inkfold/"
TYPES = {".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}
READY = """(() => {
  const o = new MutationObserver(() => {
    const press=document.getElementById('press');
    if (!press || press.disabled || !document.querySelector('#plates button')) return;
    window.__inkfoldFirstInputTime=performance.now();
    o.disconnect();
  });
  o.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
})();"""


def read_files(path):
    if path.is_dir():
        raw={f.relative_to(path).as_posix():f.read_bytes() for f in path.rglob("*") if f.is_file()}
    else:
        with ZipFile(path) as z:raw={name:z.read(name) for name in z.namelist()}
    assert "index.html" in raw and any(name.endswith(".js") for name in raw)
    return raw


def measure_sizes(files):
    return {name:{"bytes":len(raw),"gzip9":len(gzip.compress(raw,compresslevel=9,mtime=0)),
                  "sha256":sha256(raw).hexdigest()} for name,raw in sorted(files.items())}


@contextmanager
def host(files):
    compact={name:gzip.compress(raw,compresslevel=9,mtime=0) for name,raw in files.items()}
    class Server(BaseHTTPRequestHandler):
        def do_GET(self):
            path=urlsplit(self.path).path
            if not path.startswith(PREFIX):
                self.send_error(404);return
            name=path[len(PREFIX):] or "index.html"
            if name not in files:
                self.send_error(404);return
            payload=compact[name]
            self.send_response(200)
            self.send_header("Content-Length",str(len(payload)))
            self.send_header("Content-Encoding","gzip")
            self.send_header("Content-Type",TYPES[Path(name).suffix])
            self.send_header("Cache-Control","no-store")
            self.end_headers();self.wfile.write(payload)
        def log_message(self,*_):pass
    with ThreadingHTTPServer(("127.0.0.1",0),Server) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:yield f"http://127.0.0.1:{server.server_port}"
        finally:server.shutdown();thread.join(5)


def sample(browser,origin,rate,measure_heap=False):
    outside=[];errors=[];bad_http=[]
    context=browser.new_context(viewport={"width":390,"height":840},service_workers="block",reduced_motion="reduce")
    try:
        def route(req):
            target=urlsplit(req.request.url)
            if f"{target.scheme}://{target.netloc}"!=origin:
                outside.append(req.request.url);req.abort()
            else:req.continue_()
        context.route("**/*",route)
        page=context.new_page()
        page.add_init_script(READY)
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("response",lambda r:bad_http.append(r.status) if r.status>=400 else None)
        cdp=context.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate",{"rate":rate})
        page.goto(origin+PREFIX,wait_until="load")
        page.wait_for_function("Number.isFinite(window.__inkfoldFirstInputTime)")
        timings=page.evaluate("""()=>({firstInputMs:window.__inkfoldFirstInputTime,
          js:performance.getEntriesByType('resource').filter(x=>new URL(x.name).pathname.endsWith('.js')).map(x=>({
           encoded:x.encodedBodySize,decoded:x.decodedBodySize
          }))})""")
        assert timings["js"] and not outside and not errors and not bad_http,(outside,errors,bad_http)
        assert page.locator("#press").is_enabled()
        if measure_heap:
            # Only after readiness, outside the first-input interval.
            cdp.send("Emulation.setCPUThrottlingRate",{"rate":1})
            cdp.send("HeapProfiler.collectGarbage")
            timings["jsHeapUsedBytes"]=cdp.send("Runtime.getHeapUsage")["usedSize"]
        return timings
    finally:context.close()


def upgrade_and_offline(browser,origin,candidate):
    records=json.loads((Path(__file__).resolve().parents[1]/"docs/campaign-manifest.json").read_text("utf-8"))
    chapters=list(dict.fromkeys(row["seriesId"] for row in records))
    context=browser.new_context(viewport={"width":390,"height":840},service_workers="block",reduced_motion="reduce")
    try:
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        def open_order(row):
            number=str(chapters.index(row["seriesId"])+1)
            page.locator("#album-series-number").fill(number)
            page.locator("#album-series-number").press("Enter")
            page.locator("#album-"+row["id"]).click()
            expect(page.locator("#title")).to_have_text(row["name"])
        def press(move):
            page.locator("#p-"+move["id"]).press("Enter")
            for _ in range(4):
                if f"», {move['turn']*90}°" in page.locator("#inspect").inner_text():break
                page.locator("#rotate").press("Enter")
            else:raise AssertionError("saved recipe cannot be continued")
            page.locator("#press").press("Enter")
        def save():
            return page.evaluate("['inkfold.v1.primary','inkfold.v1.backup'].map(x=>localStorage.getItem(x))")
        def local_only(req):
            url=urlsplit(req.request.url)
            if f"{url.scheme}://{url.netloc}"!=origin:req.abort()
            else:req.continue_()
        context.route("**/*",local_only)
        page.goto(origin+PREFIX)
        old=records[983]  # authored order 984 from the actual pre-optimization build
        open_order(old)
        recipe=old["verifiedRecipe"]
        assert len(recipe)>=2
        press(recipe[0])
        page.locator("#pattern").click()
        before=save()
        assert before[0]
        def replace_build(req):
            url=urlsplit(req.request.url)
            if f"{url.scheme}://{url.netloc}"!=origin or not url.path.startswith(PREFIX):
                req.abort();return
            name=url.path[len(PREFIX):] or "index.html"
            if name not in candidate:req.fulfill(status=404,body="not found");return
            req.fulfill(body=candidate[name],content_type=TYPES[Path(name).suffix],
                        headers={"Cache-Control":"no-store"})
        context.route("**/*",replace_build)
        page.reload()
        expect(page.locator("#title")).to_have_text(old["name"])
        expect(page.locator("#pattern")).to_have_attribute("aria-pressed","false")
        assert save()==before
        context.set_offline(True)
        requests=[]
        page.on("request",lambda r:requests.append(r.url))
        for move in recipe[1:]:press(move)
        expect(page.locator("#press")).to_be_disabled()
        last=records[-1];open_order(last)
        for move in last["verifiedRecipe"]:press(move)
        expect(page.locator("#press")).to_be_disabled()
        expect(page.locator("#next")).to_be_hidden()
        assert not errors and not requests
        return {"baseline_partial_order":old["id"],"after_reload_save_slots_byte_identical":True,
                "finished_offline_after_load":[old["id"],last["id"]],"additional_offline_requests":len(requests)}
    finally:context.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline",type=Path,required=True)
    parser.add_argument("--candidate",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    parser.add_argument("--pairs",type=int,default=10)
    parser.add_argument("--cpu",type=float,default=4)
    parser.add_argument("--chromium",type=Path,help="Use this Chromium executable instead of Edge.")
    parser.add_argument("--heap",action="store_true",help="Also record V8 used heap after GC, after each startup.")
    args=parser.parse_args()
    assert 3<=args.pairs<=30 and 1<=args.cpu<=10
    buildings={label:read_files(getattr(args,label)) for label in ("baseline","candidate")}
    summaries={label:measure_sizes(files) for label,files in buildings.items()}
    with host(buildings['baseline']) as before,host(buildings['candidate']) as after,sync_playwright() as p:
        origins={"baseline":before,"candidate":after}
        binary={"executable_path":str(args.chromium)} if args.chromium else {"channel":"msedge"}
        browser=p.chromium.launch(**binary,headless=True,args=[
            "--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run",
            "--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
        observed={"baseline":[],"candidate":[]}
        try:
            # Discard one warm-up per build. Each measured pair alternates first build.
            for label in origins:sample(browser,origins[label],args.cpu,args.heap)
            for index in range(args.pairs):
                order=("baseline","candidate") if index%2==0 else ("candidate","baseline")
                for label in order:
                    observed[label].append(sample(browser,origins[label],args.cpu,args.heap))
            receipt={"browser":browser.version,"cpu_rate":args.cpu,"pair_count":args.pairs,
                     "scope":("Chromium" if args.chromium else "Edge")+" on one machine, loopback gzip, fresh guest contexts; no physical-device or WAN conclusions",
                     "first_input_definition":"navigation start to first MutationObserver callback that sees an app plate and enabled Press; not click-response or paint latency",
                     "first_input_samples":observed,
                     "first_input_median_ms":{label:median(x["firstInputMs"] for x in runs) for label,runs in observed.items()},
                     "assets":summaries,
                     "upgrade_and_offline":upgrade_and_offline(browser,before,buildings["candidate"])}
            if args.heap:
                receipt["js_heap_used_median_bytes"]={label:median(x["jsHeapUsedBytes"] for x in runs) for label,runs in observed.items()}
        finally:browser.close()
    args.report.write_text(json.dumps(receipt,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(receipt["first_input_median_ms"],sort_keys=True))

if __name__=="__main__":main()
