"""Все звуки синтезируются. Монo, 32 кГц, mp3. Петли рендерятся с запасом 0,15 с по краям (loopStart/loopEnd в коде)."""
import os, subprocess, sys, tempfile
import numpy as np
from multiprocessing import Pool
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample
from scipy.io import wavfile
OUT = os.path.join(os.path.dirname(__file__), 'out/snd'); os.makedirs(OUT, exist_ok=True)
S = 32000; PI2 = 2 * np.pi
def T(d): return np.arange(int(d * S)) / S
def R(s): return np.random.default_rng(s)
def noi(d, s): return R(s).standard_normal(int(d * S))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=S, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=S, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=S, output='sos'), x)
def slow(d, f, s): n = int(d * f) + 4; k = R(s).standard_normal(n); return np.interp(np.arange(int(d * S)) / S * f, np.arange(n), k)
def ph(f): return np.cumsum(f) / S * PI2
def ex(d, tau, att=.002): t = T(d); return np.minimum(t / att, 1) * np.exp(-t / tau)
def add(a, b, at, g=1.): i = int(at * S); n = min(len(b), len(a) - i); a[i:i + n] += b[:n] * g; return a
def verb(x, d=1.8, wet=.35, s=1, dark=3500): ir = noi(d, s) * np.exp(-T(d) / (d / 5)); ir = lp(ir, dark); ir /= np.sqrt((ir ** 2).sum()); y = fftconvolve(np.pad(x, (0, len(ir))), ir)[:len(x) + len(ir)]; return np.pad(x, (0, len(ir))) * (1 - wet) + y * wet
def clip(x, k=1.): return np.tanh(x * k) / np.tanh(k)
def modes(d, fs, taus, gs, s=0): t = T(d); r = R(s); return sum(g * np.sin(PI2 * f * t + r.random() * 6) * np.exp(-t / tau) for f, tau, g in zip(fs, taus, gs))
def loop(f, L):   # f(d) → сигнал; делаем бесшовным кроссфейдом
    x = f(L + 1.0); n = int(L * S); c = S; w = np.linspace(0, 1, c); y = x[:n].copy(); y[:c] = x[:c] * np.sqrt(w) + x[n:n + c] * np.sqrt(1 - w); e = int(.15 * S); return np.concatenate([y[-e:], y, y[:e]])
def voice(f0, forms, d, s, rough=.3, breath=.2):
    """голос: импульсы с дрожанием через форманты"""
    f0 = f0 * (1 + .03 * slow(d, 28, s) * (1 + rough * 3) + .012 * slow(d, 90, s + 1)); p = ph(f0); src = (2 * ((p / PI2) % 1) - 1) + rough * (2 * ((p / PI2 * .5) % 1) - 1) + rough * .6 * np.sin(p * 1.5 + 3 * np.sin(ph(np.full(len(p), 71.))))
    src = src * (1 + rough * slow(d, 60, s + 3)) + breath * noi(d, s + 2); y = 0
    for f, q, g in forms: y = y + g * bp(src, f / q, min(f * q, S * .48), 1)
    return y
def step(surface, s):
    r = R(s); d = .34; hit = ex(d, .02) * np.sin(ph(np.linspace(120, 55, int(d * S)) * (1 + .1 * r.random()))) * .9; n = noi(d, s)
    if surface == 'tile': y = hit * .8 + bp(n, 900 + 300 * r.random(), 5200) * ex(d, .008) * .9 + bp(noi(d, s + 1), 2000, 9000) * ex(d, .045, .012) * .14; y = add(y, bp(noi(.12, s + 3), 700, 4200) * ex(.12, .007), .055 + .02 * r.random(), .5)
    elif surface == 'lino': y = hit + lp(n, 900) * ex(d, .022) * .7 + bp(noi(d, s + 1), 1500, 3800) * ex(d, .03, .02) * .10; y = add(y, lp(noi(.12, s + 3), 1200) * ex(.12, .014), .075, .45)
    elif surface == 'concrete':
        y = hit * .8 + bp(n, 400, 2600) * ex(d, .014) * .8
        for k in range(9): y = add(y, bp(noi(.03, s * 31 + k), 2500, 11000) * ex(.03, .003), .01 + .2 * r.random(), .22 * r.random())
    else: # босые тяжёлые ступни с подволакиванием
        d = .75; y = np.zeros(int(d * S)); y = add(y, ex(.4, .05) * np.sin(ph(np.linspace(75, 34, int(.4 * S)))), .16, 1.4); y = add(y, bp(noi(.2, s), 300, 2400) * ex(.2, .018), .16, .8); y = add(y, bp(noi(.16, s + 5), 700, 4200) * np.hanning(int(.16 * S)), 0, .10); y = add(y, bp(noi(.35, s + 6), 500, 3000) * np.hanning(int(.35 * S)) * (1 + .7 * slow(.35, 45, s)), .3, .12)
    return y
