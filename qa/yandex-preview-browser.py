"""Exercise the built Yandex preview using only an injected loopback SDK fixture."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ENTRY = "/test-portal/"
FIXTURE = Path(__file__).with_name("fixtures") / "yandex-preview-mock.js"
MIMES = {".html":"text/html; charset=utf-8", ".js":"text/javascript", ".svg":"image/svg+xml", ".css":"text/css"}
KEY = "inkfold.v1.primary"
PAUSE = "game_api_pause"
RESUME = "game_api_resume"

@contextmanager
def host(files):
    class Server(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if path=="/frame":
                payload = b'<meta charset="utf-8"><iframe id="game" src="/test-portal/" width="390" height="810"></iframe>'
                mime = MIMES[".html"]
            elif path.startswith(ENTRY):
                name=path[len(ENTRY):] or "index.html"
                payload=files.get(name)
                mime=MIMES.get(Path(name).suffix,"application/octet-stream")
                if payload is None:
                    self.send_error(404)
                    return
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type",mime)
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        def log_message(self,*_): pass
    with ThreadingHTTPServer(("127.0.0.1",0),Server) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try: yield f"http://127.0.0.1:{server.server_port}"
        finally: server.shutdown();thread.join(5)


def state(frame):
    return frame.evaluate("window.__probe12?.calls.slice()")


def expect_last(frame, event):
    frame.wait_for_function("event=>window.__probe12?.calls.at(-1)===event",arg=event)


def emit(frame, event):
    frame.evaluate("event=>window.__probe12.emit(event)", event)


def hidden(frame, value):
    frame.evaluate("(hidden)=>{Object.defineProperty(document,'hidden',{value:hidden,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}",value)


def playable(frame):
    expect(frame.locator("main")).not_to_have_attribute("inert","")
    expect(frame.locator("#yandex-stage-status")).to_be_hidden()


def read_save(frame):
    return frame.evaluate("key=>localStorage.getItem(key)",KEY)


def disabled(frame):
    expect(frame.locator("main")).to_have_attribute("inert","")
    expect(frame.locator("#yandex-stage-status")).to_be_visible()


def run(browser, origin, mode, flow, language="ru"):
    context = browser.new_context(viewport={"width":430,"height":880},reduced_motion="reduce",service_workers="block")
    blocked=[]; errors=[]; http=[]; sdk_requests=[]
    config=json.dumps({"mode":mode,"language":language})
    fixture=f"window.__mockYandex={config};\n{FIXTURE.read_text('utf-8')}"
    def route_request(route):
        url=urlsplit(route.request.url)
        if f"{url.scheme}://{url.netloc}"!=origin:
            blocked.append(url.netloc);route.abort()
        elif url.path=="/sdk.js":
            sdk_requests.append(url.path)
            if mode=="missing":route.fulfill(status=404,body="missing")
            else:route.fulfill(body=fixture,content_type="text/javascript")
        else:route.continue_()
    context.route("**/*",route_request)
    page=context.new_page()
    page.set_default_timeout(4500)
    page.add_init_script("""window.__closed=0;const orig=window.AudioContext?.prototype.close;
      if(orig)window.AudioContext.prototype.close=function(...args){window.__closed++;return orig.apply(this,args)};""")
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.on("response",lambda response:http.append([response.status,urlsplit(response.url).path]) if response.status>=400 else None)
    try:
        page.goto(origin+"/frame")
        frame=next(f for f in page.frames if f.url==origin+ENTRY)
        flow(frame,page)
        assert not blocked and not errors,(blocked,errors)
        assert sdk_requests and set(sdk_requests)=={"/sdk.js"}
        expected=[[404,"/sdk.js"]] if mode=="missing" else []
        assert http==expected,http
        return {"scenario":flow.__name__,"result":"pass","sdk_requests":len(sdk_requests),
                "calls":state(frame),"expected_http_errors":expected}
    finally:context.close()


def controls_ready_and_pause(frame,_):
    expect_last(frame,"init");disabled(frame)
    old=read_save(frame)
    frame.locator("#press").dispatch_event("click")
    assert read_save(frame)==old
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start");playable(frame)
    assert state(frame)==["init","ready","start"]
    expect(frame.locator("#press")).to_be_enabled()
    frame.locator("#sound").click()
    expect(frame.locator("#sound")).to_have_attribute("aria-pressed","true")
    before=read_save(frame)
    emit(frame,PAUSE);emit(frame,PAUSE);disabled(frame)
    assert state(frame)==["init","ready","start","stop"]
    assert frame.evaluate("window.__closed")>=1
    frame.locator("#press").dispatch_event("click")
    frame.locator("#pattern").dispatch_event("click")
    assert read_save(frame)==before
    hidden(frame,True);emit(frame,RESUME);disabled(frame)
    hidden(frame,False);playable(frame)
    emit(frame,RESUME)
    assert state(frame)==["init","ready","start","stop","start"]
    assert read_save(frame)==before


def engraving_reload_and_pause(frame,page):
    expect_last(frame,"init")
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start")
    frame.locator("#folio-open").click()
    expect_last(frame,"stop")
    frame.locator("#engraving-12").click()
    expect_last(frame,"start")
    frame.locator("#shift-down-3").click()
    expect(frame.locator("#folio-moves")).to_have_text("Ходов 1")
    frame.goto(frame.url)
    expect_last(frame,"init");disabled(frame)
    expect(frame.locator("#folio")).to_be_hidden()
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start");playable(frame)
    expect(frame.locator("#folio-title")).to_be_focused()
    moves=frame.locator("#folio-moves")
    expect(moves).to_have_text("Ходов 1")
    assert state(frame)==["init","ready","start"]
    board=frame.locator("#artboard").bounding_box()
    x,y=board["x"]+30,board["y"]+30
    page.mouse.move(x,y);page.mouse.down()
    emit(frame,PAUSE);disabled(frame)
    expect(frame.locator("#folio")).to_have_attribute("inert","")
    emit(frame,RESUME);playable(frame)
    page.mouse.move(x+60,y);page.mouse.up()
    expect(moves).to_have_text("Ходов 1")
    page.mouse.move(x,y);page.mouse.down()
    page.mouse.move(x+60,y);page.mouse.up()
    expect(moves).to_have_text("Ходов 2")
    frame.locator("#folio-look").click()
    expect_last(frame,"stop")
    page.keyboard.press("Escape")
    expect_last(frame,"start")
    assert state(frame)==["init","ready","start","stop","start","stop","start"]


def binding_reload_and_pause(frame,page):
    expect_last(frame,"init")
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start")
    handle=frame.locator("#roll-handle")
    before=read_save(frame)
    handle.press("End")
    expect(handle).to_have_attribute("aria-valuenow","100")
    emit(frame,PAUSE)
    disabled(frame)
    expect(frame.locator(".roll-impression")).to_have_count(0)
    emit(frame,RESUME)
    playable(frame)
    expect(handle).to_be_focused()
    page.keyboard.press("Enter")
    assert read_save(frame)==before
    frame.locator("#binding-open").click()
    expect_last(frame,"stop")
    frame.locator("#binding-03").click()
    expect_last(frame,"start")
    frame.locator("#binding-hint").click()
    page.keyboard.press("Enter")
    moves=frame.locator("#binding-steps")
    expect(moves).to_have_text("Ходы 1")
    frame.goto(frame.url)
    expect_last(frame,"init")
    disabled(frame)
    expect(frame.locator("#binding")).to_be_hidden()
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start")
    expect(moves).to_have_text("Ходы 1")
    expect(frame.locator("#binding-name")).to_be_focused()
    frame.locator("#binding-hint").click()
    emit(frame,PAUSE)
    disabled(frame)
    expect(frame.locator("#binding")).to_have_attribute("inert","")
    frame.locator("#binding .guided").evaluate("b=>b.click()")
    expect(moves).to_have_text("Ходы 1")
    emit(frame,RESUME)
    playable(frame)
    expect(frame.locator("#binding .guided")).to_be_focused()
    page.keyboard.press("Enter")
    expect_last(frame,"stop")
    expect(frame.locator("#binding-next")).to_be_visible()
    frame.locator("#binding-undo").click()
    expect_last(frame,"start")
    assert state(frame)==["init","ready","start","stop","start","stop","start"]
    assert read_save(frame)==before


def glass_reload_and_pause(frame,page):
    expect_last(frame,"init")
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start")
    frame.locator("#glass-open").click()
    expect_last(frame,"stop")
    frame.locator("#rose-2").click()
    expect_last(frame,"start")
    frame.locator("#glass-left").click()
    moves=frame.locator("#glass-moves")
    expect(moves).to_have_text("Ходы 1 / минимум 2")
    frame.goto(frame.url)
    expect_last(frame,"init")
    disabled(frame)
    expect(frame.locator("#glass")).to_be_hidden()
    frame.evaluate("window.__probe12.finish()")
    expect_last(frame,"start")
    playable(frame)
    expect(frame.locator("#rose")).to_be_focused()
    expect(moves).to_have_text("Ходы 1 / минимум 2")
    frame.locator("#ring-2").click()
    emit(frame,PAUSE)
    disabled(frame)
    expect(frame.locator("#glass")).to_have_attribute("inert","")
    page.keyboard.press("ArrowRight")
    frame.locator("#glass-right").evaluate("b=>b.click()")
    expect(moves).to_have_text("Ходы 1 / минимум 2")
    emit(frame,RESUME)
    playable(frame)
    expect(frame.locator("#ring-2")).to_be_focused()
    page.keyboard.press("ArrowRight")
    expect_last(frame,"stop")
    expect(frame.locator("#glass-next")).to_be_visible()
    frame.locator("#glass-undo").click()
    expect_last(frame,"start")
    assert state(frame)==["init","ready","start","stop","start","stop","start"]


def solved_reload_and_replay(frame,page):
    expect_last(frame,"start")
    frame.locator("#press").press("Enter")
    expect_last(frame,"stop")
    done=read_save(frame)
    assert done and state(frame)==["init","ready","start","stop"]
    frame.locator("#compare").click()
    proof,close=frame.locator("#proof"),frame.locator("#close-proof")
    expect(close).to_be_focused()
    emit(frame,PAUSE);disabled(frame)
    expect(proof).to_have_attribute("inert","")
    close.dispatch_event("click")
    page.keyboard.press("Escape")
    expect(proof).to_be_visible()
    hidden(frame,True);emit(frame,RESUME)
    expect(proof).to_have_attribute("inert","")
    hidden(frame,False);playable(frame)
    expect(proof).not_to_have_attribute("inert","")
    expect(close).to_be_focused()
    close.click()
    expect(proof).to_be_hidden()
    assert read_save(frame)==done
    assert state(frame)==["init","ready","start","stop"]
    # Real iframe navigation preserves origin and reloads the same saved order.
    frame.goto(frame.url)
    expect_last(frame,"ready");playable(frame)
    assert state(frame)==["init","ready"]
    assert read_save(frame)==done
    expect(frame.locator("#press")).to_be_disabled()
    frame.locator("#undo").press("Enter");expect_last(frame,"start")
    expect(frame.locator("#press")).to_be_enabled()


def retained_page_transition(frame,_):
    expect_last(frame,"start");before=read_save(frame)
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
    expect_last(frame,"stop");disabled(frame)
    assert frame.evaluate("window.__probe12.count()")==2
    emit(frame,PAUSE)
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
    disabled(frame)
    emit(frame,RESUME);expect_last(frame,"start");playable(frame)
    assert read_save(frame)==before
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}))")
    disabled(frame)
    assert state(frame)==["init","ready","start","stop","start","stop","off:"+PAUSE,"off:"+RESUME]
    assert frame.evaluate("window.__probe12.count()")==0


def failed_connection(frame,_):
    expect(frame.locator("#yandex-stage-status")).to_contain_text("недоступна",timeout=9500)
    disabled(frame)
    expect(frame.locator("#yandex-stage-status a")).to_be_visible()
    assert frame.evaluate("document.querySelector('#yandex-stage-status a').href===location.href")
    frame.locator("#press").dispatch_event("click")
    assert not read_save(frame)
    assert "ready" not in (state(frame) or []) and "start" not in (state(frame) or [])
    if frame.evaluate("Boolean(window.__probe12)"):
        frame.evaluate("window.__probe12.finish()")
        assert frame.evaluate("window.__probe12.count()")==0
        disabled(frame)


def ambiguous_start_cleanup(frame,_):
    expect(frame.locator("#yandex-stage-status")).to_contain_text("недоступна")
    disabled(frame)
    expect(frame.locator("#yandex-stage-status a")).to_be_focused()
    before=state(frame)
    assert before==["init","ready","start","stop","off:"+PAUSE,"off:"+RESUME],before
    assert frame.evaluate("window.__probe12.count()")==0
    # The fixture can either honor the compensating stop or leave remote state unknown.
    active=frame.evaluate("window.__probe12.active()")
    assert active==frame.evaluate("window.__mockYandex.mode==='throw-start-stop'")
    emit(frame,PAUSE);emit(frame,RESUME);hidden(frame,True);hidden(frame,False)
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
    frame.locator("#press").dispatch_event("click")
    assert state(frame)==before and not read_save(frame)
    disabled(frame)


def russian_only_fallback(frame,_):
    expect_last(frame,"start")
    expect(frame.locator("html")).to_have_attribute("lang","ru")
    expect(frame.locator("#title")).to_have_text("Марка на угол")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    parser.add_argument("--channel",choices=("msedge","chromium"),default="msedge")
    args=parser.parse_args()
    files={p.relative_to(args.dist).as_posix():p.read_bytes() for p in args.dist.rglob("*") if p.is_file()}
    assert len(files)==4 and "index.html" in files and "sdk.js" not in files
    assert b"<main inert>" in files["index.html"]
    hashes={f:hashlib.sha256(data).hexdigest() for f,data in sorted(files.items())}
    with host(files) as origin,sync_playwright() as p:
        browser=p.chromium.launch(channel=args.channel,headless=True,args=[
          "--mute-audio","--disable-background-networking","--disable-component-update",
          "--disable-sync","--no-first-run","--no-proxy-server",
          "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
        try:
            cases=[("held",controls_ready_and_pause,"ru"),("ok",solved_reload_and_replay,"ru"),
                   ("held",binding_reload_and_pause,"ru"),
                   ("held",glass_reload_and_pause,"ru"),("held",engraving_reload_and_pause,"ru"),
                   ("ok",retained_page_transition,"ru"),("ok",russian_only_fallback,"en"),
                   ("reject",failed_connection,"ru"),("missing",failed_connection,"ru"),
                   ("malformed",failed_connection,"ru"),("timeout",failed_connection,"ru"),
                   ("throw-start",ambiguous_start_cleanup,"ru"),("throw-start-stop",ambiguous_start_cleanup,"ru")]
            results=[]
            for mode,flow,lang in cases:
                try:
                    result={"mock_mode":mode,**run(browser,origin,mode,flow,lang)}
                except Exception as error:
                    result={"mock_mode":mode,"scenario":flow.__name__,"result":"fail","error":str(error)[:900]}
                results.append(result)
                print(mode,flow.__name__,result["result"],flush=True)
            proof={"browser_channel":args.channel,"browser":browser.version,"distribution_sha256":hashes,"results":results,
                   "scope":"synthetic loopback iframe; no live Yandex session or SDK",
                   "note":"visibility and BFCache events are synthesized; iframe reload is real"}
        finally:browser.close()
    args.report.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if any(result["result"]!="pass" for result in results):raise SystemExit(1)
if __name__=="__main__":main()
