"""Draws a 1200x630 share image per tool (public/og/<slug>.png) for WhatsApp, Facebook and X link previews.
Run after adding a tool: python3 scripts/og.py   (needs: pip install playwright && playwright install chromium)
Uses each tool's theme colour, icon and headline from seo.py, in the site's own fonts."""
import html, pathlib, re, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import importlib.util
spec = importlib.util.spec_from_file_location("seo_data", ROOT / "scripts" / "seo.py")
src = (ROOT / "scripts" / "seo.py").read_text()
TOOLS = eval(src[src.index("TOOLS = [") + 8 : src.index("\n]\n", src.index("TOOLS = [")) + 2])  # data only, no side effects

FONTS = ROOT / "node_modules"
SERIF = (FONTS / "@fontsource/young-serif/files/young-serif-latin-400-normal.woff2").as_uri()
SANS = (FONTS / "@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2").as_uri()

def colour(slug):
    m = re.search(r'theme-color" content="([^"]+)', (ROOT / slug / "index.html").read_text())
    return m.group(1) if m else "#14233a"

def icon(slug):
    m = re.search(r'rel="icon"[^>]*href="/([^"]+)"', (ROOT / slug / "index.html").read_text())
    return (ROOT / "public" / m.group(1)).read_text()

TALLY = '<svg viewBox="0 0 64 40" width="64" height="40"><g stroke="#f7f1e3" stroke-width="5" stroke-linecap="round"><path d="M8 4v32M20 4v32M32 4v32M44 4v32"/></g><path d="M4 30 60 10" stroke="#f2c94c" stroke-width="5" stroke-linecap="round"/></svg>'

def page(name, headline, bg, svg):
    return f"""<!doctype html><html><head><style>
@font-face {{ font-family: Serif; src: url({SERIF}); }}
@font-face {{ font-family: Sans; src: url({SANS}); font-weight: 100 900; }}
* {{ margin: 0; box-sizing: border-box; }}
body {{ width: 1200px; height: 630px; background: {bg}; color: #f7f1e3; font-family: Sans; position: relative; overflow: hidden; }}
.brand {{ position: absolute; top: 64px; left: 80px; display: flex; align-items: center; gap: 18px; font-family: Serif; font-size: 34px; }}
.tool {{ position: absolute; top: 178px; left: 80px; font-size: 34px; font-weight: 650; color: #f2c94c; }}
h1 {{ position: absolute; top: 232px; left: 80px; width: 720px; font-family: Serif; font-weight: 400; font-size: 70px; line-height: 1.08; letter-spacing: -0.5px; }}
.foot {{ position: absolute; bottom: 60px; left: 80px; font-size: 30px; color: rgba(247,241,227,.82); }}
.foot b {{ color: #f7f1e3; font-weight: 650; }}
.icon {{ position: absolute; right: 80px; top: 50%; transform: translateY(-50%); width: 300px; height: 300px; border-radius: 66px; box-shadow: 0 0 0 10px rgba(255,255,255,.14); overflow: hidden; }}
.icon svg {{ width: 100%; height: 100%; display: block; }}
</style></head><body>
<div class="brand">{TALLY}<span>Tab &amp; Tally</span></div>
<p class="tool">{html.escape(name)}</p>
<h1>{html.escape(headline)}</h1>
<p class="foot"><b>Free, no sign-up.</b> tabandtally.co.uk</p>
<div class="icon">{svg}</div>
</body></html>"""

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 1200, "height": 630})
    for t in TOOLS:
        slug, name, headline = t[0], t[1], t[4]
        pg.set_content(page(name, headline, colour(slug), icon(slug)))
        pg.evaluate("document.fonts.ready")
        pg.wait_for_timeout(150)
        pg.screenshot(path=str(ROOT / "public" / "og" / f"{slug}.png"))
        print("drew", slug)
    br.close()
