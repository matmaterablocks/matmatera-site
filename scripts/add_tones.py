#!/usr/bin/env python3
"""Give every artwork <img> on the site its painting's own dominant colour.

While a picture is still loading (slow connections), its space on the page is
filled with a flat block of that colour, so the grid reads as a set of colour
studies of the real works instead of empty white boxes. The colour is stored as
a CSS variable (--c) next to the existing --w in each img's style attribute.

Safe to run any number of times: images that already have --c are skipped
unless --force is given. Runs in the Drive publish workflow after make_thumbs.py.
"""
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / "index.html", ROOT / "info.html"]
IMG = re.compile(r'<img\b[^>]*>')
SRC = re.compile(r'\bsrc="([^"]+)"')
STYLE = re.compile(r'style="([^"]*--w:[^"]*)"')


def tone(path: Path) -> str:
    """The painting's dominant colour: the largest of five colour clusters.

    A straight average of every pixel drifts to grey (or to an odd in-between hue,
    like purple from red cloth on a blue wall), so we take the biggest real colour.
    """
    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((96, 96))
        q = im.quantize(5, method=Image.Quantize.MEDIANCUT)
        pal = q.getpalette()
        _, i = max(q.getcolors())
        r, g, b = pal[i * 3:i * 3 + 3]
    return f"#{r:02x}{g:02x}{b:02x}"


def rewrite(page: Path, force: bool) -> int:
    if not page.exists():
        return 0
    html = page.read_text(encoding="utf-8")
    changed = 0

    def fix(m):
        nonlocal changed
        tag = m.group(0)
        s, st = SRC.search(tag), STYLE.search(tag)
        if not s or not st:
            return tag
        style = st.group(1)
        if "--c:" in style and not force:
            return tag
        img = ROOT / s.group(1)
        if not img.exists():
            return tag
        style = re.sub(r';?\s*--c:[^;]*', '', style)
        new = tag.replace(st.group(0), f'style="{style};--c:{tone(img)}"', 1)
        changed += new != tag
        return new

    html = IMG.sub(fix, html)
    if changed:
        page.write_text(html, encoding="utf-8")
    return changed


if __name__ == "__main__":
    force = "--force" in sys.argv
    for p in PAGES:
        n = rewrite(p, force)
        print(f"{p.name}: {n} image tone(s) added")
