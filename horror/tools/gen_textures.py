"""Процедурные PBR-текстуры. Каждая = albedo (_c) + карта normal.xy+roughness (_n: R,G = normal, B = roughness).
Всё бесшовное: шум строится в частотной области и потому периодичен."""
import os, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree
OUT = os.path.join(os.path.dirname(__file__), '../public/assets/tex'); os.makedirs(OUT, exist_ok=True)

def fbm(h, w, seed, beta=2.0, lo=1, hi=None, ax=1.0, ay=1.0):
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((h, w)))
    ky = np.fft.fftfreq(h)[:, None] * h * ay * (1024 / h); kx = np.fft.fftfreq(w)[None, :] * w * ax * (1024 / w)
    k = np.hypot(kx, ky); k[0, 0] = 1
    a = k ** (-beta / 2 - .5); a[k < lo] = 0
    if hi: a *= np.exp(-(k / hi) ** 2)
    a[0, 0] = 0
    n = np.fft.ifft2(f * a).real
    return n / n.std()
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t)[..., None]; return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
def col(h, w, c): return np.ones((h, w, 3)) * np.array(c, float)
def warp(img, dx, dy):
    h, w = img.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(float)
    return map_coordinates(img, [(y + dy) % h, (x + dx) % w], order=1, mode='wrap')
def voronoi(h, w, n, seed, jit=None):
    r = np.random.default_rng(seed); p = r.random((n, 2)) * [h, w]
    t = cKDTree(p, boxsize=[h, w]); y, x = np.mgrid[0:h, 0:w].astype(float)
    if jit is not None: y = (y + jit[0]) % h; x = (x + jit[1]) % w
    d, i = t.query(np.stack([y.ravel() % h, x.ravel() % w], 1), k=2)
    return d[:, 0].reshape(h, w), d[:, 1].reshape(h, w), i[:, 0].reshape(h, w)
def cracks(h, w, n, seed, width=1.2, gate=0.5):
    j = (fbm(h, w, seed + 1, 2) * 14, fbm(h, w, seed + 2, 2) * 14)
    a, b, _ = voronoi(h, w, n, seed, j)
    return (1 - sm(0, width * 2, b - a)) * sm(gate, gate + .5, fbm(h, w, seed + 3, 2.4, hi=14))
def normal(H, s):
    dx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * .5 * s; dy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * .5 * s
    l = np.sqrt(dx * dx + dy * dy + 1); return -dx / l, dy / l   # y вверх (OpenGL)
def save(name, c, H, rough, s=1.0, q=82):
    c = np.clip(c, 0, 255).astype(np.uint8); Image.fromarray(c).save(f'{OUT}/{name}_c.webp', quality=q, method=4)
    nx, ny = normal(H, s); n = np.stack([nx * .5 + .5, ny * .5 + .5, np.clip(rough, .04, 1)], -1)
    Image.fromarray((n * 255).astype(np.uint8)).save(f'{OUT}/{name}_n.webp', quality=78, method=4); print(name)
def drips(h, w, seed, n=60, top=0.0, ln=.6):
    r = np.random.default_rng(seed); a = np.zeros((h, w))
    for _ in range(n):
        x = r.integers(w); y0 = int((top + r.random() * .15) * h); L = int(h * ln * r.random() ** 1.6); wd = r.uniform(1, 7)
        xs = np.cumsum(r.normal(0, .25, L)) + x
        for i in range(L):
            k = (1 - i / L) * r.uniform(.7, 1); lo = int(xs[i] - wd); 
            for q in range(lo, int(xs[i] + wd) + 1): a[(y0 + i) % h, q % w] = max(a[(y0 + i) % h, q % w], k * (1 - abs(q - xs[i]) / (wd + 1)))
    return gaussian_filter(a, 1.2, mode='wrap')

