#!/usr/bin/env python3
"""Sets each sitemap <lastmod> to the date of the last commit that changed that page.
Run `python3 scripts/sitemap.py` (CI runs it before building, with full git history).
Uncommitted changes to a page count as today."""
import datetime, pathlib, re, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITEMAP = ROOT / "public" / "sitemap.xml"

def page_file(url: str) -> pathlib.Path:
    path = re.sub(r"^https://[^/]+/", "", url).strip("/")
    return ROOT / path / "index.html" if path else ROOT / "index.html"

def last_changed(f: pathlib.Path) -> str | None:
    rel = str(f.relative_to(ROOT))
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--", rel], cwd=ROOT).returncode:
        return datetime.date.today().isoformat()
    out = subprocess.run(["git", "log", "-1", "--format=%cs", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return out or None

def fix(m: re.Match) -> str:
    url, old = m.group(1), m.group(2)
    f = page_file(url)
    if not f.is_file():
        raise SystemExit(f"sitemap lists {url} but {f.relative_to(ROOT)} is missing")
    return f"<loc>{url}</loc><lastmod>{last_changed(f) or old}</lastmod>"

text = SITEMAP.read_text()
new = re.sub(r"<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>", fix, text)
SITEMAP.write_text(new)
print("sitemap dates updated" if new != text else "sitemap dates unchanged")
