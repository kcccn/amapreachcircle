"""CW4 原创合成音效包（numpy + scipy，零外部素材）。

用法: python scripts/cw4_make_sfx.py  ->  public/cw4/sfx/*.wav
"""
from pathlib import Path
import shutil

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public" / "cw4" / "sfx"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def t_axis(sec):
    return np.arange(int(SR * sec)) / SR


def bp(x, lo, hi, order=4):
    return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)


def hp(x, f, order=4):
    return sosfilt(butter(order, f, btype="high", fs=SR, output="sos"), x)


def lp(x, f, order=4):
    return sosfilt(butter(order, f, btype="low", fs=SR, output="sos"), x)


def env_exp(n, decay):
    return np.exp(-np.arange(n) / SR / decay)


def fade(x, fin=0.002, fout=0.01):
    a, b = int(SR * fin), int(SR * fout)
    x = x.copy()
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def save(name, x, peak=0.89):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    m = np.max(np.abs(x)) or 1
    x = x / m * peak
    wavfile.write(OUT / f"{name}.wav", SR, (x * 32767).astype(np.int16))
    print("wrote", name, f"{len(x) / SR:.2f}s")


def noise(sec):
    return rng.standard_normal(int(SR * sec))


def sweep_sine(f0, f1, sec, curve="exp"):
    t = t_axis(sec)
    if curve == "exp":
        f = f0 * (f1 / f0) ** (t / sec)
    else:
        f = f0 + (f1 - f0) * t / sec
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


# ---------- 点击 / 计数 ----------
def click(freq, sec=0.045, decay=0.008, noise_amt=0.35):
    t = t_axis(sec)
    tone = np.sin(2 * np.pi * freq * t) + 0.4 * np.sin(2 * np.pi * freq * 2.71 * t)
    n = hp(noise(sec), 2500) * noise_amt
    return fade((tone + n) * env_exp(len(t), decay), 0.0005, 0.005)


save("tick_hi", click(3200), 0.7)
save("tick_lo", click(1400, decay=0.012), 0.7)
save("key_type", fade(bp(noise(0.03), 1800, 6000) * env_exp(int(SR * 0.03), 0.006)), 0.55)

# 秒表咔哒：两声金属双击
sw = np.zeros(int(SR * 0.16))
c1 = click(4200, 0.05, 0.006, 0.6)
sw[: len(c1)] += c1
sw[int(SR * 0.055): int(SR * 0.055) + len(c1)] += click(3600, 0.05, 0.007, 0.6)
save("stopwatch", sw, 0.8)


# ---------- whoosh ----------
def whoosh(sec, lo0, hi0, lo1, hi1, peak_at=0.6):
    n = noise(sec)
    t = t_axis(sec)
    out = np.zeros_like(n)
    seg = 512
    for i in range(0, len(n), seg):
        p = i / len(n)
        lo = lo0 + (lo1 - lo0) * p
        hi = hi0 + (hi1 - hi0) * p
        out[i: i + seg] = bp(n[max(0, i - 2048): i + seg], lo, hi, 2)[-len(n[i: i + seg]):]
    e = np.where(t < sec * peak_at, (t / (sec * peak_at)) ** 2, np.exp(-(t - sec * peak_at) / (sec * 0.18)))
    return fade(out * e, 0.003, 0.03)


save("whoosh_s", whoosh(0.38, 300, 1500, 1800, 7000, 0.55))
save("whoosh_l", whoosh(0.95, 150, 900, 1200, 6500, 0.7))
save("swipe_blur", whoosh(0.22, 1500, 4000, 4000, 11000, 0.45), 0.7)


# ---------- 低频冲击 ----------
def sub_boom(sec=1.4, f0=78, f1=32):
    body = sweep_sine(f0, f1, sec) * env_exp(int(SR * sec), 0.45)
    trans = lp(noise(0.04), 1800) * env_exp(int(SR * 0.04), 0.008)
    out = body.copy()
    out[: len(trans)] += trans * 0.8
    return fade(np.tanh(out * 1.6), 0.0005, 0.08)


save("sub_boom", sub_boom())


def metal_impact():
    sec = 1.3
    t = t_axis(sec)
    partials = [(187, 1.0, 0.5), (433, 0.7, 0.35), (811, 0.5, 0.22), (1377, 0.35, 0.15), (2210, 0.25, 0.09)]
    x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / d) for f, a, d in partials)
    x += hp(noise(sec), 1500) * np.exp(-t / 0.05) * 0.9
    x += sub_boom(sec, 70, 35) * 0.9
    return fade(np.tanh(x * 1.3), 0.0005, 0.06)


save("metal_impact", metal_impact())


