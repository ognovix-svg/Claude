"""Санитар: тело собирается из сглаженных объёмов (SDF), поверхность — marching cubes, веса — по расстоянию до костей."""
import json, os, numpy as np, fast_simplification
from skimage.measure import marching_cubes
OUT = os.path.join(os.path.dirname(__file__), '../public/assets'); V = np.array
J = {'hips': (0,1.2,0), 'spine': (0,1.42,-.01), 'chest': (0,1.66,-.02), 'neck': (0,1.96,.0), 'head': (0,2.07,.03),
     'armL': (.215,1.86,-.01), 'foreL': (.30,1.40,-.03), 'handL': (.335,.93,.03), 'fingL': (.345,.80,.045), 'legL': (.10,1.16,0), 'shinL': (.115,.63,.02), 'footL': (.12,.10,-.02)}
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'armL': 'chest', 'foreL': 'armL', 'handL': 'foreL', 'fingL': 'handL', 'legL': 'hips', 'shinL': 'legL', 'footL': 'shinL'}
for k in list(J):
    if k.endswith('L'): x, y, z = J[k]; J[k[:-1] + 'R'] = (-x, y, z); q = PARENT[k]; PARENT[k[:-1] + 'R'] = q[:-1] + 'R' if q.endswith('L') else q
NAMES = list(J); END = {'head': (0,2.38,.03), 'fingL': (.35,.50,.06), 'fingR': (-.35,.50,.06), 'footL': (.13,.03,.2), 'footR': (-.13,.03,.2), 'hips': (0,1.42,0), 'spine': (0,1.66,-.02), 'chest': (0,1.94,0), 'neck': (0,2.07,.03),
     'armL': J['foreL'], 'armR': J['foreR'], 'foreL': J['handL'], 'foreR': J['handR'], 'handL': J['fingL'], 'handR': J['fingR'], 'legL': J['shinL'], 'legR': J['shinR'], 'shinL': J['footL'], 'shinR': J['footR']}
def cone(p, a, b, r1, r2):
    a, b = V(a, float), V(b, float); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (r1 + (r2 - r1) * t)
def ell(p, c, r): q = (p - V(c, float)) / V(r, float); k = np.linalg.norm(q, axis=-1); return (k - 1) * min(r)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def mir(p): q = p.copy(); q[..., 0] = np.abs(q[..., 0]); return q
def lump(p, f, s=0): return np.sin(p[..., 0] * f + s) * np.sin(p[..., 1] * f * 1.1 + 1.3 + s) * np.sin(p[..., 2] * f * .9 + 2.1)
def body(p):
    m = mir(p); d = ell(m, (0,1.72,-.02), (.165,.26,.115)); d = smin(d, ell(m, (0,1.36,-.01), (.12,.2,.085)), .08); d = smin(d, ell(m, (0,1.19,0), (.15,.1,.1)), .07)
    d += .007 * np.sin(m[..., 1] * 105 + m[..., 0] * 22) * np.exp(-((m[..., 1] - 1.66) / .14) ** 2)
    d = smin(d, cone(m, (.04,1.9,.02), (.215,1.88,-.01), .026, .05), .05); d = smin(d, cone(m, J['armL'], J['foreL'], .046, .03), .05); d = smin(d, ell(m, J['foreL'], (.038,.042,.04)), .03); d = smin(d, cone(m, J['foreL'], J['handL'], .034, .021), .025)
    d = smin(d, ell(m, (.338,.865,.038), (.022,.07,.045)), .025)
    for i, (z, L, sp) in enumerate(((-.002,.27,-.02), (.024,.33,-.004), (.05,.34,.012), (.075,.29,.03))):   # пальцы вдвое длиннее человеческих
        a = (.342,.82,z); b = (.35 + .008 * i,.82 - L * .48,z + sp * .7); c = (.334,.82 - L,z + sp + .02); d = smin(d, cone(m, a, b, .0125, .0098), .012); d = smin(d, ell(m, b, (.0125,.014,.0125)), .008); d = smin(d, cone(m, b, c, .0095, .0035), .006)
    d = smin(d, cone(m, (.33,.88,.07), (.305,.74,.125), .013, .004), .014)
    d = smin(d, cone(m, J['legL'], J['shinL'], .07, .042), .05); d = smin(d, ell(m, J['shinL'], (.047,.055,.052)), .03); d = smin(d, cone(m, J['shinL'], J['footL'], .042, .026), .03); d = smin(d, ell(m, (.125,.045,.065), (.042,.04,.13)), .03)
    d = smin(d, cone(m, (0,1.9,-.01), (0,2.08,.012), .05, .042), .05)
    for s in (.022,): d = smin(d, cone(m, (s + .02,1.93,.03), (s + .012,2.09,.035), .011, .009), .012)
    return d + .0022 * lump(p, 60)
