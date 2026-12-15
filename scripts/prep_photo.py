#!/usr/bin/env python3
"""Web photo prep for matmatera.com: one photo of a painting in, a clean web image out.

  pip install opencv-python-headless pillow numpy   (not needed by the hourly sync)
  python3 scripts/prep_photo.py PHOTO OUTDIR [--pick B2] [--title "Child's Gallery"] [--corners x,y,x,y,x,y,x,y]

Steps (all automatic):
  1. find the painting's four corners and straighten it (true proportions from the camera's focal length)
  2. balance colour on neutral things around the painting (white wall / trim, grey easel), then set black and white points
  3. tame sheen: small bright glints on ridges and canvas weave
  4. save  <slug>.jpg  (lowercase, hyphens), plus a check sheet: colour A-D and sheen 1-4.
     Mat answers with a code like B3 and the file is made again with --pick B3.
"""
import json, math, re, sys, argparse
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageOps, ExifTags

SITE = 1600          # the site's long edge
OUT_MAX = 2400       # the file we keep (never upscaled past SITE)


# ---------------------------------------------------------------- names
def slug(name):
    s = name.lower().replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "painting"


def site_title(stem):
    words = re.sub(r"[-_]+", " ", stem).split()
    return " ".join(w[:1].upper() + w[1:] for w in words)


# ---------------------------------------------------------------- load
def load(path):
    im = Image.open(path)
    im = ImageOps.exif_transpose(im).convert("RGB")
    f35 = None
    try:
        f35 = im.getexif().get_ifd(0x8769).get(41989)  # FocalLengthIn35mmFilm
    except Exception:
        pass
    if not f35:
        try:
            f35 = Image.open(path).getexif().get_ifd(0x8769).get(41989)
        except Exception:
            f35 = None
    a = np.asarray(im).copy()
    return a, (float(f35) if f35 else None)


# ---------------------------------------------------------------- corners
def _line_from_hough(rho, th, k):
    return rho / k, th


def _intersect(l1, l2):
    r1, t1 = l1; r2, t2 = l2
    A = np.array([[math.cos(t1), math.sin(t1)], [math.cos(t2), math.sin(t2)]])
    if abs(np.linalg.det(A)) < 1e-6:
        return None
    return np.linalg.solve(A, [r1, r2])