def glitch():
    sec = 0.32
    n = int(SR * sec)
    out = np.zeros(n)
    pos = 0
    while pos < n:
        L = int(SR * rng.uniform(0.008, 0.035))
        kind = rng.integers(0, 3)
        tt = np.arange(L) / SR
        if kind == 0:
            seg = np.sign(np.sin(2 * np.pi * rng.uniform(200, 2400) * tt))
        elif kind == 1:
            seg = np.round(rng.standard_normal(L) * 3) / 3
        else:
            seg = np.zeros(L)
        out[pos: pos + L] = seg[: max(0, min(L, n - pos))]
        pos += L
    return fade(out * 0.8, 0.001, 0.02)


save("glitch", glitch(), 0.7)


def riser(sec):
    t = t_axis(sec)
    p = t / sec
    n = noise(sec)
    out = np.zeros_like(n)
    seg = 1024
    for i in range(0, len(n), seg):
        c = 400 + 7000 * (i / len(n)) ** 2
        out[i: i + seg] = bp(n[max(0, i - 2048): i + seg], c * 0.7, min(c * 1.4, 20000), 2)[-len(n[i: i + seg]):]
    saw = sweep_sine(110, 880, sec) + 0.5 * sweep_sine(165, 1320, sec)
    x = (out * 0.9 + saw * 0.35) * p ** 2.2
    x[-int(SR * 0.004):] *= np.linspace(1, 0, int(SR * 0.004))
    return x


save("riser_2bar", riser(3.5))
save("riser_1bar", riser(1.75))

rv = whoosh(0.8, 150, 900, 1200, 6500, 0.7)[::-1]
rv[-int(SR * 0.01):] *= np.linspace(1, 0, int(SR * 0.01))
save("reverse_suck", rv)

shock = sub_boom(1.6, 90, 30)
wl = whoosh(0.9, 200, 1200, 2000, 9000, 0.12)
shock[: len(wl)] += wl * 0.7
save("shockwave", shock)

# 盖章：低频 thud + 纸面 click
st = sub_boom(0.5, 120, 60) * 0.8
pc = bp(noise(0.06), 800, 5000) * env_exp(int(SR * 0.06), 0.01)
st[: len(pc)] += pc
save("stamp", st)

# 划掉：粗糙刮擦
scr = bp(noise(0.24), 900, 4000) * np.sin(np.linspace(0, np.pi, int(SR * 0.24))) ** 0.5
scr *= 1 + 0.6 * np.sign(np.sin(2 * np.pi * 38 * t_axis(0.24)))
save("strike", fade(scr), 0.7)


def spark():
    sec = 0.9
    n = int(SR * sec)
    out = np.zeros(n)
    for _ in range(140):
        pos = int(abs(rng.normal(0.05, 0.22)) * SR)
        if pos >= n - 400:
            continue
        L = int(SR * rng.uniform(0.001, 0.004))
        out[pos: pos + L] += rng.standard_normal(L) * rng.uniform(0.3, 1)
    out = hp(out, 2500)
    out += metal_impact()[:n] * 0.5
    return fade(out, 0.0005, 0.1)


save("spark", spark())


def plane_flyby():
    sec = 2.6
    t = t_axis(sec)
    n = noise(sec)
    out = np.zeros_like(n)
    seg = 1024
    for i in range(0, len(n), seg):
        p = i / len(n)
        c = 1800 - 1300 * p
        out[i: i + seg] = bp(n[max(0, i - 2048): i + seg], c * 0.5, c * 1.6, 2)[-len(n[i: i + seg]):]
    e = np.exp(-((t - sec * 0.35) ** 2) / (2 * (sec * 0.18) ** 2))
    hum = sweep_sine(420, 260, sec, "lin") * 0.25
    left = (out + hum) * e * np.clip(1.2 - t / sec, 0.2, 1)
    right = (out + hum) * e * np.clip(0.2 + t / sec, 0.2, 1)
    return np.stack([fade(left, 0.01, 0.1), fade(right, 0.01, 0.1)], axis=1)


save("plane_flyby", plane_flyby())


def ping():
    sec = 0.9
    t = t_axis(sec)
    x = np.sin(2 * np.pi * 1568 * t) * np.exp(-t / 0.25) + 0.4 * np.sin(2 * np.pi * 3136 * t) * np.exp(-t / 0.12)
    return fade(x, 0.001, 0.05)


save("ping", ping(), 0.6)


def hit():
    """中等强度拍点打击：kick + snare 噪声。"""
    sec = 0.5
    k = sweep_sine(160, 45, sec) * env_exp(int(SR * sec), 0.12)
    s = bp(noise(sec), 1200, 7000) * env_exp(int(SR * sec), 0.07)
    return fade(np.tanh((k + s * 0.7) * 1.4), 0.0005, 0.04)


save("hit", hit())

# 复用 v3 已有的民航叮咚与微信提示音
old = Path(__file__).resolve().parents[1] / "public" / "commute_wars" / "sfx"
for nm in ("chime", "wechat_pop"):
    shutil.copy(old / f"{nm}.wav", OUT / f"{nm}.wav")
    print("copied", nm)