def creak(d, f, s, g=1.):
    v = np.clip(.5 + .5 * slow(d, 3, s), .08, 1.2) * np.hanning(int(d * S)) ** .4; rate = 18 + 90 * v; pulses = (np.diff(np.floor(ph(rate) / PI2), prepend=0) > 0) * (1 + .5 * slow(d, 30, s + 1)); y = 0
    for i, (k, q) in enumerate(((1, 1), (1.63, .7), (2.41, .5), (3.9, .25))):
        n = int(.07 * S); t = np.arange(n) / S; y = y + fftconvolve(pulses, np.sin(PI2 * f * k * t) * np.exp(-t / (.012 / k ** .4)))[:len(pulses)] * q
    return y * g * np.hanning(int(d * S)) ** .3
def boom(d=2., f=70, tau=.5): return ex(d, tau) * np.sin(ph(28 + (f - 28) * np.exp(-T(d) / .12)))
def slam(s, big=1): y = np.zeros(int(1.0 * S)); y = add(y, boom(.9, 130, .13), 0, 1.2 * big); y = add(y, bp(noi(.3, s), 150, 2200) * ex(.3, .03), 0, 1.3); y = add(y, modes(.6, [183, 311, 467, 742], [.12, .09, .06, .04], [.4, .3, .25, .2], s), 0); return add(y, bp(noi(.25, s + 1), 1500, 7000) * ex(.25, .025), .012, .35)
def shriek(d, s, f=520, up=1.5):
    t = T(d) / d; f0 = f * (1 + (up - 1) * np.sin(np.pi * np.clip(t * 1.25, 0, 1)) ** .6) * (1 - .35 * np.clip((t - .7) / .3, 0, 1)); y = voice(f0, [(850, 1.35, 1), (1500, 1.25, 1.1), (2900, 1.2, .9), (4200, 1.2, .6)], d, s, .95, .6)
    y2 = voice(f0 * .377, [(520, 1.5, 1), (1250, 1.3, .8), (2600, 1.3, .5)], d, s + 40, 1., .5); scr = np.sin(ph(2350 + 500 * slow(d, 14, s) + 900 * np.sin(ph(np.full(len(t), 97.))))) * .22; e = np.minimum(t * d / .018, 1) * np.clip((1 - t) / .3, 0, 1) ** .7
    y = y / y.std() + .8 * y2 / y2.std() + scr * 2.; return clip(y * e * (1 + .25 * slow(d, 33, s + 7)), 1.3)
def breath(d, s, f, rough=0): # один вдох-выдох
    y = np.zeros(int(d * S)); a = int(d * .42 * S); b = int(d * .46 * S); i = bp(noi(1, s)[:a] if a <= S else noi(a / S + .01, s)[:a], f * .8, f * 3.2) * np.hanning(a) ** 1.3; o = bp(noi(b / S + .01, s + 1)[:b], f * .5, f * 2.2) * np.hanning(b) ** 1.1
    if rough: o = o * (1 + rough * np.sign(np.sin(ph(24 + 5 * slow(b / S + .001, 5, s)[:b])))) + rough * .5 * voice(np.full(b, 46.), [(320, 1.6, 1), (900, 1.4, .5)], b / S + .00001, s, 1., .2)[:b] * np.hanning(b)
    y[:a] += i * .8; y[a + int(.03 * d * S):][:b] += o[:len(y) - a - int(.03 * d * S)]; return y