def find_corners(rgb):
    """Largest well-supported four-sided shape made of strong straight edges.
    Returns (quad [tl,tr,br,bl] in photo px, confidence 0..1, debug)."""
    H, W = rgb.shape[:2]
    k = 1000 / max(H, W)
    sm = cv2.resize(rgb, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA)
    h, w = sm.shape[:2]
    lab = cv2.cvtColor(sm, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab = cv2.bilateralFilter(lab, 7, 20, 5)
    # colour edges: strongest gradient over L, a, b
    gx = np.max([np.abs(cv2.Sobel(lab[..., c], cv2.CV_32F, 1, 0, ksize=3)) for c in range(3)], axis=0)
    gy = np.max([np.abs(cv2.Sobel(lab[..., c], cv2.CV_32F, 0, 1, ksize=3)) for c in range(3)], axis=0)
    mag = np.hypot(gx, gy)
    g8 = np.uint8(np.clip(mag / np.percentile(mag, 99.5) * 255, 0, 255))
    edges = cv2.Canny(g8, 40, 110)
    near = cv2.dilate(edges, np.ones((3, 3), np.uint8))

    lines = cv2.HoughLines(edges, 1, np.pi / 360, threshold=int(min(h, w) * .12))
    if lines is None:
        return None, 0, {}
    hz, vt = [], []
    for (rho, th), in lines[:6000]:
        deg = math.degrees(th)
        if 60 < deg < 120:
            hz.append((rho, th))
        elif deg < 30 or deg > 150:
            vt.append((rho, th))

    def dedupe(L, n=18):
        out = []
        for r, t in L:
            if all(abs(r - r2) > 8 or abs(t - t2) > math.radians(4) for r2, t2 in out):
                out.append((r, t))
            if len(out) >= n:
                break
        return out
    hz, vt = dedupe(hz), dedupe(vt)

    def side_cov(p, q, outward):
        n = max(20, int(np.hypot(*(q - p))))
        t = np.linspace(0.02, 0.98, n)
        pts = p[None] + (q - p)[None] * t[:, None]
        xi = np.clip(np.round(pts[:, 0]).astype(int), 0, w - 1)
        yi = np.clip(np.round(pts[:, 1]).astype(int), 0, h - 1)
        inside = ((pts[:, 0] >= 0) & (pts[:, 0] < w) & (pts[:, 1] >= 0) & (pts[:, 1] < h))
        cov = (near[yi, xi] > 0) & inside
        # colour step across the side: inside vs outside a few px away
        d = 6
        pi_ = pts - outward[None] * d; po = pts + outward[None] * d
        def samp(P):
            x = np.clip(np.round(P[:, 0]).astype(int), 0, w - 1); y = np.clip(np.round(P[:, 1]).astype(int), 0, h - 1)
            return lab[y, x]
        step = np.linalg.norm(samp(pi_) - samp(po), axis=1)
        e = max(3, int(n * .08))
        ends = min(cov[:e].mean(), cov[-e:].mean())   # a painting's edge runs right into its corners
        return cov.mean(), np.median(step), ends

    best, bs, dbg = None, -1, []
    for i in range(len(hz)):
        for j in range(i + 1, len(hz)):
            for a in range(len(vt)):
                for b in range(a + 1, len(vt)):
                    T, B = sorted([hz[i], hz[j]], key=lambda l: _intersect(l, (w / 2, 0))[1] if _intersect(l, (w / 2, 0)) is not None else 0)
                    Lf, R = sorted([vt[a], vt[b]], key=lambda l: _intersect(l, (h / 2, math.pi / 2))[0] if _intersect(l, (h / 2, math.pi / 2)) is not None else 0)
                    P = [_intersect(T, Lf), _intersect(T, R), _intersect(B, R), _intersect(B, Lf)]
                    if any(p is None for p in P):
                        continue
                    P = np.array(P)
                    if (P[:, 0].min() < -w * .02 or P[:, 0].max() > w * 1.02 or P[:, 1].min() < -h * .02 or P[:, 1].max() > h * 1.02):
                        continue
                    area = abs(cv2.contourArea(P.astype(np.float32))) / (w * h)
                    if area < .08:
                        continue
                    # near-rectangular: corner angles, opposite sides similar
                    ok = True
                    for c in range(4):
                        u = P[c - 1] - P[c]; v = P[(c + 1) % 4] - P[c]
                        ang = math.degrees(math.acos(np.clip(u @ v / np.linalg.norm(u) / np.linalg.norm(v), -1, 1)))
                        if not 72 < ang < 108:
                            ok = False
                    sl = [np.linalg.norm(P[(c + 1) % 4] - P[c]) for c in range(4)]
                    if max(sl[0] / sl[2], sl[2] / sl[0], sl[1] / sl[3], sl[3] / sl[1]) > 1.3:
                        ok = False
                    if not ok:
                        continue
                    ctr = P.mean(0); covs = []; steps = []; ends = []
                    for c in range(4):
                        p, q = P[c], P[(c + 1) % 4]
                        nrm = np.array([q[1] - p[1], -(q[0] - p[0])]); nrm /= np.linalg.norm(nrm)
                        if ((p + q) / 2 - ctr) @ nrm < 0:
                            nrm = -nrm
                        cv_, st, en = side_cov(p, q, nrm)
                        covs.append(cv_); steps.append(st); ends.append(en)
                    cov = np.array(covs); stp = np.array(steps)
                    score = (cov.mean() + cov.min() + 1.5 * np.mean(ends) + .6 * min(1, np.median(stp) / 25)
                             + 1.2 * math.sqrt(area))
                    dbg.append((score, P.tolist(), cov.round(2).tolist(), np.round(ends, 2).tolist(), round(area, 3)))
                    if score > bs:
                        bs, best = score, (P, cov, stp, area)
    if best is None:
        return None, 0, {}
    P, cov, stp, area = best
    conf = float(min(1, cov.min() / .7) * min(1, np.median(stp) / 15))
    dbg.sort(key=lambda d: -d[0])
    return P / k, conf, {"top": dbg[:5], "n_h": len(hz), "n_v": len(vt)}


def refine(rgb, quad):
    """Snap each side to the strongest edge within a few pixels, at full resolution."""
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    g = cv2.GaussianBlur(g, (0, 0), 1.2)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    H, W = g.shape
    Q = np.array(quad, float); ctr = Q.mean(0); lines = []
    span = max(4, int(max(H, W) / 250))
    for c in range(4):
        p, q = Q[c], Q[(c + 1) % 4]
        d = (q - p) / np.linalg.norm(q - p); nrm = np.array([d[1], -d[0]])
        if ((p + q) / 2 - ctr) @ nrm < 0:
            nrm = -nrm
        pts = []
        L = np.linalg.norm(q - p)
        for t in np.linspace(.08, .92, 60):
            base = p + (q - p) * t
            offs = np.arange(-span, span + 1)
            S = base[None] + offs[:, None] * nrm[None]
            x = np.clip(S[:, 0], 1, W - 2); y = np.clip(S[:, 1], 1, H - 2)
            v = np.abs(cv2.remap(gx, x.astype(np.float32)[None], y.astype(np.float32)[None], cv2.INTER_LINEAR)[0] * nrm[0] +
                       cv2.remap(gy, x.astype(np.float32)[None], y.astype(np.float32)[None], cv2.INTER_LINEAR)[0] * nrm[1])
            i = int(np.argmax(v))
            if v[i] > 8:
                pts.append(base + offs[i] * nrm)
        if len(pts) < 15:
            lines.append((p, q)); continue
        pts = np.array(pts)
        # robust line fit
        for _ in range(3):
            vx, vy, x0, y0 = cv2.fitLine(pts.astype(np.float32), cv2.DIST_HUBER, 0, .01, .01).ravel()
            dist = np.abs((pts[:, 0] - x0) * vy - (pts[:, 1] - y0) * vx)
            keep = dist < max(1.5, np.median(dist) * 3)
            if keep.sum() < 10:
                break
            pts = pts[keep]
        lines.append((np.array([x0, y0]), np.array([x0 + vx, y0 + vy])))

    def X(l1, l2):
        (a, b), (c, d) = l1, l2
        den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0])
        t = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den
        return a + t * (b - a)
    R = np.array([X(lines[(c + 3) % 4], lines[c]) for c in range(4)])
    if np.abs(R - Q).max() > max(H, W) * .03:
        return Q
    return R


