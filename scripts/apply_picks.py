#!/usr/bin/env python3
"""Copy Mat's picks from the "Artwork picking" page onto index.html.

The picking page keeps two collections:
  picks/<id>   {"id", "g": "Landscape" | "Still Life" | "Figure", "f": starred, "h": on hold,
                "t": title on the site (only when Mat changed it), "m": medium (only when Mat changed it)}
  order/<tab>  {"id": tab, "ids": [work ids in order], "top": id of the big top spot, or null}
               tab is paintings, digital, pastels, drawings (sections by medium) or landscape, still-life, figure.

What it changes on each work's <figure>:
  data-subject   the subject (view by subject)
  data-star="1"  starred: leads its section, the rest wait behind "Show N more"
  data-subj-pos  its place in its subject (only for subjects Mat has put in order)
  data-subj-top  it holds its subject's big top spot
  data-hold="1" hidden   on hold: off the site (in neither view, not under "Show more") but kept in the page,
                 ready to come back. A work on hold is never starred and never takes a big top spot.
And where Mat retitled a work or changed its medium: data-title, data-medium, the caption and the alt text.
For a medium tab with an order, the works are moved into that order in the section's grid, and its top piece is
moved into the section's big top spot (the one there before goes back into the grid). Works the order doesn't
list yet (new from the Drive sync) stay first, as the sync puts them.

Usage: python3 scripts/apply_picks.py EXPORT [EXPORT ...] [--html index.html]
Each EXPORT is a file or a folder of files: a database export of the picking page (one JSON object per line, with the doc under "data"),
a JSON list of docs, or one doc per file. Pass the picks export and the order export. Prints what changed.
"""
import argparse
import json
import os
import re
import sys

SUBJECT = {"landscape": "landscape", "still life": "still-life", "figure": "figure"}
MEDIUM_SECTION = {"paintings": "oils", "digital": "digital", "pastels": "pastels", "drawings": "charcoal"}
SUBJECT_TABS = ("landscape", "still-life", "figure")
FIG = re.compile(r'<figure class="work[^"]*"[^>]*>.*?</figure>', re.S)
FIG_ID = re.compile(r'<a class="zoom" href="assets/[^/]+/([^"/.?]+)\.[a-z]+')
# picture sizes for the big top spot and for the grid (as the page already uses them)
FEAT_SIZES = "(min-width: 960px) 720px, 92vw"
GRID_SIZES = "(min-width: 1240px) 380px, (min-width: 960px) 31vw, (min-width: 560px) 48vw, 92vw"


def load(paths):
    picks, orders = {}, {}
    files = []
    for path in paths:  # a folder counts as every file in it (some exports save one file per doc)
        if os.path.isdir(path):
            files += sorted(os.path.join(d, f) for d, _, fs in os.walk(path) for f in fs)
        else:
            files.append(path)
    for path in files:
        text = open(path, encoding="utf-8").read().strip()
        try:
            rows = json.loads(text)  # a list of docs, or one doc on its own
            rows = rows if isinstance(rows, list) else [rows]
        except ValueError:
            rows = [json.loads(l) for l in text.splitlines() if l.strip().startswith("{")]
        for r in rows:
            d = r.get("data", r) if isinstance(r, dict) else None
            if not isinstance(d, dict) or not d.get("id"):
                continue
            if isinstance(d.get("ids"), list):
                orders[d["id"]] = d
            else:
                picks[d["id"]] = d
    return picks, orders


def fig_id(fig):
    m = FIG_ID.search(fig)
    return m.group(1) if m else None


def set_attr(tag, name, value):
    tag = re.sub(r'\s%s="[^"]*"' % name, "", tag)
    return tag if value is None else tag[:-1] + ' %s="%s">' % (name, value)


def edit_tag(fig, fn):
    end = fig.index(">") + 1
    return fn(fig[:end]) + fig[end:]


def as_featured(fig):
    fig = edit_tag(fig, lambda t: t.replace('class="work"', 'class="work work-featured"', 1))
    fig = re.sub(r'(<img\b[^>]*?)\ssizes="[^"]*"', r'\1 sizes="%s"' % FEAT_SIZES, fig, count=1)
    return re.sub(r'(<img\b[^>]*?)\sloading="lazy"', r"\1", fig, count=1)


def as_grid(fig):
    fig = edit_tag(fig, lambda t: t.replace('class="work work-featured"', 'class="work"', 1))
    fig = re.sub(r'(<img\b[^>]*?)\ssizes="[^"]*"', r'\1 sizes="%s"' % GRID_SIZES, fig, count=1)
    if not re.search(r'<img\b[^>]*\sloading=', fig):
        fig = re.sub(r'(<img\b[^>]*?)(\sdecoding=|\s*/?>)', r'\1 loading="lazy"\2', fig, count=1)
    return fig


def esc(s):
    return s.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;").replace(">", "&gt;")


