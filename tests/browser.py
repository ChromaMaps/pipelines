"""Browser checks. Needs Python Playwright and Chrome, and a clone of ChromaMaps/terraform beside this folder."""
import asyncio, os, subprocess, sys, pathlib
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent.parent; URL = "http://127.0.0.1:8123/pipelines/index.html"
SHOTS = os.environ.get("SHOTS")
bad = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name, info); ok or bad.append(name)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width": 1400, "height": 900}); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        ready = "typeof IDX!=='undefined' && IDX && IDX.G && document.getElementById('loader').style.display==='none'"
        # the data is unreachable, then comes back
        await ctx.route("**/pipelines.json", lambda r: r.abort()); await pg.goto(URL); await pg.wait_for_selector("#retry", timeout=60000)
        check("offline shows a retry", True); await ctx.unroute("**/pipelines.json"); await pg.click("#retry")
        await pg.wait_for_function(ready, timeout=120000); first = await pg.evaluate("diag.bytes")
        check("loads from the host with no file picker", await pg.evaluate("IDX.seg.lic.length") == 323600, f"{first/1e6:.1f} MB")
        await pg.evaluate("setBasemap('none')")
        await pg.fill("#q", "54419"); await pg.wait_for_timeout(500); check("licence search", "54419" in await pg.inner_text("#results"))
        await pg.fill("#q", "16-33-044-24W4"); await pg.wait_for_timeout(500); check("land location search", "Land location" in (await pg.text_content("#results")))
        await pg.fill("#q", "")
        await pg.fill("#opf", "pembina"); await pg.wait_for_timeout(300); await pg.keyboard.press("Enter"); check("operator filter", await pg.evaluate("fState.co.length>0")); await pg.evaluate("setOpFilter(null)")
        r = await pg.evaluate("""(async()=>{ traceOpts={...TRACE_DEF,gap:1000}; const t=performance.now(); await buildEnds(); const ms=performance.now()-t; await showRun(IDX.keyIdx.get('54419-28')); return ms; })()""")
        await pg.wait_for_function("KP&&KP.total", timeout=60000)
        km = await pg.evaluate("KP.total/1000"); check("trace, bridge and KP", abs(km - 528.3) < 0.2, f"{km:.1f} km, bridging ready in {r:.0f} ms")
        n = await pg.evaluate("map.querySourceFeatures('pl',{sourceLayer:'pipelines'}).length"); check("pipeline tiles drawn", n > 0, n)
        if SHOTS: await pg.wait_for_timeout(1500); await pg.screenshot(path=SHOTS + "/trace.png")
        await pg.reload(); await pg.wait_for_function(ready, timeout=120000); second = await pg.evaluate("diag.bytes")
        check("second visit uses the saved index", second < first / 5, f"{second/1e6:.2f} MB")
        if SHOTS: await pg.wait_for_timeout(1500); await pg.screenshot(path=SHOTS + "/home.png")
        # clicking while search is still loading must not fail
        await pg.evaluate("indexedDB.deleteDatabase('pipelines')")
        ph = await (await b.new_context(viewport={"width": 390, "height": 800}, is_mobile=True, has_touch=True)).new_page(); ph.on("pageerror", lambda e: errs.append("phone: " + str(e)))
        await ph.goto(URL); await ph.wait_for_timeout(300); await ph.fill("#q", "pembina"); await ph.wait_for_function(ready, timeout=120000); await ph.wait_for_timeout(300)
        check("search typed while loading completes", "Pembina" in await ph.inner_text("#results"))
        if SHOTS: await ph.screenshot(path=SHOTS + "/phone.png")
        check("no page errors", not errs, errs[:3]); await b.close()
srv = subprocess.Popen([sys.executable, str(HERE / "serve.py"), "8123"], cwd=ROOT)
try: asyncio.run(main())
finally: srv.terminate()
sys.exit(1 if bad else 0)