# ---------------------------------------------------------------- proportions + warp
def true_aspect(Q, W, H, f_guess, cam=False):
    """Zhang & He: width/height of the real rectangle from its photo, f from the camera when the math is shaky."""
    u0, v0 = W / 2, H / 2
    m1, m2, m4, m3 = [np.array([x, y, 1.0]) for x, y in Q]  # tl, tr, br, bl -> m1 m2 m4 m3 order of the paper
    k2 = np.cross(m1, m4) @ m3 / (np.cross(m2, m4) @ m3)
    k3 = np.cross(m1, m4) @ m2 / (np.cross(m3, m4) @ m2)
    n2 = k2 * m2 - m1; n3 = k3 * m3 - m1
    f = None
    den = n2[2] * n3[2]
    if abs(den) > 1e-9:
        f2 = -((n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0) +
               (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0)) / den
        if f2 > 0:
            f = math.sqrt(f2)
    used = "photo"
    if cam or f is None or not (.5 * max(W, H) < f < 3 * max(W, H)):
        f = f_guess; used = "camera" if cam else "typical phone"
    A = np.array([[f, 0, u0], [0, f, v0], [0, 0, 1]]); Ai = np.linalg.inv(A)
    r = math.sqrt((n2 @ Ai.T @ Ai @ n2) / (n3 @ Ai.T @ Ai @ n3))
    return r, f, used


def warp(rgb, Q, f35):
    H, W = rgb.shape[:2]
    f_guess = (f35 / 36 * max(W, H)) if f35 else .78 * max(W, H)
    try:
        r, f, used = true_aspect(Q, W, H, f_guess, cam=bool(f35))
    except Exception:
        r, f, used = None, f_guess, "edges"
    sides = [np.linalg.norm(Q[(c + 1) % 4] - Q[c]) for c in range(4)]
    wpx, hpx = max(sides[0], sides[2]), max(sides[1], sides[3])
    if not r or not (.25 < r / (wpx / hpx) < 4):
        r = wpx / hpx; used = "edges"
    # keep all the pixels the photo has: the longer measured side sets the size
    if r >= 1:
        ow = max(wpx, hpx * r); oh = ow / r
    else:
        oh = max(hpx, wpx / r); ow = oh * r
    ow, oh = int(round(ow)), int(round(oh))
    dst = np.array([[0, 0], [ow, 0], [ow, oh], [0, oh]], np.float32)
    M = cv2.getPerspectiveTransform(np.float32(Q), dst)
    out = cv2.warpPerspective(rgb, M, (ow, oh), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    return out, {"ratio": round(ow / oh, 4), "focal_px": round(f), "ratio_from": used, "straightened_size": [ow, oh]}


# ---------------------------------------------------------------- colour
def srgb_to_lin(a):
    a = a / 255.0
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def lin_to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055) * 255