# ---------- стена: масляная краска снизу, побелка сверху ----------
def wall(name, paint, dark, white, seed, peel=1.0):
    h, w = 1024, 2048; y = np.linspace(3, 0, h)[:, None] * np.ones((1, w))   # высота, м
    big = fbm(h, w, seed, 2.2, hi=12); mid = fbm(h, w, seed + 1, 1.8, lo=4); fine = fbm(h, w, seed + 2, 1.0, lo=30)
    edge = 1.55 + .006 * mid; low = sm(edge + .004, edge - .004, y)
    stripe = sm(.028, .022, np.abs(y - 1.56 - .003 * mid))
    brush = fbm(h, w, seed + 3, 1.2, lo=8, ax=6, ay=.5)
    c = mix(col(h, w, white), col(h, w, np.array(white) * .8), sm(-1, 2, big)) + fine[..., None] * 3
    pc = mix(col(h, w, paint), col(h, w, dark), sm(-1.2, 2, big + mid * .4)) + brush[..., None] * 3
    c = c * (1 - low[..., None]) + pc * low[..., None]
    c = mix(c, col(h, w, np.array(dark) * .55), stripe)
    H = brush * .25 * low + fine * .35 * (1 - low) + mid * .6
    # отслоения: край загнут, под краской штукатурка, глубже — кирпичная пыль
    g = fbm(h, w, seed + 5, 1.75, lo=2) + .35 * fbm(h, w, seed + 6, 1.2, lo=20) + .55 * np.exp(-y / .35) + .35 * sm(2.5, 3, y)
    th = 1.25 / peel
    p1 = sm(th, th + .05, g); p2 = sm(th + .75, th + .85, g)
    rim = np.exp(-((g - th + .05) / .05) ** 2)
    plaster = col(h, w, [150, 138, 120]) + (fine * 7 + mid * 6)[..., None]; brick = col(h, w, [104, 74, 60]) + (fine * 10 + mid * 9)[..., None]
    c = mix(c, plaster, p1); c = mix(c, brick, p2); c = mix(c, c * .62, np.clip(rim * low + rim * .5, 0, 1) * .7)
    H = H * (1 - p1) - p1 * 5 - p2 * 6 + rim * 3 + fine * p1 * .9
    ck = cracks(h, w, 70, seed + 9, 1.3, .3); c = mix(c, col(h, w, [34, 30, 26]), ck * .85); H -= ck * 5
    # грязь и потёки
    d = drips(h, w, seed + 11, 90, 0, .8); d2 = drips(h, w, seed + 12, 60, .48, .4)
    grime = np.clip(sm(.55, 0, y) * (.55 + .25 * mid) + .5 * sm(.8, 2.4, big) + .35 * sm(2.6, 3, y), 0, 1)
    c = mix(c, col(h, w, [44, 36, 26]), np.clip(d * .55 + d2 * .5, 0, .8)); c = mix(c, col(h, w, [30, 26, 20]), grime * .72)
    r = np.where(low > .5, .34, .9) + .1 * mid * .4 + grime * .35 + p1 * .5; r = np.minimum(r, .96) - d * .22 * (1 - p1)
    save(name, c, H, r, 1.0)