def retitle(fig, title, medium):
    """Change a work's title and/or medium everywhere it shows: data attributes, caption and alt text."""
    old_t = re.search(r'\sdata-title="([^"]*)"', fig)
    old_m = re.search(r'\sdata-medium="([^"]*)"', fig)
    if title and old_t and old_t.group(1) != esc(title):
        o, n = old_t.group(1), esc(title)
        fig = fig.replace('data-title="%s"' % o, 'data-title="%s"' % n, 1)
        fig = fig.replace('<span class="t">%s</span>' % o, '<span class="t">%s</span>' % n, 1)
        fig = re.sub(r'(\salt=")%s(,)' % re.escape(o), lambda m: m.group(1) + n + m.group(2), fig, count=1)
    if medium and old_m and old_m.group(1) != esc(medium):
        o, n = old_m.group(1), esc(medium)
        fig = fig.replace('data-medium="%s"' % o, 'data-medium="%s"' % n, 1)
        fig = fig.replace('<span class="m">%s</span>' % o, '<span class="m">%s</span>' % n, 1)
        fig = re.sub(r'(\salt="[^",]*, )%s(, by )' % re.escape(o.lower()), lambda m: m.group(1) + n.lower() + m.group(2), fig, count=1)
    return fig


def order_section(html, sec_id, doc, log, held):
    m = re.search(r'(<section\b[^>]*\bid="%s"[^>]*>)(.*?)(</section>)' % re.escape(sec_id), html, re.S)
    if not m:
        return html
    body = m.group(2)
    fm = re.search(r'(<div class="featured">)(.*?)(</div>)', body, re.S)
    wm = re.search(r'(<div class="works">)(.*?)(</div>)(?![\s\S]*<div class="works">)', body, re.S)
    if not fm or not wm:
        return html
    feat = FIG.findall(fm.group(2))
    grid = FIG.findall(wm.group(2))
    figs = {fig_id(f): f for f in feat + grid}
    cur_top = fig_id(feat[0]) if feat else None
    top = doc.get("top", cur_top) if "top" in doc else cur_top
    if top not in figs or top in held:
        top = None
    listed = [i for i in doc["ids"] if i in figs and i != top]
    unlisted = [fig_id(f) for f in feat + grid if fig_id(f) not in listed and fig_id(f) != top]
    new_grid = [as_grid(figs[i]) for i in unlisted + listed]
    new_feat = "\n" + as_featured(figs[top]) + "\n" if top else "\n"
    new_works = "\n" + "\n".join(new_grid) + "\n" if new_grid else "\n"
    body2 = body[:fm.start(2)] + new_feat + body[fm.end(2):wm.start(2)] + new_works + body[wm.end(2):]
    if body2 != body:
        log.append("%s: top %s, %d in order" % (sec_id, top or "none", len(new_grid)))
    return html[:m.start(2)] + body2 + html[m.end(2):]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("exports", nargs="+")
    ap.add_argument("--html", default="index.html")
    a = ap.parse_args()
    picks, orders = load(a.exports)
    html = open(a.html, encoding="utf-8").read()
    log = []

    # subject positions and top spots, only for subjects Mat has put in order
    held = {i for i, p in picks.items() if p.get("h")}
    pos, tops = {}, set()
    for tab in SUBJECT_TABS:
        d = orders.get(tab)
        if not d:
            continue
        for n, i in enumerate(x for x in d["ids"] if x != d.get("top")):
            pos[i] = n
        if d.get("top") and d["top"] not in held:
            tops.add(d["top"])
    ordered_subjects = any(t in orders for t in SUBJECT_TABS)
    changed = []

    def fix(m):
        fig = m.group(0)
        wid = fig_id(fig)
        pick = picks.get(wid, {})

        def tag(t):
            subj = SUBJECT.get(str(pick.get("g") or "").strip().lower())
            if subj:
                t = set_attr(t, "data-subject", subj)
            if wid in picks:
                hold = wid in held
                t = set_attr(t, "data-star", "1" if pick.get("f") and not hold else None)
                t = set_attr(t, "data-hold", "1" if hold else None)
                t = set_attr(t, "hidden", "" if hold else None)
            if ordered_subjects:
                t = set_attr(t, "data-subj-pos", str(pos[wid]) if wid in pos else None)
                t = set_attr(t, "data-subj-top", "1" if wid in tops else None)
            return t
        new = edit_tag(fig, tag)
        new = retitle(new, str(pick.get("t") or "").strip(), str(pick.get("m") or "").strip())
        if new != fig:
            changed.append(wid)
        return new

    html = FIG.sub(fix, html)
    for tab, sec_id in MEDIUM_SECTION.items():
        if tab in orders:
            html = order_section(html, sec_id, orders[tab], log, held)
    open(a.html, "w", encoding="utf-8").write(html)
    print("works with new marks: %d %s" % (len(changed), ", ".join(changed)))
    for line in log:
        print("reordered " + line)
    print("starred on the page: %d" % len(re.findall(r'<figure[^>]*data-star="1"', html)))
    print("on hold: %d" % len(re.findall(r'<figure[^>]*data-hold="1"', html)))


if __name__ == "__main__":
    sys.exit(main())