def calm_patches(lin, mask, size):
    """Mean colour of small squares that are even (no texture) and fall inside mask."""
    H, W = lin.shape[:2]
    out = []
    for y in range(0, H - size, size):
        for x in range(0, W - size, size):
            if mask[y:y + size, x:x + size].mean() < .99:
                continue
            p = lin[y:y + size, x:x + size].reshape(-1, 3)
            m = p.mean(0)
            if m.max() < .02:
                continue
            Y = .2126 * m[0] + .7152 * m[1] + .0722 * m[2]
            if p[:, 1].std() > .12 * max(Y, .02) + .004:     # textured: skip
                continue
            sat = (m.max() - m.min()) / (m.max() + 1e-6)
            out.append((m, Y, sat))
    return out


def neutral_gains(rgb, Q):
    """Red/green/blue gains from neutral things outside the painting: white trim or wall (white) and the easel (grey)."""
    H, W = rgb.shape[:2]
    k = 900 / max(H, W)
    sm = cv2.resize(rgb, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA).astype(np.float32)
    lin = srgb_to_lin(sm)
    h, w = sm.shape[:2]
    inside = np.zeros((h, w), np.uint8)
    cv2.fillPoly(inside, [np.int32(np.array(Q) * k)], 1)
    inside = cv2.dilate(inside, np.ones((15, 15), np.uint8))
    out = (1 - inside).astype(np.float32)
    P = calm_patches(lin, out, max(6, int(max(h, w) / 90)))
    cand = [p for p in P if p[2] < .25 and p[1] > .03]
    if len(cand) < 8:
        return None, {"neutral_patches": len(cand)}
    # the cast is shared by all neutrals: take the most common chromaticity among the calm, pale-ish ones
    ch = np.array([p[0] / p[1] for p in cand])            # r/Y g/Y b/Y
    Ys = np.array([p[1] for p in cand])
    med = np.median(ch, 0)
    d = np.linalg.norm(ch - med, axis=1)
    keep = d < max(.04, np.percentile(d, 60))
    m = (ch[keep] * Ys[keep, None]).sum(0) / Ys[keep].sum()
    gains = 1 / m
    gains /= (.2126 * gains[0] + .7152 * gains[1] + .0722 * gains[2])
    # never more than a gentle correction: room light and wall paint are not perfect references
    lim = np.array([.10, .06, .16])
    gains = np.clip(gains, 1 - lim, 1 + lim)
    info = {"neutral_patches": int(keep.sum()), "gains": gains.round(3).tolist(),
            "white_ref": lin_to_srgb(np.array([m * np.percentile(Ys[keep], 90)])).round()[0].tolist()}
    return gains, info


def apply_colour(img, gains, levels=True):
    lin = srgb_to_lin(img.astype(np.float32))
    if gains is not None:
        lin = lin * gains[None, None]
    info = {}
    if levels:
        Y = .2126 * lin[..., 0] + .7152 * lin[..., 1] + .0722 * lin[..., 2]
        lo, hi = np.percentile(Y, .2), np.percentile(Y, 99.8)
        # black point: take away the photo's grey haze, but keep the darkest paint a little above pure black
        black = max(0, lo - .004)
        # white point: brightest paint to near-white, never more than 1.35x brighter
        white = max(hi, (1 - black) / 1.35 + black) if hi < .92 else hi
        scale = .93 / max(white - black, 1e-3) if hi < .93 else 1 / max(white - black, 1e-3) * min(1, hi)
        lin = (lin - black) * scale
        info = {"black_point": round(float(lin_to_srgb(np.array([black]))[0])), "white_gain": round(float(scale), 3)}
    return np.uint8(np.clip(lin_to_srgb(lin), 0, 255) + .5), info