SND = {}
def snd(name, level=.9): return lambda f: SND.__setitem__(name, (f, level)) or f
for sf in ('tile', 'lino', 'concrete'):
    for k in range(4): SND[f'step_{sf}{k}'] = ((lambda sf=sf, k=k: step(sf, 10 + k * 7)), .8)
for k in range(4): SND[f'mstep{k}'] = ((lambda k=k: step('m', 90 + k * 7)), .95)
for k, (d, f) in enumerate(((1.7, 310), (2.4, 240), (1.2, 420))): SND[f'creak{k}'] = ((lambda d=d, f=f, k=k: creak(d, f, 200 + k)), .8)
snd('door_open')(lambda: add(add(np.zeros(int(1.5 * S)), bp(noi(.08, 1), 900, 5000) * ex(.08, .008) , 0, 1.) , creak(1.3, 285, 5), .08, 1.2))
snd('door_close')(lambda: add(add(np.zeros(int(1.5 * S)), creak(.7, 330, 7), 0, .6), slam(8, .5), .55, .7)); snd('door_slam', .98)(lambda: verb(slam(9, 1.4), 1.6, .3, 3))
@snd('locked')
def _(): 
    y = np.zeros(int(.75 * S)); 
    for k, a in enumerate((0, .13, .3, .41)): y = add(y, bp(noi(.1, 20 + k), 500, 4500) * ex(.1, .014) + modes(.1, [640, 1430, 2250], [.02, .012, .01], [.8, .6, .4], k), a, .8 + .2 * (k % 2))
    return y
snd('drawer')(lambda: add(bp(noi(.8, 30), 250, 2400) * np.hanning(int(.8 * S)) * (1 + .5 * slow(.8, 38, 3)) * .5, slam(31, .2)[:int(.2 * S)], .6, .6))
snd('pickup', .7)(lambda: add(bp(noi(.4, 32), 1500, 7000) * ex(.4, .05, .02) * .35, modes(.35, [980, 2110, 3390], [.05, .03, .02], [1, .6, .4], 1), .05)); snd('paper', .7)(lambda: hp(noi(.8, 33), 1800) * np.hanning(int(.8 * S)) * np.clip(slow(.8, 26, 34), 0, 3) ** 1.5)
snd('click', .7)(lambda: add(bp(noi(.12, 35), 1800, 9000) * ex(.12, .004), bp(noi(.08, 36), 900, 6000) * ex(.08, .005), .035, .7)); snd('locker_open')(lambda: verb(add(modes(.9, [210, 347, 596, 811, 1290], [.16, .12, .1, .07, .05], [1, .8, .6, .5, .4], 3) * .7, creak(.8, 520, 40), .05, .9), .8, .2)); snd('locker_close')(lambda: verb(modes(1., [150, 262, 431, 690, 1130], [.22, .18, .12, .08, .05], [1, .9, .7, .5, .4], 4) + bp(noi(1., 41), 300, 3000) * ex(1., .02) * 1.5, .8, .2))
@snd('gurney', .95)
def _():
    d = 2.6; w = np.clip(slow(d, 11, 50), -.3, 2); y = lp(noi(d, 51), 420) * .9 * np.linspace(.4, 1.3, int(d * S)) + bp(noi(d, 52), 1800, 6000) * .10 * (1 + w); sq = np.sin(ph(1750 + 260 * np.sin(ph(np.full(int(d * S), 5.2))) + 60 * slow(d, 20, 53))) * (np.sin(ph(np.full(int(d * S), 5.2))) > .2) * .22; y += sq
    for k in range(18): y = add(y, modes(.2, [420, 910, 1730, 2600], [.03, .03, .02, .02], [1, .8, .6, .5], k), R(54).random(18)[k] * 2.3, .16)
    y = add(np.pad(y, (0, S * 2)), slam(55, 1.5), 2.3, 2.2)
    for k in range(7): y = add(y, modes(1.2, np.array([233, 377, 612, 987, 1571, 2790]) * (1 + .1 * k), [.3, .25, .2, .15, .1, .07], [1, .9, .8, .7, .5, .4], k), 2.3 + k * .11 * (1 + .12 * k), 1.2 / (1 + k * .5))
    return verb(clip(y * .8), 2, .22, 6)