def coat(p):
    m = mir(p); y = p[..., 1]; ang = np.arctan2(p[..., 0], p[..., 2]); fold = np.clip((1.75 - y) / 1.0, 0, 1)
    rx = .2 + .085 * np.clip((1.45 - y) / .9, 0, 1); rz = .145 + .1 * np.clip((1.45 - y) / .9, 0, 1); tz = -.01
    r = np.sqrt((p[..., 0] / rx) ** 2 + ((p[..., 2] - tz) / rz) ** 2); t = (r - 1) * np.minimum(rx, rz); t = smax(t, y - 1.93, .06)
    t = t + fold * (.016 * np.sin(ang * 7 + y * 3.2 + 1.2 * np.sin(y * 5)) + .010 * np.sin(ang * 13 - y * 7)) + .006 * lump(p, 26)
    sl = cone(m, (.185,1.875,-.01), J['foreL'], .064, .05); s2 = cone(m, J['foreL'], (.327,1.03,.018), .049, .058); s2 = np.maximum(s2, -(((m - V((.327,1.05,.018))) @ V((.05,-.98,.08)))) * -1); sl = smin(sl, s2, .04) + .0065 * lump(p, 34, .7) + .004 * np.sin(y * 31 + 26 * m[..., 2] + 5 * np.sin(m[..., 0] * 40)) + .0025 * lump(p, 71)
    d = smin(t, sl, .045); d = smin(d, cone(m, (0,1.92,-.05), (.075,1.9,.045), .035, .028), .03)
    hem = .62 + .035 * np.sin(ang * 5 + 1) + .03 * np.sin(ang * 11) + .02 * np.sin(ang * 23 + 2); d = np.maximum(d, hem - y)
    ins = np.maximum(d + .011, -(1e9 * (y > 1.84))); cuff = np.linalg.norm(m - V((.33,.99,.02)), axis=-1) - .052
    slit = np.maximum(np.abs(p[..., 0] - .012 - .02 * np.sin(y * 6)) - .006 - .05 * np.clip((1.1 - y) / .5, 0, 1), -p[..., 2]); d = np.maximum(d, -np.maximum(slit, y - 1.86))
    d = np.maximum(d, -(np.maximum(t + .012, y - 1.8))); return np.maximum(d, -cuff)
def skull(p):
    m = mir(p); d = ell(m, (0,2.235,.0), (.086,.125,.108)); d = smin(d, ell(m, (0,2.13,.045), (.058,.075,.062)), .05); d = smin(d, ell(m, (.05,2.185,.055), (.03,.02,.034)), .03); d = smin(d, cone(m, (0,2.09,.0), (0,2.0,.0), .046, .042), .04); return d
def face(p):   # лица нет: только намёк на глазницы и переносицу, кожа натянута
    m = mir(p); d = skull(p); d = smax(d, -ell(m, (.036,2.222,.118), (.027,.02,.03)), .022); d = smin(d, cone(m, (0,2.225,.098), (0,2.175,.112), .006, .011), .022); d = smax(d, -ell(m, (0,2.115,.122), (.034,.006,.016)), .016); return d + .0011 * lump(p, 95)
def base2(p):  # челюсть вывернута вниз
    m = mir(p); d = ell(m, (0,2.245,0), (.086,.125,.108)); d = smin(d, ell(m, (0,2.02,.052), (.056,.05,.062)), .04); d = smin(d, cone(m, (.062,2.2,.045), (.046,2.02,.05), .021, .017), .03); d = smin(d, cone(m, (0,2.1,-.02), (0,1.98,-.02), .05, .045), .05); return d
def scream(p):
    m = mir(p); d = base2(p); d = smax(d, -ell(m, (.036,2.243,.105), (.026,.031,.042)), .012); mouth = ell(m, (0,2.105,.09), (.046,.092,.085)); d = smax(d, -mouth, .012)
    for i, x in enumerate((.012,.031)): d = smin(d, cone(m, (x,2.19,.093 - x * .5), (x * .8 + .004,2.03,.098 - x * .3), .0024 + .0008 * i, .0018), .006)   # нити кожи поперёк рта
    for i in range(5):
        x = .005 + i * .0095; z = .1 - x * x * 14; d = np.minimum(d, cone(m, (x,2.192 - x * .28,z - .012), (x,2.166 - x * .22 - .006 * (i % 2),z - .008), .0052, .0016)); d = np.minimum(d, cone(m, (x * .92,2.024 + x * .3,z - .004), (x * .92,2.05 + x * .2 + .006 * (i % 2),z - .002), .0048, .0015))
    d = smin(d, cone(m, (.028,2.29,.1), (.052,2.275,.082), .007, .008), .015); return d + .0014 * lump(p, 90) + .0016 * np.sin(p[..., 1] * 260) * (mouth < .03)