# ---------------------------------------------------------------- sheen
# sheen levels, as numbered on the check sheet. Mat, 2026-12-15: two full passes took off far too much, the paint stopped looking like paint
SHEEN = {"1": 0, "2": .3, "3": .55, "4": 1.0}
SHEEN_NAMES = {"1": "none", "2": "light", "3": "medium", "4": "strong"}
# colour choices, as lettered on the check sheet: A as photographed, B balanced on the neutrals round the painting, C warmer, D cooler
COLOURS = {"A": "as photographed", "B": "balanced", "C": "warmer", "D": "cooler"}
DEFAULT_PICK = "B2"


def sheen_mask(img):
    """Glints: specks clearly brighter and paler than the paint right around them (keeps white paint)."""
    H, W = img.shape[:2]
    L = cv2.cvtColor(img, cv2.COLOR_RGB2LAB).astype(np.float32)
    l, a, b = L[..., 0], L[..., 1] - 128, L[..., 2] - 128
    r = max(3, int(round(max(H, W) / 400))) | 1
    base = cv2.medianBlur(img, r * 2 + 1)
    Lb = cv2.cvtColor(base, cv2.COLOR_RGB2LAB).astype(np.float32)
    lift = l - Lb[..., 0]
    chroma = np.hypot(a, b); chroma_b = np.hypot(Lb[..., 1] - 128, Lb[..., 2] - 128)
    paler = chroma_b - chroma
    m = np.clip((lift - 10) / 22, 0, 1) * np.clip((paler + 4) / 10, 0, 1)
    m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m = cv2.GaussianBlur(m, (0, 0), .8)
    return np.clip(m, 0, 1), base


def tame(img, strength, mask_base=None):
    if strength <= 0:
        return img.copy(), 0.0
    m, base = mask_base if mask_base is not None else sheen_mask(img)
    # keep the paint's own brightness texture: only lower towards the surroundings, never raise
    a = (m * min(1, strength))[..., None]
    out = img.astype(np.float32) * (1 - a) + np.minimum(img, base).astype(np.float32) * a
    out = np.uint8(np.clip(out + .5, 0, 255))
    if strength > 1:          # strong: a second pass catches the glints the first one only dimmed
        out, _ = tame(out, 1.0)
    return out, float((m > .5).mean() * 100)


# ---------------------------------------------------------------- size
def finish_size(img):
    H, W = img.shape[:2]
    L = max(H, W)
    note = None
    if L > OUT_MAX:
        k = OUT_MAX / L
        img = cv2.resize(img, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA)
    elif L < SITE:
        k = SITE / L
        img = cv2.resize(img, (round(W * k), round(H * k)), interpolation=cv2.INTER_LANCZOS4)
        bl = cv2.GaussianBlur(img, (0, 0), 1.0)
        img = cv2.addWeighted(img, 1.35, bl, -.35, 0)
        note = f"photo was small ({L} px), enlarged to {SITE} px and sharpened"
    return img, note


# ---------------------------------------------------------------- check sheet
def sheet(rows, path):
    """rows: [(row title, [(label, image, chosen?), ...], height)]. Chosen tiles get a dark frame."""
    gap, head = 18, 46
    built = []
    for title, tiles, h in rows:
        ims = []
        for label, im, on in tiles:
            k = h / im.shape[0]
            r = cv2.resize(im, (round(im.shape[1] * k), h), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_NEAREST)
            ims.append((label, r, on))
        built.append((title, ims, h))
    Wt = max(sum(r.shape[1] for _, r, _ in ims) + gap * (len(ims) + 1) for _, ims, _ in built)
    Ht = sum(h + head * 2 + gap for _, _, h in built) + gap
    can = np.full((Ht, Wt, 3), 242, np.uint8)
    y = gap
    for title, ims, h in built:
        cv2.putText(can, title, (gap, y + 30), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (20, 20, 20), 2, cv2.LINE_AA)
        y += head
        x = gap
        for label, r, on in ims:
            cv2.putText(can, label, (x, y + 30), cv2.FONT_HERSHEY_SIMPLEX, .85, (60, 60, 60), 2, cv2.LINE_AA)
            yy = y + head
            if on:
                can[yy - 6:yy + r.shape[0] + 6, x - 6:x + r.shape[1] + 6] = (30, 30, 30)
            can[yy:yy + r.shape[0], x:x + r.shape[1]] = r
            x += r.shape[1] + gap
        y += head + h + gap
    Image.fromarray(can).save(path, quality=88)