snd('glass', .97)(lambda: verb(add(slam(60, 1.2) * 1.2, modes(.8, [1320, 2210, 3470, 5110], [.1, .07, .05, .03], [.5, .5, .35, .3], 7), 0), 1.3, .22)); snd('clang', .95)(lambda: verb(modes(2.6, [174, 283, 451, 702, 1117, 1893, 2960], [.7, .6, .5, .35, .25, .15, .1], [1, .9, .9, .7, .6, .4, .3], 9) + bp(noi(2.6, 61), 500, 6000) * ex(2.6, .015) * 2, 2.4, .35))
snd('debris', .7)(lambda: verb(sum((add(np.zeros(int(1.6 * S)), modes(.15, [900 + 350 * k, 2100 + 190 * k], [.02, .015], [1, .7], k) + bp(noi(.15, 70 + k), 800, 6000) * ex(.15, .008), R(71).random(14)[k] ** 1.7 * 1.3, 1 / (1 + k * .15)) for k in range(14))), 1.4, .35)); snd('grab', .97)(lambda: verb(add(add(np.zeros(int(1.2 * S)), slam(63, 1.), 0, 1.), bp(noi(.8, 64), 900, 7000) * ex(.8, .12, .02), .02, .5), 1, .2))
snd('knock', .85)(lambda: verb(modes(.4, [96, 171, 268, 512], [.06, .045, .03, .018], [1, .8, .6, .35], 11) + lp(noi(.4, 65), 1500) * ex(.4, .008) * 1.3, 1.6, .4, 8, 2200)); snd('pop', .9)(lambda: verb(hp(noi(.6, 66), 1200) * ex(.6, .022, .0005) + modes(.6, [3100, 4700, 6900], [.04, .03, .02], [.3, .3, .2], 12) + boom(.6, 90, .08) * .8, 1.2, .3))
for k in range(3): SND[f'drip{k}'] = ((lambda k=k: verb(ex(.12, .018) * np.sin(ph(np.linspace(900 + 260 * k, 1900 + 300 * k, int(.12 * S)))), 1.9, .55, 20 + k, 6000)), .5)
for k in range(2): SND[f'moan{k}'] = ((lambda k=k: verb(sum(np.sin(ph((92 + 31 * k) * m * (1 + .05 * np.sin(ph(np.full(int(4.5 * S), .21 + .07 * k))) + .006 * slow(4.5, 7, 80 + k)))) / m ** 1.3 for m in (1, 2, 3, 4.02, 5.1)) * np.hanning(int(4.5 * S)) ** 1.5, 2.6, .5, 24, 1800)), .8)
snd('heart', .95)(lambda: add(lp(boom(.8, 62, .07), 160) * 1.2, lp(boom(.5, 54, .08), 140), .23, .85))
snd('breath_player', .7)(lambda: loop(lambda d: np.concatenate([breath(1.55 + .1 * (k % 2), 300 + 9 * k, 1150) for k in range(8)])[:int(d * S)], 9)); snd('breath_monster', .9)(lambda: loop(lambda d: np.concatenate([breath(3.0 + .3 * (k % 2), 340 + 9 * k, 520, .8) for k in range(8)])[:int(d * S)], 16)); snd('gasp', .85)(lambda: bp(noi(.8, 350), 900, 4800) * np.hanning(int(.8 * S)) ** .7 * np.linspace(.4, 1.3, int(.8 * S)))
snd('whisper', .7)(lambda: loop(lambda d: verb(sum(bp(noi(d, 360 + k), f, f * 1.7) * np.clip(slow(d, 7.5 + k, 370 + k), 0, 3) ** 1.6 for k, f in enumerate((480, 1050, 1900, 3300, 5200))) * np.clip(.5 + slow(d, .8, 380), .1, 2), 1.5, .4, 30)[:int(d * S)], 11))
def harm(d, fs, s, m=.004): return sum(np.sin(ph(f * (1 + m * slow(d, .6, s + i)))) * (.7 + .3 * slow(d, .3, s + 50 + i)) / (1 + i * .35) for i, f in enumerate(fs))
snd('drone', .8)(lambda: loop(lambda d: harm(d, [38, 38.6, 57.2, 76.5, 95, 114.3], 400) + lp(noi(d, 401), 130) * 5 * (1 + .4 * slow(d, .5, 402)) + bp(noi(d, 403), 300, 700) * .10 * np.clip(slow(d, .35, 404), 0, 2), 20))
snd('tension', .8)(lambda: loop(lambda d: sum(bp(2 * ((ph(f * (1 + .007 * slow(d, 5, 410 + i) + .004 * np.sin(ph(np.full(int(d * S), 5.3 + .37 * i))))) / PI2) % 1) - 1, 300, 3800) * np.clip(.7 + .5 * slow(d, .7, 430 + i), 0, 2) for i, f in enumerate((466.2, 493.9, 523.3, 698.5, 740, 987.8))) * .35 + harm(d, [49, 51.9, 98.4], 440) * .5, 15))
def chase(d):
    y = np.zeros(int(d * S) + S); b = .4
    for k in range(int(d / b)):
        q = k % 8; y = add(y, boom(.7, 95, .13), k * b, 1.3 if q in (0, 3, 6) else .55); y = add(y, bp(noi(.2, 450 + q), 300, 2600) * ex(.2, .03), k * b + (.2 if q % 2 else 0), .5)
        if q in (0, 5): y = add(y, bp(sum(2 * ((T(.7) * f) % 1) - 1 for f in (110, 116.5, 155.6, 164.8)), 200, 2600) * ex(.7, .22, .01), k * b, .42)
    return y[:int(d * S)] + harm(d, [55, 58.3], 460) * .35
