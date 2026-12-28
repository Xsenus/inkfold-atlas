
"""Victory focus and persisted-state regression on the local, built Inkfold preview."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
assert (root / "dist/index.html").is_file(), "Run npm run build first"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Quiet, directory=str(root / "dist"))
)
url = f"http://127.0.0.1:{server.server_port}/"
Thread(target=server.serve_forever, daemon=True).start()

scroll_probe = """
(() => {
    window.nextScrolls = [];
    window.nextFocus = null;
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...args) {
        if (this.id === 'next') {
            const {top,bottom} = this.getBoundingClientRect();
            window.nextFocus = {top,bottom,scroll: scrollY,x: scrollX};
        }
        return focus.apply(this, args);
    };
    const by = window.scrollBy;
    window.scrollBy = function (...args) {
        if (document.activeElement.id === 'next') window.nextScrolls.push({by: args[0]});
        return by.apply(this, args);
    };
    const intoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args) {
        if (this.id === 'next') window.nextScrolls.push({intoView: args[0]});
        return intoView.apply(this, args);
    };
})();
"""

try:
    with sync_playwright() as p:
        channel = os.environ.get("SMOKE_CHANNEL", "msedge")
        browser = p.chromium.launch(channel=None if channel == "bundled" else channel, headless=True)
        absolute_bottom = None
        for width, height, motion, mode in (
            (390, 844, "reduce", "keys"),
            (390, 844, "reduce", "edge-only"),
            (390, 844, "reduce", "already-visible"),
            (390, 844, "reduce", "above"),
            (320, 568, "no-preference", "keys"),
            (390, 844, "reduce", "touch"),
            (320, 568, "no-preference", "touch"),
            (1440, 900, "reduce", "keys"),
        ):
            page = browser.new_page(
                viewport={"width": width, "height": height},
                reduced_motion=motion, has_touch=mode == "touch",
                is_mobile=mode == "touch", device_scale_factor=2 if mode == "touch" else 1,
            )
            page.add_init_script(scroll_probe)
            page.goto(url)
            next_order = page.locator("#next")
            assert page.evaluate("window.nextScrolls") == []
            for shortcut in ("#workspace", "#album-title"):
                page.keyboard.press("Tab")
                assert page.evaluate("document.activeElement.getAttribute('href')") == shortcut
            for control in (
                "pattern", "sound", "mix-open", "orders-open", "routes-open",
                "studio-open", "folio-open", "glass-open", "binding-open",
                *(["desk-jump"] if width<=760 else []),
                "lens-open", "light-switch", "roll-handle", "p-stamp", "press",
            ):
                page.keyboard.press("Tab")
                actual = page.evaluate("document.activeElement.id")
                assert actual == control, (width, mode, control, actual)
                assert page.evaluate("document.activeElement.matches(':focus-visible')"), (width, mode, control)
            if mode in ("edge-only", "already-visible", "above"):
                assert absolute_bottom is not None
                # Test a clipped ring, enough space with no scroll, and the opposite direction.
                if mode == "above":
                    # Give this synthetic signed-delta case more room below the real archive.
                    page.locator("footer").evaluate("el => { el.style.minHeight = '600px'; }")
                initial_gap = {"edge-only": 2, "already-visible": 28, "above": height - 40}[mode]
                page.evaluate("y => scrollTo(0, y)", absolute_bottom - height + initial_gap)
            elif width == 320 or mode == "touch":
                # Keep the press inside the viewport to avoid a Playwright-generated scroll.
                page.locator("#press").evaluate(
                    "el => scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 12)"
                )
            if mode == "touch":
                page.locator("#press").tap()
            else:
                page.keyboard.press("Enter")
            assert page.evaluate("document.activeElement.id") == "next"
            assert mode == "touch" or next_order.evaluate("el => el.matches(':focus-visible')")
            before = page.evaluate("window.nextFocus")
            if width == 390 and mode == "keys":
                absolute_bottom = before["bottom"] + before["scroll"]
            if mode == "edge-only":
                assert 0 < height - before["bottom"] < 6, before
            elif mode == "already-visible":
                assert height - before["bottom"] >= 16, before
            elif mode == "above":
                assert before["top"] < 0, before
            ring_gaps = next_order.evaluate("""el => {
                const {top, bottom} = el.getBoundingClientRect();
                const {outlineWidth, outlineOffset, outlineStyle} = getComputedStyle(el);
                const ring = outlineStyle === 'none' ? 0 : parseFloat(outlineWidth) + parseFloat(outlineOffset);
                const y = visualViewport?.offsetTop ?? 0;
                const h = visualViewport?.height ?? document.documentElement.clientHeight;
                const page = document.scrollingElement;
                const below = page.scrollHeight - page.clientHeight - scrollY;
                return {top: y, height: h, topGap: top - y - ring, bottomGap: y + h - bottom - ring,
                        x: scrollX, scroll: scrollY, below};
            }""")
            calls = page.evaluate("window.nextScrolls")
            assert min(ring_gaps["topGap"], ring_gaps["bottomGap"]) >= 8, (
                width, mode, before, ring_gaps, calls
            )
            assert ring_gaps["x"] == before["x"]
            if width == 320:
                # Check whether the real document can reveal the full outline before the scroll clamp.
                assert ring_gaps["bottomGap"] + ring_gaps["below"] >= 8, ring_gaps
            if width == 1440 or mode == "already-visible":
                assert not calls and ring_gaps["scroll"] == before["scroll"], (mode, calls)
            else:
                assert len(calls) == 1 and set(calls[0]) == {"by"}, calls
                move = calls[0]["by"]
                assert set(move) == {"top", "behavior"} and move["behavior"] == "instant", move
                assert move["top"] != 0 and (move["top"] < 0) == (mode == "above"), move
                assert abs(ring_gaps["scroll"] - before["scroll"] - move["top"]) <= 1, (
                    mode, before, ring_gaps, move
                )
            assert page.locator("#album-IA-0001").inner_text().startswith("✓")

            page.keyboard.press("Enter")
            assert page.locator("#title").inner_text() == "Башня на площади"
            assert page.evaluate("document.activeElement.id") == "title"
            page.locator("#press").press("Enter")  # Start with the preselected square.
            assert page.evaluate("document.activeElement.id") == "p-tower"
            assert page.locator("#counter").inner_text().startswith("Слои: 1 из ")
            assert page.evaluate("window.nextScrolls") == calls
            page.locator("#p-tower").press("Enter")
            page.locator("#press").press("Enter")  # This intentionally reverses the order.
            assert page.evaluate("document.activeElement.id") == "undo"
            page.locator("#hint").press("Enter")
            assert page.evaluate("document.activeElement.id") == "hint"
            assert "В образце: кирпичный круг." in page.locator("#live").inner_text()
            assert page.evaluate("window.nextScrolls") == calls
            page.locator("#undo").press("Enter")
            assert page.evaluate("document.activeElement.id") == "press"
            assert page.evaluate("window.nextScrolls") == calls

            page.reload()
            assert page.evaluate("window.nextScrolls") == []
            assert page.locator("#title").inner_text() == "Башня на площади"
            assert page.locator("#counter").inner_text().startswith("Слои: 1 из ")
            assert page.locator("#album-IA-0001").inner_text().startswith("✓")
            assert page.evaluate(
                "JSON.parse(localStorage.getItem('inkfold.v1.primary')).schema"
            ) == 2
            gap = min(ring_gaps["topGap"], ring_gaps["bottomGap"])
            delta = ring_gaps["scroll"] - before["scroll"]
            remaining = ring_gaps["below"]
            print(f"{width}x{height} {motion} {mode}: min gap {gap:.2f}px; scroll {delta:+.0f}px; {remaining:.0f}px to page end")
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