def tiles(name, n, base, var, grout, seed, chip=.02, size=1024, rough=.16, grime=.6, gap=.035, second=None):
    h = w = size; s = size / n; yy, xx = np.mgrid[0:h, 0:w].astype(float); iy = (yy // s).astype(int); ix = (xx // s).astype(int)
    r = np.random.default_rng(seed); id_ = r.random((n, n)); tx = (xx % s) / s; ty = (yy % s) / s
    e = np.minimum(np.minimum(tx, 1 - tx), np.minimum(ty, 1 - ty)); t = sm(gap * .6, gap, e)
    mid = fbm(h, w, seed + 1, 1.8, lo=3); fine = fbm(h, w, seed + 2, 1, lo=40); big = fbm(h, w, seed + 3, 2.4, hi=10)
    c = col(h, w, base) * (1 + var * (id_[iy, ix] - .5))[..., None]
    if second is not None: c = np.where((((ix + iy) % 2) == 0)[..., None], c, col(h, w, second) * (1 + var * (id_[iy, ix] - .5))[..., None])
    c += (fine * 2.2 + mid * 3)[..., None]
    broken = (r.random((n, n)) < chip)[iy, ix] * 1.0; corner = sm(.95, 1.25, fbm(h, w, seed + 5, 1.6, lo=6) + .8 * (e < .12)) * (r.random((n, n)) < chip * 6)[iy, ix]
    miss = np.clip(broken * sm(-1.5, -.8, mid) + corner, 0, 1)
    tilt = (r.random((n, n)) - .5)[iy, ix] * (tx - .5) * 3 + (r.random((n, n)) - .5)[iy, ix] * (ty - .5) * 3
    H = t * 5 + tilt * 2.4 + sm(gap, gap * 3, e) * 1.4 + mid * .15; H = H * (1 - miss) + (fine * 1.1 - 1) * miss
    c = mix(col(h, w, grout) + (fine * 6)[..., None], c, t); c = mix(c, col(h, w, [112, 100, 84]) + (fine * 9)[..., None], miss)
    ck = cracks(h, w, 50, seed + 7, 1, .55) * t; c = mix(c, col(h, w, [40, 34, 28]), ck * .8); H -= ck * 2
    g = np.clip(sm(.05, 2, big + mid * .5) * grime + (1 - t) * .35 + (1 - sm(gap, gap * 4, e)) * .22, 0, .92)
    c = mix(c, col(h, w, [38, 31, 22]), g)
    save(name, c, H, rough + .1 * np.abs(mid) + g * .5 + miss * .6 + (1 - t) * .5, 1.0)

def lino(name, a, seed):
    h = w = 1024; mid = fbm(h, w, seed, 1.7, lo=3); fine = fbm(h, w, seed + 1, .8, lo=60); big = fbm(h, w, seed + 2, 2.4, hi=8)
    sp = fbm(h, w, seed + 3, .3, lo=90); c = col(h, w, a) + (mid * 5 + fine * 3)[..., None]; c = mix(c, col(h, w, np.array(a) * 1.45), sm(1.6, 2.2, sp) * .5); c = mix(c, col(h, w, np.array(a) * .5), sm(1.6, 2.2, -sp) * .5)
    seam = np.zeros((h, w)); seam[:, :4] = 1; seam[:3, :] = .8; seam = gaussian_filter(seam, 1, mode='wrap')
    scr = np.clip(sm(2.0, 3, fbm(h, w, seed + 4, .9, lo=20, ax=.25, ay=5)) + sm(2.0, 3, fbm(h, w, seed + 5, .9, lo=20, ax=4, ay=.3)), 0, 1)
    t = sm(1.75, 1.85, fbm(h, w, seed + 6, 1.8, lo=3)); rim = np.exp(-((fbm(h, w, seed + 6, 1.8, lo=3) - 1.72) / .06) ** 2)
    c = mix(c, col(h, w, [96, 90, 82]) + (fine * 10)[..., None], t); g = np.clip(sm(-.2, 2.2, big + mid * .4) * .7 + seam * .6, 0, .9)
    c = mix(c, col(h, w, [34, 28, 21]), g); c = mix(c, c * 1.35, scr * .5); H = mid * .35 + fine * .12 - t * 4 + rim * 2.6 - seam * 3 - scr * .6
    save(name, c, H, .38 + g * .35 + t * .5 + scr * .2 + .05 * mid, 1.1)

def concrete(name, a, seed, stain=.7, rough=.88):
    h = w = 1024; mid = fbm(h, w, seed, 1.8, lo=3); fine = fbm(h, w, seed + 1, .9, lo=40); big = fbm(h, w, seed + 2, 2.3, hi=9)
    c = col(h, w, a) + (mid * 8 + fine * 5)[..., None]; H = mid * 1.4 + fine * .7
    # разводы воды: кольца по изолиниям
    f = fbm(h, w, seed + 3, 2.6, hi=12); ring = np.exp(-((f - .9) / .05) ** 2) + .6 * np.exp(-((f - 1.25) / .04) ** 2); ins = sm(.85, 1.6, f)
    c = mix(c, col(h, w, [92, 66, 36]), np.clip(ring * .75 + ins * .5, 0, .9) * stain)
    p = fbm(h, w, seed + 5, 1.7, lo=3); pm = sm(1.5, 1.55, p); c = mix(c, col(h, w, [104, 96, 86]) + (fine * 9)[..., None], pm); H -= pm * 4.5; H += np.exp(-((p - 1.46) / .05) ** 2) * 2.6
    ck = cracks(h, w, 40, seed + 7, 1.4, .1); c = mix(c, col(h, w, [28, 24, 20]), ck * .85); H -= ck * 5; g = sm(.2, 2.3, big); c = mix(c, col(h, w, [36, 32, 26]), g * .6)
    save(name, c, H, rough - ins * .25 * stain + .05 * mid, 1.0)

def wood(name, a, b, seed, paint=None):
    h = w = 1024; x = fbm(h, w, seed, 1.6, lo=2, ax=.12, ay=2.4); g = fbm(h, w, seed + 1, 1.0, lo=20, ax=.1, ay=3.5); mid = fbm(h, w, seed + 2, 1.8, lo=3)
    v = np.sin((x * 1.6 + mid * .15) * 5) * .5 + .5; c = mix(col(h, w, a), col(h, w, b), np.clip(v * .6 + g * .16 + .2, 0, 1)); H = v * .5 + g * .55; r = .62 + .08 * g
    if paint is not None:
        fine = fbm(h, w, seed + 3, 1.0, lo=30); br = fbm(h, w, seed + 6, 1.1, lo=10, ax=.3, ay=5); q = fbm(h, w, seed + 4, 1.5, lo=4, ax=.45, ay=1.3); m = sm(1.05, 1.1, q + .25 * g)
        pc = col(h, w, paint) + (br * 3 + mid * 6)[..., None]; c = mix(pc, c * .8, m); H = br * .35 * (1 - m) - m * 3.5 + np.exp(-((q + .25 * g - 1.02) / .05) ** 2) * 2 + g * .3; r = .4 + m * .42 + .04 * mid
    grime = sm(-.1, 2.2, fbm(h, w, seed + 5, 2.3, hi=14)); c = mix(c, col(h, w, [32, 25, 17]), grime * .62); save(name, c, H, r + grime * .22, 1.0)

def metal(name, paint, seed, amount=1.0, rough=.36):
    h = w = 1024; mid = fbm(h, w, seed, 1.7, lo=4); fine = fbm(h, w, seed + 1, .8, lo=50); q = fbm(h, w, seed + 2, 1.55, lo=4) + .3 * fine * .4; th = 1.35 / amount
    m = sm(th, th + .06, q); halo = sm(th - .6, th, q); rust = mix(col(h, w, [70, 34, 18]), col(h, w, [138, 74, 34]), sm(-1, 1.5, mid + fine * .5)) + (fine * 9)[..., None]
    c = col(h, w, paint) + (mid * 4 + fine * 1.6)[..., None]; c = mix(c, c * [.86, .66, .46], halo * .55); c = mix(c, rust, m)
    d = drips(h, w, seed + 5, 45, 0, .5); d = np.maximum(d, np.roll(drips(h, w, seed + 6, 40, 0, .4), h // 2, 0)); c = mix(c, col(h, w, [96, 56, 28]), d * .5 * amount)
    g = sm(.1, 2.2, fbm(h, w, seed + 7, 2.2, hi=16)); c = mix(c, col(h, w, [30, 26, 20]), g * .55)
    save(name, c, mid * .2 + fine * .1 - m * 1.6 + fine * m * 1.1 + np.exp(-((q - th + .04) / .04) ** 2) * 1.7, rough + m * .5 + g * .28 + .05 * mid, 1.0)

def fabric(name, a, stripe, seed, stain=1.0):
    h = w = 1024; yy, xx = np.mgrid[0:h, 0:w]; weave = np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2); mid = fbm(h, w, seed, 2, lo=2); fine = fbm(h, w, seed + 1, .6, lo=80)
    fold = fbm(h, w, seed + 2, 2.6, lo=2, hi=26, ax=1, ay=.45); c = col(h, w, a) + (mid * 5 + fine * 5 + weave * 5)[..., None]
    if stripe: s = sm(.5, .62, np.sin(xx / w * np.pi * 2 * 9)); c = mix(c, col(h, w, stripe) + (weave * 5)[..., None], s * .8)
    f = fbm(h, w, seed + 3, 2.3, hi=14); ring = np.exp(-((f - .8) / .06) ** 2); ins = sm(.75, 2, f); c = mix(c, col(h, w, [94, 62, 30]), np.clip(ring * .6 + ins * .6, 0, .9) * stain)
    f2 = fbm(h, w, seed + 4, 2.1, hi=20); c = mix(c, col(h, w, [58, 14, 10]), sm(1.7, 2.1, f2) * .85 * stain); save(name, c, fold * 5 + weave * .5 + fine * .3, .93 - ins * .12 + 0 * mid, 1.0)

def skin(name, seed):
    h = w = 1024; mid = fbm(h, w, seed, 1.8, lo=4); fine = fbm(h, w, seed + 1, .8, lo=60); big = fbm(h, w, seed + 2, 2.3, hi=12); a, b, _ = voronoi(h, w, 5200, seed, (fbm(h, w, seed + 8, 2) * 5, fbm(h, w, seed + 9, 2) * 5)); cell = sm(0, 5, b - a)
    wr = fbm(h, w, seed + 3, 1.3, lo=10, ax=.4, ay=2.2); v = np.abs(fbm(h, w, seed + 4, 1.9, lo=3, hi=30)); vein = (1 - sm(0, .07, v)) * sm(-.3, .9, big)
    c = col(h, w, [196, 190, 178]) + (mid * 7 + fine * 3)[..., None]; c = mix(c, col(h, w, [150, 132, 122]), sm(0, 2, big) * .7); c = mix(c, col(h, w, [86, 78, 98]), vein * .55); c = mix(c, col(h, w, [92, 60, 52]), sm(1.4, 2.4, fbm(h, w, seed + 6, 1.8, lo=4)) * .7); c = mix(c * .82, c, cell)
    save(name, c, cell * .9 + wr * 1.2 + mid * .7 + vein * 1.6, .46 + .07 * mid + .06 * wr, 1.0)

# ---------- атлас декалей 4×4 (альфа) ----------
def decals():
    N = 2048; q = 512; im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); rg = np.random.default_rng(5)
    def put(i, rgb, a): 
        A = np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8); im.paste(Image.fromarray(A, 'RGBA'), ((i % 4) * q, (i // 4) * q))
    yy, xx = np.mgrid[0:q, 0:q].astype(float); R = np.hypot(xx - 256, yy - 256) / 256; fade = sm(1, .72, R)
    # 0,1 лужи крови; 2 след волочения; 3 отпечаток ладони; 4 копоть; 5 потёк; 6 трещина; 7 плесень; 8 бумаги…
    for i, s in ((0, 11), (1, 12)):
        f = fbm(q, q, s, 2.3, lo=1, hi=40) * .22 + (1 - R * 1.5); a = sm(.02, .07, f); spl = np.zeros((q, q))
        for _ in range(60): x, y, r = *(256 + rg.normal(0, 95, 2)), rg.uniform(1, 7); spl = np.maximum(spl, sm(r + 1, r - 1, np.hypot(xx - x, yy - y)))
        a = np.maximum(a, spl) * fade; put(i, mix(col(q, q, [66, 8, 6]), col(q, q, [26, 3, 3]), sm(.05, .5, f)), a * .93)
    st = fbm(q, q, 21, 1.2, lo=6, ax=.12, ay=5); a = sm(-.2, 1.2, st + .6 - np.abs(xx - 256) / 90) * sm(1, .8, np.abs(yy - 256) / 256); put(2, col(q, q, [58, 9, 7]), a * .85)
    def hand(ox, oy, sc, ang):
        a = np.zeros((q, q)); ca, sa = np.cos(ang), np.sin(ang); X = ((xx - ox) * ca + (yy - oy) * sa) / sc; Y = (-(xx - ox) * sa + (yy - oy) * ca) / sc
        a = np.maximum(a, sm(1.08, .92, np.hypot(X / 40, Y / 44)))
        for bx, by, an, L, r in ((-30, -34, -.28, 62, 10), (-11, -44, -.08, 78, 11), (10, -44, .06, 74, 11), (30, -34, .22, 58, 9.5), (-44, 8, -1.05, 50, 11)):
            dx, dy = np.sin(an), -np.cos(an); t = np.clip((X - bx) * dx + (Y - by) * dy, 0, L); a = np.maximum(a, sm(r + 1.5, r - 1.5, np.hypot(X - bx - dx * t, Y - by - dy * t)))
        return a * sm(-1.5, .2, fbm(q, q, 31, 1.6, lo=5) + .6)
    h1 = hand(256, 250, 1.5, .15); sl = np.zeros((q, q)); 
    for k in range(0, 150, 3): sl = np.maximum(sl, np.roll(h1, k, 0) * (1 - k / 150) * .55)
    put(3, col(q, q, [70, 9, 7]), np.maximum(h1 * .95, sl * sm(-1, 1, fbm(q, q, 33, 1, lo=8, ax=.1, ay=4))))
    put(4, col(q, q, [10, 9, 8]), sm(1, .1, R + .16 * fbm(q, q, 41, 2, lo=2)) * .9)
    d = drips(q, q, 51, 46, .02, .95); put(5, col(q, q, [40, 28, 16]), np.clip(d * 1.2, 0, 1) * sm(0, .15, xx / q) * sm(1, .85, xx / q) * .85)
    ck = cracks(q, q, 9, 61, 1.8, -3); put(6, col(q, q, [16, 14, 12]), ck * fade * sm(1, .5, R + .1 * fbm(q, q, 62, 2)))
    m = fbm(q, q, 71, 1.3, lo=6) * .35 + fbm(q, q, 72, .6, lo=40) * .2 + .75 - R * 1.25; put(7, col(q, q, [20, 25, 17]) + (fbm(q, q, 73, 1) * 6)[..., None], sm(0, .5, m) * .85)
    F = '/usr/share/fonts/truetype/dejavu/'; 
    def font(n, s):
        for p in (F + n, '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
            if os.path.exists(p): return ImageFont.truetype(p, s)
        return ImageFont.load_default(s)
    def paper(i, draw, bg=(206, 194, 162), wd=360, ht=490, ang=0, seed=0):
        p = Image.new('RGBA', (wd, ht), bg + (255,)); draw(ImageDraw.Draw(p), wd, ht); a = np.asarray(p).astype(float).copy()
        f = np.asarray(Image.fromarray((fbm(512, 512, 90 + seed, 2) * 30 + 128).clip(0, 255).astype(np.uint8)).resize((wd, ht))).astype(float); a[..., :3] *= (.62 + f / 330)[..., None]
        p = Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA').rotate(ang, expand=True, resample=Image.BICUBIC); c = Image.new('RGBA', (q, q), (0, 0, 0, 0)); c.paste(p, ((q - p.width) // 2, (q - p.height) // 2), p); im.paste(c, ((i % 4) * q, (i // 4) * q))
    def lines(d, w, h):
        d.text((30, 26), 'ЖУРНАЛ ДЕЖУРСТВ', font=font('DejaVuSerif-Bold.ttf', 24), fill=(40, 34, 40)); r = np.random.default_rng(3)
        for k in range(15):
            y = 78 + k * 26; x = 30
            while x < w - 60 - r.integers(60): L = r.integers(12, 46); d.line([(x + j, y + 5 * np.sin(j * .9 + k) * r.random()) for j in range(0, L, 2)], fill=(44, 46, 92), width=2); x += L + 9
    paper(8, lines, ang=0, seed=1)
    def sil(d, w, h):
        d.rectangle([10, 10, w - 10, h - 10], outline=(120, 30, 24), width=7); d.ellipse([w / 2 - 66, 66, w / 2 + 66, 206], fill=(228, 216, 188), outline=(40, 40, 46), width=4); d.rectangle([w / 2 - 72, 60, w / 2 + 72, 104], fill=(240, 236, 220), outline=(40, 40, 46), width=3); d.rectangle([w / 2 - 5, 66, w / 2 + 5, 98], fill=(150, 26, 20)); d.rectangle([w / 2 - 17, 77, w / 2 + 17, 87], fill=(150, 26, 20))
        d.rectangle([w / 2 - 9, 150, w / 2 + 9, 262], fill=(228, 200, 172), outline=(40, 40, 46), width=3); f = font('DejaVuSans-Bold.ttf', 42); d.text((w / 2, 322), 'СОБЛЮДАЙ', font=f, fill=(140, 26, 20), anchor='mm'); d.text((w / 2, 376), 'ТИШИНУ', font=font('DejaVuSans-Bold.ttf', 58), fill=(140, 26, 20), anchor='mm'); d.text((w / 2, 440), 'он слышит шаги', font=font('DejaVuSans.ttf', 19), fill=(60, 56, 60), anchor='mm')
    paper(9, sil, bg=(214, 200, 164), seed=2)
    def plan(d, w, h):
        d.text((w / 2, 34), 'ПЛАН ЭВАКУАЦИИ', font=font('DejaVuSans-Bold.ttf', 27), fill=(40, 60, 46), anchor='mm'); r = np.random.default_rng(8); d.rectangle([28, 150, w - 28, 186], outline=(40, 60, 46), width=3)
        for k in range(6): d.rectangle([28 + k * 51, 80, 28 + k * 51 + 49, 150], outline=(40, 60, 46), width=3); d.rectangle([28 + k * 51, 186, 28 + k * 51 + 49, 262], outline=(40, 60, 46), width=3)
        d.line([(50, 168), (w - 70, 168)], fill=(170, 34, 26), width=6); d.polygon([(w - 70, 156), (w - 44, 168), (w - 70, 180)], fill=(170, 34, 26))
        for k in range(7): d.line([(36, 310 + k * 22), (w - 40 - r.integers(90), 310 + k * 22)], fill=(80, 80, 80), width=3)
    paper(10, plan, bg=(216, 212, 192), seed=3)
    def kids(d, w, h):
        for k in range(6): x = 42 + k * 50; d.ellipse([x - 14, 190, x + 14, 218], outline=(40, 40, 60), width=4); d.line([(x, 218), (x, 280)], fill=(40, 40, 60), width=4); d.line([(x - 18, 238), (x + 18, 238)], fill=(40, 40, 60), width=4); d.line([(x, 280), (x - 14, 318)], fill=(40, 40, 60), width=4); d.line([(x, 280), (x + 14, 318)], fill=(40, 40, 60), width=4)
        for o in range(8): d.line([(278 + o, 330), (292 + o, 60)], fill=(20, 18, 20), width=5)
        d.ellipse([262, 34, 326, 112], fill=(236, 232, 224), outline=(20, 18, 20), width=5); d.text((w / 2, 400), 'раз два три\nчетыре пять', font=font('DejaVuSerif-Italic.ttf', 34), fill=(130, 24, 20), anchor='mm', align='center')
    paper(11, kids, bg=(220, 214, 196), seed=4)
    def file(d, w, h):
        d.rectangle([0, 0, w, h], fill=(150, 116, 74)); d.rectangle([40, 70, w - 40, 250], fill=(212, 200, 170)); d.text((w / 2, 104), 'ЛИЧНОЕ ДЕЛО', font=font('DejaVuSerif-Bold.ttf', 30), fill=(50, 40, 36), anchor='mm'); d.text((w / 2, 166), '№ 6', font=font('DejaVuSerif-Bold.ttf', 62), fill=(130, 26, 20), anchor='mm'); d.line([(60, 222), (w - 60, 222)], fill=(60, 50, 90), width=3)
    paper(12, file, bg=(150, 116, 74), seed=5)
    # 13 — окно лунного света на полу (переплёт), 14 — пять зарубок и шестая, 15 — мягкая тень
    m = np.zeros((q, q)); 
    for a0, a1 in ((60, 250), (262, 452)):
        for b0, b1 in ((40, 170), (182, 472)): m[b0:b1, a0:a1] = 1
    m = gaussian_filter(m, 9) * (.75 + .1 * fbm(q, q, 81, 2)); put(13, col(q, q, [150, 178, 220]), m)
    t = np.zeros((q, q)); im2 = Image.new('L', (q, q)); d = ImageDraw.Draw(im2); r = np.random.default_rng(4)
    for row in range(5):
        for g in range(3):
            x0 = 50 + g * 150; y0 = 40 + row * 92
            for k in range(5): d.line([(x0 + k * 17 + r.integers(-3, 3), y0), (x0 + k * 17 + r.integers(-4, 4), y0 + 58)], fill=255, width=4)
            if not (row == 4 and g == 2): d.line([(x0 - 8, y0 + 44), (x0 + 80, y0 + 12)], fill=255, width=4)
    t = gaussian_filter(np.asarray(im2) / 255., .8) * sm(-2, 0, fbm(q, q, 83, 1.2, lo=10)); put(14, col(q, q, [22, 17, 14]), t * .95)
    put(15, col(q, q, [0, 0, 0]), sm(1, .15, np.maximum(np.abs(xx - 256), np.abs(yy - 256)) / 256 * .8 + R * .25) * .9)
    im.save(f'{OUT}/decals.webp', quality=90, method=4); print('decals')

def cookie():
    q = 512; yy, xx = np.mgrid[0:q, 0:q].astype(float); R = np.hypot(xx - 256, yy - 256) / 256
    v = .10 * sm(1, .5, R) + .16 * sm(.72, .5, R) + .5 * np.exp(-(R / .27) ** 2) + .26 * np.exp(-(R / .10) ** 2) + .05 * np.exp(-((R - .44) / .03) ** 2) + .05 * np.exp(-((R - .3) / .02) ** 2)
    v *= 1 + .05 * fbm(q, q, 3, 2, hi=20); v *= sm(1, .8, R); c = np.dstack([v, v * (.95 + .03 * R), v * (.80 + .16 * R)]); Image.fromarray((c.clip(0, 1) * 255).astype(np.uint8)).save(f'{OUT}/cookie.webp', quality=95); print('cookie')

JOBS = [
 (wall, ('wall_green', (74, 104, 86), (48, 72, 60), (176, 170, 152), 100, 1.0)), (wall, ('wall_blue', (82, 104, 122), (52, 70, 86), (180, 176, 162), 200, 1.12)), (wall, ('wall_ochre', (134, 112, 72), (92, 74, 46), (178, 168, 144), 300, .95)),
 (tiles, ('tile_white', 8, (198, 202, 194), .16, (92, 84, 70), 400, .03)), (tiles, ('tile_floor', 10, (122, 70, 50), .3, (60, 52, 44), 500, .025, 1024, .3, .75, .04, (176, 160, 128))),
 (lino, ('lino', (112, 78, 52), 600)), (concrete, ('concrete', (116, 112, 104), 700)), (concrete, ('ceiling', (170, 164, 150), 800, .95, .94)),
 (wood, ('wood', (92, 60, 34), (142, 98, 58), 900)), (wood, ('wood_white', (92, 62, 38), (138, 98, 60), 950, (178, 174, 158))), (metal, ('enamel', (182, 182, 168), 1000, .9)), (metal, ('metal_green', (84, 100, 88), 1100, 1.05, .42)), (metal, ('rust', (104, 74, 52), 1200, 2.2, .7)),
 (fabric, ('mattress', (164, 152, 128), (84, 92, 116), 1300)), (fabric, ('cloth', (150, 146, 132), None, 1400, .8)), (skin, ('skin', 1500)), (decals, ()), (cookie, ())]
def run(j): j[0](*j[1])
if __name__ == '__main__':
    sel = [j for j in JOBS if len(sys.argv) < 2 or (j[1] and j[1][0] in sys.argv[1:]) or j[0].__name__ in sys.argv[1:]]
    with Pool(4) as p: p.map(run, sel, 1)
