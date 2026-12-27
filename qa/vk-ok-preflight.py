"""Run separate VK/OK loopback preflights with ordinary, unchanged Inkfold assets."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from hashlib import sha256
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

FIXTURE = Path(__file__).with_name("fixtures") / "vk-ok-bridge-preflight.js"
MOUNT = "/game/"
SAVE_KEY = "inkfold.v1.primary"
MIME = {".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}
TARGETS = ("vk","ok")
IDS = {"vk":"vk-frame","ok":"ok-frame"}
HIDE = "VKWebAppViewHide"
RESTORE = "VKWebAppViewRestore"


@contextmanager
def serve(lookup, frame_shell=False):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if frame_shell and path=="/favicon.svg":
                payload=b'<svg xmlns="http://www.w3.org/2000/svg"/>'
                self.send_response(200);self.send_header("Content-Type","image/svg+xml")
                self.send_header("Content-Length",str(len(payload)));self.end_headers();self.wfile.write(payload);return
            if frame_shell and path=="/":
                rel="index.html"
            elif not frame_shell and path.startswith(MOUNT):
                rel=path[len(MOUNT):] or "index.html"
            else:
                self.send_error(404);return
            raw=lookup.get(rel)
            if raw is None:
                self.send_error(404);return
            self.send_response(200)
            self.send_header("Content-Type",MIME[Path(rel).suffix])
            self.send_header("Content-Length",str(len(raw)))
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Security-Policy",
               "default-src 'self'; connect-src 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; frame-src http://127.0.0.1:*")
            self.end_headers();self.wfile.write(raw)
        def log_message(self,*_):pass
    with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:yield f"http://127.0.0.1:{server.server_port}"
        finally:server.shutdown();thread.join(5)


def page_html(game):
    markup=['<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="/favicon.svg"><title>Local test shell</title></head><body style="margin:0">']
    for channel in TARGETS:
        hint="?vk_client=ok" if channel=="ok" else ""
        markup.append(f'<iframe id="{IDS[channel]}" src="{escape(game[channel]+MOUNT+hint)}" title="{channel} fixture" style="width:100%;height:90vh;border:0"></iframe>')
    return {"index.html":("".join(markup)+"</body></html>").encode()}


def blocked(frame):
    expect(frame.locator("main")).to_have_attribute("inert","")


def unlocked(frame):
    expect(frame.locator("main")).not_to_have_attribute("inert","")


def await_phase(frame, phase):
    frame.wait_for_function("phase => window.__inkfoldFrameProbe?.outcome() === phase",arg=phase)


def resolve(frame):
    frame.evaluate("window.__inkfoldFrameProbe.resolve()")
    await_phase(frame,"ready")
    unlocked(frame)


def browser_hidden(frame, value):
    frame.evaluate("(v)=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}",value)


def action(frame, name):
    frame.evaluate("(name)=>window.__inkfoldFrameProbe.event(name)",name)


def probe(frame):
    return frame.evaluate("(()=>{const p=window.__inkfoldFrameProbe;return{channel:p.channel,hostHint:p.hostHint,calls:p.calls,subscribers:p.count(),phase:p.outcome()}})()")


def save(frame):
    return frame.evaluate("key=>localStorage.getItem(key)",SAVE_KEY)


def local_move(frame):
    frame.locator("#press").press("Enter")
    expect(frame.locator("#press")).to_be_disabled()
    assert save(frame)


def assert_no_move(frame):
    before=save(frame)
    frame.locator("#press").dispatch_event("click")
    assert save(frame)==before


def framing_and_visibility(frame, profile):
    await_phase(frame,"waiting")
    blocked(frame);assert_no_move(frame);assert save(frame) is None
    resolve(frame);expect(frame.locator("#press")).to_be_enabled()
    action(frame,HIDE)
    if profile=="native-shape":
        blocked(frame);action(frame,HIDE);assert_no_move(frame)
        browser_hidden(frame,True);action(frame,RESTORE);blocked(frame)
        browser_hidden(frame,False);unlocked(frame)
    else:
        unlocked(frame)  # do not rely on these native-only Bridge names on desktop
        browser_hidden(frame,True);blocked(frame);assert_no_move(frame)
        browser_hidden(frame,False);unlocked(frame)
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
    blocked(frame)
    assert probe(frame)["phase"]=="ready" and probe(frame)["subscribers"]==1
    frame.evaluate("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
    unlocked(frame)
    assert frame.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    state=probe(frame)
    assert state["calls"]==["VKWebAppInit"] and state["subscribers"]==1 and state["phase"]=="ready"
    return state


def fail_paths(frames):
    await_phase(frames["vk"],"rejected")
    await_phase(frames["ok"],"timeout")
    outcomes={}
    for channel,frame in frames.items():
        blocked(frame);assert_no_move(frame);assert save(frame) is None
        frame.evaluate("window.__inkfoldFrameProbe.resolve()")
        action(frame,RESTORE);browser_hidden(frame,False)
        blocked(frame)
        info=probe(frame)
        assert info["calls"]==["VKWebAppInit"] and info["subscribers"]==0
        outcomes[channel]=info
    return outcomes


def isolated_reload_and_hint(frames, games):
    vk,ok=frames["vk"],frames["ok"]
    resolve(vk);resolve(ok);local_move(vk)
    before=save(vk)
    assert save(ok) is None
    # A copied OK query hint must not switch the declared channel or its isolated fixture origin.
    vk.goto(games["vk"]+MOUNT+"?vk_client=ok")
    resolve(vk);state=probe(vk)
    assert [state["channel"],state["hostHint"]]==["vk","ok"]
    assert save(vk)==before
    expect(vk.locator("#press")).to_be_disabled()
    assert save(ok) is None
    ok.locator("#pattern").click()
    ok_before=save(ok)
    assert ok_before and ok_before!=before and save(vk)==before
    ok.goto(ok.url);resolve(ok)
    assert save(ok)==ok_before and save(vk)==before
    expect(ok.locator("#press")).to_be_enabled()
    ok.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}))")
    blocked(ok);action(ok,RESTORE);blocked(ok)
    outcome=probe(ok)
    assert outcome["subscribers"]==0 and outcome["phase"]=="disposed"
    return {"vk":state,"ok":outcome,"separate_origin_save":True}


def late_init_after_dispose(frames):
    outcomes={}
    for name,frame in frames.items():
        await_phase(frame,"waiting")
        assert probe(frame)["calls"]==["VKWebAppInit"]
        frame.evaluate("""async () => {
          dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));
          window.__inkfoldFrameProbe.resolve();
          await Promise.resolve();await Promise.resolve();
          dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
        }""")
        action(frame,RESTORE);browser_hidden(frame,False)
        blocked(frame);assert_no_move(frame);assert save(frame) is None
        result=probe(frame)
        assert result["phase"]=="disposed" and result["subscribers"]==0 and result["calls"]==["VKWebAppInit"]
        outcomes[name]=result
    return outcomes


def execute(browser, shell, games, profile, scenario):
    status={name:("reject" if name=="vk" else "timeout") if scenario=="failure" else "hold" for name in TARGETS}
    setup={origin:{"channel":name,"nativeEvents":profile=="native-shape","initMode":status[name]} for name,origin in games.items()}
    viewport = {"width":390,"height":840} if profile=="native-shape" else {"width":1280,"height":820}
    ctx=browser.new_context(viewport=viewport,has_touch=profile=="native-shape",service_workers="block",reduced_motion="reduce")
    try:
        ctx.add_init_script("window.__inkfoldPreflightConfig="+json.dumps(setup)+";\n"+FIXTURE.read_text("utf-8"))
        allowed={shell,*games.values()};outside=[];http=[];js=[]
        def route(r):
            url=urlsplit(r.request.url)
            if f"{url.scheme}://{url.netloc}" not in allowed:
                outside.append(url.netloc);r.abort()
            else:r.continue_()
        ctx.route("**/*",route)
        page=ctx.new_page()
        page.set_default_timeout(4300)
        page.on("pageerror",lambda error:js.append(str(error)))
        page.on("response",lambda response:http.append(response.status) if response.status>=400 else None)
        page.goto(shell+"/")
        frames={name:page.locator("#"+IDS[name]).element_handle().content_frame() for name in TARGETS}
        assert all(frame is not None for frame in frames.values())
        for name,frame in frames.items():
            assert frame.url.startswith(games[name]+MOUNT)
        if scenario=="lifecycle":
            result={name:framing_and_visibility(frame,profile) for name,frame in frames.items()}
        elif scenario=="failure":
            result=fail_paths(frames)
        elif scenario=="late-init-after-dispose":
            result=late_init_after_dispose(frames)
        else:
            result=isolated_reload_and_hint(frames,games)
        assert not outside and not http and not js,(outside,http,js)
        return result
    finally:
        ctx.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    parser.add_argument("--channel",choices=("msedge","chromium"),default="msedge")
    args=parser.parse_args()
    files={p.relative_to(args.dist).as_posix():p.read_bytes() for p in args.dist.rglob("*") if p.is_file()}
    assert set(files)=={"index.html","favicon.svg",*[n for n in files if n.startswith("assets/") and n.endswith((".js",".css"))]}
    assert "iframe" not in files["index.html"].decode("utf-8") and all(b"VKWebAppInit" not in b for b in files.values())
    hashes={f:sha256(data).hexdigest() for f,data in sorted(files.items())}
    with serve(files) as vk,serve(files) as ok:
        games={"vk":vk,"ok":ok}
        assert len(set(games.values()))==2
        with serve(page_html(games),frame_shell=True) as shell,sync_playwright() as p:
            browser=p.chromium.launch(channel=args.channel,headless=True,args=[
                "--mute-audio","--disable-background-networking","--disable-component-update","--disable-sync",
                "--no-first-run","--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
            results=[]
            try:
                for profile,scenario in [("desktop-web","lifecycle"),("native-shape","lifecycle"),
                                         ("native-shape","failure"),("desktop-web","persistence"),
                                         ("native-shape","late-init-after-dispose")]:
                    try:
                        outcomes=execute(browser,shell,games,profile,scenario)
                        result={"profile":profile,"scenario":scenario,"result":"pass","channels":outcomes}
                    except Exception as error:
                        result={"profile":profile,"scenario":scenario,"result":"fail","error":str(error)[:850]}
                    results.append(result);print(profile,scenario,result["result"],flush=True)
                report={"browser":browser.version,"browser_channel":args.channel,"distribution_sha256":hashes,"results":results,
                        "scope":"loopback-only inert fixture; no actual VK or OK SDK, identity, or native client",
                        "note":"each channel uses its own origin. Browser visibility and Bridge mobile events are synthetic."}
            finally:browser.close()
    args.report.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if any(result["result"]!="pass" for result in results):raise SystemExit(1)

if __name__=="__main__":main()