# ---------------------------------------------------------------- main
def run(photo, outdir, pick=DEFAULT_PICK, corners=None, title=None):
    pick = pick.upper()
    ck, sk = pick[0], pick[1:]
    if ck not in COLOURS or sk not in SHEEN:
        raise SystemExit(f"pick is a colour letter A-D and a sheen number 1-4, like B2 (got {pick})")
    outdir = Path(outdir); outdir.mkdir(parents=True, exist_ok=True)
    rgb, f35 = load(photo)
    H, W = rgb.shape[:2]
    rep = {"photo": Path(photo).name, "size": [W, H], "pick": pick}
    if corners:
        Q = np.array(corners, float).reshape(4, 2); conf = 1.0; rep["corners_from"] = "given"
    else:
        Q, conf, dbg = find_corners(rgb)
        if Q is None:
            rep["corners_from"] = "none found"; Q = np.array([[0, 0], [W, 0], [W, H], [0, H]], float); conf = 0
        else:
            Q = refine(rgb, Q); rep["corners_from"] = "found"
    rep["corners"] = np.round(Q).astype(int).tolist(); rep["confidence"] = round(conf, 2)

    flat, winfo = warp(rgb, Q, f35); rep.update(winfo)
    gains, ginfo = neutral_gains(rgb, Q); rep["colour"] = ginfo
    g = gains if gains is not None else np.ones(3)
    gain_for = {"A": None, "B": g, "C": g * np.array([1.035, 1, .94]), "D": g * np.array([.965, 1, 1.06])}
    cols = {}
    for k, gg in gain_for.items():
        if gg is not None:
            gg = gg / (.2126 * gg[0] + .7152 * gg[1] + .0722 * gg[2])
        cols[k], linfo = apply_colour(flat, gg)
        if k == ck:
            rep["colour"].update(linfo); rep["colour"]["choice"] = COLOURS[k]
    col = cols[ck]

    mb = sheen_mask(col)
    sheen_set = {}
    for k in SHEEN:
        im, cover = tame(col, SHEEN[k], mb)
        sheen_set[k] = im
        if k == sk:
            chosen, rep["sheen"] = im, {"level": SHEEN_NAMES[k], "glints_percent": round(cover, 2)}
    final, note = finish_size(chosen)
    if note:
        rep["size_note"] = note
    stem = slug(title or Path(photo).stem)
    rep["file"] = stem + ".jpg"; rep["site_title"] = title or site_title(stem)
    Image.fromarray(final).save(outdir / rep["file"], quality=92, subsampling=0, optimize=True)
    rep["out_size"] = [final.shape[1], final.shape[0]]

    # check sheet: corners on the photo and the saved result; colour A-D; sheen 1-4 at 2x on the most glinty detail
    vis = rgb.copy()
    cv2.polylines(vis, [np.int32(Q)], True, (255, 40, 200), max(3, W // 300), cv2.LINE_AA)
    m = mb[0]
    s = max(120, min(col.shape[:2]) // 6)
    ii = cv2.boxFilter(m, -1, (s, s), normalize=True)
    pad = s // 2 + 2
    ii[:pad] = ii[-pad:] = 0; ii[:, :pad] = ii[:, -pad:] = 0
    cy, cx = np.unravel_index(np.argmax(ii), ii.shape)
    x0, y0 = int(cx - s // 2), int(cy - s // 2)
    rows = [
        ("Corners found, and the saved file (" + pick + ")", [("photo", vis, False), ("saved: " + pick, chosen, False)], 640),
        ("Colour", [(k + "  " + COLOURS[k], cols[k], k == ck) for k in COLOURS], 420),
        ("Sheen, close up", [(k + "  " + SHEEN_NAMES[k], sheen_set[k][y0:y0 + s, x0:x0 + s], k == sk) for k in SHEEN], 420),
    ]
    sheet(rows, outdir / (stem + "_check.jpg"))
    (outdir / (stem + "_report.json")).write_text(json.dumps(rep, indent=1))
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("photo"); ap.add_argument("outdir")
    ap.add_argument("--pick", default=DEFAULT_PICK, help="colour letter A-D + sheen number 1-4, as on the check sheet, e.g. B2")
    ap.add_argument("--corners", help="x,y x4 in photo pixels: top-left, top-right, bottom-right, bottom-left")
    ap.add_argument("--title", help="the title as it should read on the site, e.g. \"Child's Gallery\"")
    a = ap.parse_args()
    c = [float(v) for v in a.corners.split(",")] if a.corners else None
    print(json.dumps(run(a.photo, a.outdir, a.pick, c, a.title), indent=1))