def mesh(f, lo, hi, h, target, skin_of, col=None):
    ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v, t, _, _ = marching_cubes(f(g), 0, spacing=(h,) * 3); v = v + V(lo)
    v, t = fast_simplification.simplify(v.astype('f4'), t.astype('i4'), target_count=target, agg=4); v = v.astype(float)
    e = h * .6; n = np.stack([f(v + V(d) * e) - f(v - V(d) * e) for d in np.eye(3)], -1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; fl = np.einsum('ij,ij->i', np.cross(b - a, c - a), n[t[:, 0]]) < 0; t[fl] = t[fl][:, ::-1]
    ao = np.zeros(len(v)); 
    for k, s in enumerate((.012,.03,.06,.1)): ao += np.clip(s - f(v + n * s), 0, s) / s * (.42 / 1.45 ** k)
    ao = np.clip(1 - ao, .08, 1); cl = np.stack([ao] * 3, 1); cl = col(v, cl) if col else cl
    w = np.full((len(v), len(NAMES)), 0.)
    for i, nme in enumerate(NAMES):
        if nme not in skin_of: continue
        a, b = V(J[nme], float), V(END[nme], float); d = b - a; q = np.clip(((v - a) @ d) / (d @ d), 0, 1); dist = np.linalg.norm(v - a - q[:, None] * d, axis=1); w[:, i] = 1 / (dist + skin_of[nme]) ** 5
        if nme.endswith('L'): w[:, i] *= np.clip(v[:, 0] / .05 + .5, 0, 1)
        if nme.endswith('R'): w[:, i] *= np.clip(-v[:, 0] / .05 + .5, 0, 1)
    ix = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, ix, 1); ww /= ww.sum(1, keepdims=True) + 1e-12; print(len(v), len(t)); return dict(p=v, n=n, c=cl, i=t, si=ix, sw=ww)
all_ = {n: .02 for n in NAMES}
def dark(b, k):
    def f(v, c): d = np.clip(-b(v) / k, 0, 1)[:, None]; return c * ((1 - d) + d * V([[.10,.012,.01]]))
    return f
teeth = lambda v, c: dark(base2, .022)(v, c)
P = {'body': mesh(body, (-.45,-.02,-.2), (.45,2.12,.28), .0085, 17000, {k: v for k, v in all_.items() if k != 'head'}),
     'coat': mesh(coat, (-.46,.5,-.34), (.46,1.98,.34), .0105, 15000, {'hips': .03, 'spine': .02, 'chest': .02, 'armL': .01, 'armR': .01, 'foreL': .01, 'foreR': .01, 'legL': .07, 'legR': .07}),
     'face': mesh(face, (-.12,1.98,-.13), (.12,2.38,.16), .0038, 6000, {'head': .001, 'neck': .03}), 'scream': mesh(scream, (-.12,1.95,-.13), (.12,2.39,.17), .003, 15000, {'head': .001}, teeth)}
buf = b''; head = {'bones': [{'n': n, 'p': NAMES.index(PARENT[n]) if PARENT[n] else -1, 'pos': list(J[n])} for n in NAMES], 'parts': {}}
for k, m in P.items():
    r = {'nv': len(m['p']), 'ni': m['i'].size, 'off': {}}
    for a, d, t in (('p', m['p'], '<f4'), ('n', np.round(m['n'] * 127), 'i1'), ('c', np.round(np.clip(m['c'], 0, 1) * 255), 'u1'), ('si', m['si'], 'u1'), ('sw', np.round(m['sw'] * 255), 'u1'), ('i', m['i'], '<u4')):
        if a == 'n' or a == 'c': d = np.concatenate([d, np.zeros((len(d), 1))], 1)
        while len(buf) % 4: buf += b'\0'
        r['off'][a] = len(buf); buf += np.asarray(d).astype(t).tobytes()
    head['parts'][k] = r
import base64; head['b'] = base64.b64encode(buf).decode(); json.dump(head, open(f'{OUT}/monster.json', 'w')); print(len(buf) / 1e6, 'MB')
