"""Add ?v=<content hash> to the stylesheet and script links in every page, so browsers fetch a changed
CSS or JS file right away instead of using a cached copy for up to an hour. Run after editing CSS or JS:
    python3 scripts/bust_cache.py
"""
import hashlib, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
def ver(name):
    return hashlib.sha256((root / name).read_bytes()).hexdigest()[:8]

pat = re.compile(r'((?:href|src)=")([a-z]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")')
# the care calendar: its script names the other two, so they're stamped there first
care = root / 'assets/care/care.js'
if care.exists():
    s = care.read_text()
    t = re.sub(r'(/assets/care/(\w+)\.js\?v=)[0-9a-f]+', lambda m: m.group(1) + ver(f'assets/care/{m.group(2)}.js'), s)
    if t != s:
        care.write_text(t)
        print('updated care.js')
for page in sorted(root.glob('*.html')):
    s = page.read_text()
    t = pat.sub(lambda m: f'{m.group(1)}{m.group(2)}?v={ver(m.group(2))}{m.group(3)}' if (root / m.group(2)).exists() else m.group(0), s)
    # the paint reference tool: one version for all of its scripts
    tool = hashlib.sha256(b''.join(f.read_bytes() for f in sorted((root / 'assets/paint-reference').glob('*.js')))).hexdigest()[:8]
    t = re.sub(r'(assets/paint-reference/(?:core|cutouts)\.js\?v=)[0-9a-f]+', rf'\g<1>{tool}', t)
    # Light Maker: one version for all of its scripts
    lm = hashlib.sha256(b''.join(f.read_bytes() for f in sorted((root / 'assets/light-maker').glob('*.js')))).hexdigest()[:8]
    t = re.sub(r"(FILES='assets/light-maker/',V='\?v=)[0-9a-f]+", rf'\g<1>{lm}', t)
    # the grocery list: each of its scripts
    for f in ('ops', 'emoji', 'art', 'spell', 'fun', 'car', 'sw'):
        v = hashlib.sha256((root / f'assets/groceries/{f}.js').read_bytes()).hexdigest()[:8]
        t = re.sub(rf'(assets/groceries/{f}\.js\?v=)[0-9a-f]+', rf'\g<1>{v}', t)
    # the care calendar: each of its scripts
    t = re.sub(r'(/assets/care/(\w+)\.js\?v=)[0-9a-f]+', lambda m: m.group(1) + ver(f'assets/care/{m.group(2)}.js'), t)
    # the grocery list's and the care calendar's page: its own fingerprint, taken with the old one blanked out
    blank = re.sub(r"(const BUILD = ')[0-9a-f]{8}", r"\g<1>00000000", t)
    t = re.sub(r"(const BUILD = ')0{8}", rf"\g<1>{hashlib.sha256(blank.encode()).hexdigest()[:8]}", blank)
    if t != s:
        page.write_text(t)
        print('updated', page.name)