snd('chase', .9)(lambda: loop(chase, 12.8)); snd('hum', .5)(lambda: loop(lambda d: sum(np.sin(PI2 * f * T(d)) * g for f, g in ((100, 1), (200, .6), (300, .35), (500, .2), (1100, .06))) + bp(noi(d, 470), 2500, 6000) * .04, 4)); snd('wind', .7)(lambda: loop(lambda d: bp(noi(d, 480), 160, 620) * np.clip(1 + .7 * slow(d, .5, 481), .1, 3) + bp(noi(d, 482), 700, 1100, 2) * .25 * np.clip(slow(d, .7, 483), 0, 2), 14)); snd('gen', .8)(lambda: loop(lambda d: sum(np.sin(PI2 * f * T(d) + 2 * np.sin(PI2 * 12.5 * T(d))) * g for f, g in ((25, .6), (50, 1), (100, .8), (150, .4), (250, .2))) + lp(noi(d, 490), 500) * .5, 6)); snd('lift', .8)(lambda: loop(lambda d: sum(np.sin(PI2 * f * T(d)) * g for f, g in ((48, 1), (96, .7), (193, .3))) + bp(noi(d, 495), 120, 900) * .45 * (1 + .5 * np.sin(PI2 * 3 * T(d))) + bp(noi(d, 496), 1500, 3500) * .03, 6)); snd('water', .6)(lambda: loop(lambda d: bp(noi(d, 497), 900, 5200) * (1 + .3 * slow(d, 20, 498)) + bp(noi(d, 499), 300, 900) * .6 * (1 + .5 * slow(d, 9, 500)), 6))
snd('power', .95)(lambda: verb(add(add(add(np.zeros(int(4.2 * S)), slam(501, 1.), 0, 1.3), clip(sum(np.sin(ph(np.minimum(14 + 40 * T(3.8), 50 + 0 * T(3.8)) * m)) / m for m in (1, 2, 3, 4, 6)) * np.clip(T(3.8) / 1.5, 0, 1) * np.clip((3.8 - T(3.8)) / 1.2, 0, 1)), .15, .8), slam(502, .8), 1.5, .9), 1.8, .25)); snd('ding', .8)(lambda: verb(modes(2.4, [830, 1662, 2500, 3340], [.7, .4, .25, .12], [1, .4, .25, .1], 1), 1.6, .3)); snd('lift_door', .9)(lambda: verb(add(bp(noi(2., 510), 200, 1800) * np.hanning(int(2. * S)) ** .4 * (1 + .6 * slow(2., 24, 511)) * .5 + creak(2., 190, 512) * .3, slam(513, .7), 1.65, 1.), 1.2, .2))
snd('ring', .8)(lambda: verb(np.concatenate([(np.sin(PI2 * 1180 * T(1.3)) + .8 * np.sin(PI2 * 1475 * T(1.3)) + .3 * np.sin(PI2 * 2950 * T(1.3))) * (.55 + .45 * np.sign(np.sin(PI2 * 21 * T(1.3)))) * np.minimum(1, (1.3 - T(1.3)) / .2), np.zeros(S // 4)]), 1.3, .3)); snd('riser', .85)(lambda: bp(noi(3.4, 520), 300, 5000) * np.linspace(0, 1, int(3.4 * S)) ** 2.5 * .7 + np.sin(ph(np.linspace(90, 560, int(3.4 * S)) + 12 * slow(3.4, 20, 521))) * np.linspace(0, 1, int(3.4 * S)) ** 2 * .6)
def stinger(s, d=2.2, f=520, up=1.5): y = np.zeros(int((d + .6) * S)); y = add(y, shriek(d, s, f, up), .01, 1.); y = add(y, boom(d, 110, .45), 0, 1.5); y = add(y, sum(2 * ((T(1.8) * f2 * (1 + .01 * k)) % 1) - 1 for k, f2 in enumerate((233, 246, 349, 370, 493, 523, 698, 739))) * ex(1.8, .4) * .16, 0); return verb(clip(add(y, hp(noi(.5, s), 900) * ex(.5, .06), 0, .8), 1.5), 2, .22, 40)
snd('scare0', 1.)(lambda: stinger(600)); snd('scare1', 1.)(lambda: stinger(620, 1.6, 700, 1.25)); snd('scare2', 1.)(lambda: stinger(640, 2.8, 390, 2.1)); snd('hit', .97)(lambda: verb(clip(boom(1.8, 120, .5) * 1.5 + sum(2 * ((T(1.8) * f) % 1) - 1 for f in (87, 92, 131, 138, 185)) * ex(1.8, .5) * .2 + bp(noi(1.8, 650), 200, 5000) * ex(1.8, .05), 1.4), 2.4, .3, 41)); snd('screech', .95)(lambda: verb(shriek(1.5, 660, 330, 1.8), 2.2, .4, 42)); snd('growl', .9)(lambda: verb(voice(np.interp(T(1.9), [0, .5, 1.9], [44, 62, 36]), [(280, 1.6, 1), (720, 1.4, .8), (1900, 1.4, .35)], 1.9, 670, 1., .4) * np.hanning(int(1.9 * S)) ** .6, 1.6, .3, 43)); snd('click_throat', .8)(lambda: verb(sum(add(np.zeros(int(1.5 * S)), modes(.05, [610, 1240, 2380], [.008, .006, .004], [1, .8, .5], k), sum(.03 + .085 * np.exp(-((j - 8) / 5.) ** 2) for j in range(k)), .6 + .4 * np.sin(k)) for k in range(18)), 1.4, .35, 44))
def run(n):
    f, lv = SND[n]; y = np.nan_to_num(np.asarray(f(), float)); y = hp(y, 25); e = int(.004 * S)
    if n not in LOOPS: y[:16] *= np.linspace(0, 1, 16); y[-e * 5:] *= np.linspace(1, 0, e * 5); a = np.abs(y); k = np.nonzero(a > a.max() * .0015)[0][-1]; y = y[:k + e]
    y = y / np.abs(y).max() * lv; w = f'{tempfile.gettempdir()}/{n}.wav'; wavfile.write(w, S, (y * 32600).astype(np.int16)); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w, '-codec:a', 'libmp3lame', '-b:a', '64k' if n in LOOPS else '80k', f'{OUT}/{n}.mp3'], check=True); os.remove(w); return f'{n} {len(y) / S:.2f}s rms {np.sqrt((y ** 2).mean()):.3f}'
LOOPS = {'breath_player', 'breath_monster', 'whisper', 'drone', 'tension', 'chase', 'hum', 'wind', 'gen', 'lift', 'water'}
if __name__ == '__main__':
    with Pool(4) as p: print('\n'.join(p.map(run, [n for n in SND if len(sys.argv) < 2 or n in sys.argv[1:]], 1)))
    import base64, json; json.dump({n: base64.b64encode(open(f'{OUT}/{n}.mp3', 'rb').read()).decode() for n in SND}, open(os.path.join(os.path.dirname(__file__), '../public/assets/snd.json'), 'w'))
