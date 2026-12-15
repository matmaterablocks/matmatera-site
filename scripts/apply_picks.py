#!/usr/bin/env python3
"""Copy Mat's picks from the "Artwork picking" page onto index.html.

Each pick is {"id": <file name without extension>, "g": "Landscape" | "Still Life" | "Figure", "f": true|false}.
The group becomes data-subject on the work's <figure> (used by the view by subject) and a star (f) becomes
data-star="1" (starred works lead their section; the rest wait behind "Show N more").

Usage: python3 scripts/apply_picks.py PICKS_FILE [--html index.html]
PICKS_FILE is a JSON list of picks, or the picking page's database export (one JSON object per line, each with
the pick under "data"). Works with no pick are left as they are. Prints what changed.
"""
import argparse
import json
import re
import sys

SUBJECT = {"landscape": "landscape", "still life": "still-life", "figure": "figure"}
FIGURE = re.compile(r'<figure class="work[^"]*"[^>]*>\s*<a class="zoom" href="assets/[^/]+/([^"/.?]+)\.[a-z]+[^"]*"')


def load(path):
    text = open(path, encoding="utf-8").read().strip()
    if text.startswith("["):
        rows = json.loads(text)
    else:
        rows = [json.loads(l) for l in text.splitlines() if l.strip().startswith("{")]
    picks = {}
    for r in rows:
        d = r.get("data", r) if isinstance(r, dict) else None
        if isinstance(d, dict) and d.get("id"):
            picks[d["id"]] = d
    return picks


def set_attr(tag, name, value):
    tag = re.sub(r'\s%s="[^"]*"' % name, "", tag)
    return tag if value is None else tag[:-1] + ' %s="%s">' % (name, value)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("picks")
    ap.add_argument("--html", default="index.html")
    a = ap.parse_args()
    picks = load(a.picks)
    html = open(a.html, encoding="utf-8").read()
    changes = []

    def fix(m):
        whole = m.group(0)
        pick = picks.get(m.group(1))
        if not pick:
            return whole
        end = whole.index(">") + 1
        tag = whole[:end]
        new = tag
        subj = SUBJECT.get(str(pick.get("g") or "").strip().lower())
        if subj:
            new = set_attr(new, "data-subject", subj)
        new = set_attr(new, "data-star", "1" if pick.get("f") else None)
        if new != tag:
            changes.append(m.group(1))
        return new + whole[end:]

    html = FIGURE.sub(fix, html)
    open(a.html, "w", encoding="utf-8").write(html)
    stars = len(re.findall(r'<figure[^>]*data-star="1"', html))
    print("changed %d works: %s" % (len(changes), ", ".join(changes) or "none"))
    print("starred on the page: %d" % stars)


if __name__ == "__main__":
    sys.exit(main())
