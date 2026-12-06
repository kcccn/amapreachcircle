"""原创 BGM 作曲脚本（纯合成，无采样，CC0）。

结构：92 BPM，和弦 Am - F - C - G（每小节一个和弦）循环。
声部：pad、低音、拨弦琶音、钟琴旋律、底鼓、踩镲、上扬音。
各声部的音量随时间曲线变化，对应分镜 v2 的情绪：
  钩子(悬念) -> 口径(平静) -> 总览(展开) -> 前十(递进到高点) -> 反常识(回落) -> 结尾(淡出)

用法：python -X utf8 script/compose_bgm.py [总时长秒数，默认 330]
输出：audio/bgm_v2.wav（48kHz 立体声）
"""
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve, butter, sosfilt

SR = 48000
BPM = 92
BEAT = 60 / BPM
BAR = BEAT * 4
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "audio" / "bgm_v2.wav"
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 330.0
rng = np.random.default_rng(7)

# ---------- 乐理 ----------
def mid2hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)

# 和弦（MIDI）：Am, F, C, G
CHORDS = [
    {"root": 45, "tones": [57, 60, 64]},  # A2 / A3 C4 E4
    {"root": 41, "tones": [57, 60, 65]},  # F2 / A3 C4 F4
    {"root": 48, "tones": [55, 60, 64]},  # C3 / G3 C4 E4
    {"root": 43, "tones": [55, 59, 62]},  # G2 / G3 B3 D4
]
# A 小调五声音阶（用于旋律）
PENTA = [69, 72, 74, 76, 79, 81, 84]  # A4 C5 D5 E5 G5 A5 C6

# ---------- 音量曲线（秒, 增益）----------
def curve(points):
    t, g = zip(*points)
    return lambda x: np.interp(x, t, g)

T = DUR
CURVES = {
    #            钩子      口径       总览            前十           反常识        结尾
    "pad":  curve([(0, .6), (30, .5), (60, .5), (110, .6), (T * .8, .5), (T - 25, .4), (T, 0)]),
    "bass": curve([(0, 0), (22, 0), (30, .5), (65, .7), (110, .9), (T * .72, .8), (T * .8, .35), (T - 30, .25), (T - 6, 0)]),
    "arp":  curve([(0, 0), (4, .5), (14, .55), (30, .3), (50, .55), (100, .75), (T * .72, .8), (T * .8, .45), (T - 28, .35), (T - 6, 0)]),
    "bell": curve([(0, .55), (14, .5), (32, 0), (62, .45), (100, .6), (T * .72, .8), (T * .8, .4), (T - 24, .55), (T - 4, 0)]),
    "kick": curve([(0, 0), (58, 0), (68, .7), (110, .85), (T * .72, 1.0), (T * .75, 0), (T * .8, 0)]),
    "hat":  curve([(0, 0), (64, 0), (74, .5), (110, .7), (T * .72, .9), (T * .75, 0), (T * .8, 0)]),
}

buf = np.zeros((int(T * SR) + SR * 4, 2))
dry_stem = {k: np.zeros(len(buf)) for k in CURVES}  # 混音前每个声部


def add(stem, start, sig, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= len(stem):
        return
    sig = sig[: len(stem) - i]
    stem[i : i + len(sig)] += sig * gain  # 各声部先累加成单声道，最后统一声像


def env_ad(n, a, decay):
    t = np.arange(n) / SR
    e = np.exp(-t / decay)
    k = max(1, int(a * SR))
    e[:k] *= np.linspace(0, 1, k)
    return e


def pluck(freq, length=1.2, bright=1.0):
    n = int(length * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for h, a in enumerate([1, .5, .28, .16, .09], start=1):
        s += a * np.sin(2 * np.pi * freq * h * t) * np.exp(-t * (h * 1.6) / bright)
    return s * env_ad(n, 0.004, length / 3)


def bell(freq, length=2.5):
    n = int(length * SR)
    t = np.arange(n) / SR
    s = (
        np.sin(2 * np.pi * freq * t)
        + 0.45 * np.sin(2 * np.pi * freq * 2.76 * t) * np.exp(-t * 4)
        + 0.25 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-t * 7)
    )
    return s * env_ad(n, 0.003, length / 3.5)


def pad_note(freq, length):
    n = int(length * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for det in (-0.004, 0.0, 0.004):
        f = freq * (1 + det)
        s += np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2 * f * t)
    a = int(1.2 * SR)
    r = int(1.5 * SR)
    e = np.ones(n)
    e[:a] = np.linspace(0, 1, a)
    e[-r:] *= np.linspace(1, 0, r)
    return s * e / 6


def bass_note(freq, length):
    n = int(length * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * 2 * freq * t)
    return s * env_ad(n, 0.01, length * 0.8)


def kick():
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    f = 45 + 90 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9)


def hat():
    n = int(0.06 * SR)
    noise = rng.standard_normal(n)
    sos = butter(4, 7000, "hp", fs=SR, output="sos")
    return sosfilt(sos, noise) * np.exp(-np.arange(n) / SR * 70) * 0.35


# ---------- 编曲 ----------
n_bars = int(T / BAR) + 1
for b in range(n_bars):
    t0 = b * BAR
    ch = CHORDS[b % 4]
    nxt = (b % 4)

    # pad：每小节一个和弦，略重叠
    for m in ch["tones"] + [ch["root"] + 12]:
        add(dry_stem["pad"], t0, pad_note(mid2hz(m), BAR + 1.5))

    # 低音：根音，第 1、3 拍
    for beat, dur in ((0, BEAT * 1.8), (2, BEAT * 1.8)):
        add(dry_stem["bass"], t0 + beat * BEAT, bass_note(mid2hz(ch["root"]), dur))
    add(dry_stem["bass"], t0 + 3.5 * BEAT, bass_note(mid2hz(ch["root"] + 12), BEAT * 0.5), gain=0.6)

    # 琶音：8 分音符，上行下行
    tones = ch["tones"] + [ch["tones"][0] + 12]
    order = [0, 1, 2, 3, 2, 1, 2, 1]
    for k, idx in enumerate(order):
        add(dry_stem["arp"], t0 + k * BEAT / 2, pluck(mid2hz(tones[idx] + 12)), gain=0.9 if k % 2 == 0 else 0.6)

    # 底鼓：1、3 拍；踩镲：反拍
    for beat in (0, 2):
        add(dry_stem["kick"], t0 + beat * BEAT, kick())
    for k in range(8):
        if k % 2 == 1:
            add(dry_stem["hat"], t0 + k * BEAT / 2, hat())

    # 旋律：每 2 小节一句，第二句变形收尾
    if b % 2 == 0:
        phrase = [0, 2, 3, 2, 4, 3, 2, 0] if (b // 2) % 2 == 0 else [3, 4, 5, 4, 3, 2, 1, 0]
        rhythm = [0, 1.5, 3, 4.5, 5, 6, 6.5, 7]  # 以拍为单位，跨 2 小节
        for p, r in zip(phrase, rhythm):
            m = PENTA[p]
            add(dry_stem["bell"], t0 + r * BEAT, bell(mid2hz(m)), gain=0.55)

# ---------- 混音 ----------
mono = {}
t_axis = np.arange(len(buf)) / SR
for k, stem in dry_stem.items():
    g = CURVES[k](t_axis)
    mono[k] = stem * g

# 上扬音：高点前 2 秒（前十名结束前）
riser_t = T * 0.72 - 4.0
n = int(4.0 * SR)
tt = np.arange(n) / SR
sweep = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (tt * 0.9)) / SR) * (tt / 4) ** 2 * 0.25
mono["riser"] = np.zeros(len(buf))
i = int(riser_t * SR)
mono["riser"][i : i + n] = sweep

pan = {"pad": 0.0, "bass": 0.0, "arp": -0.25, "bell": 0.3, "kick": 0.0, "hat": 0.2, "riser": 0.0}
level = {"pad": 0.55, "bass": 0.7, "arp": 0.6, "bell": 0.5, "kick": 0.8, "hat": 0.6, "riser": 0.7}
mix = np.zeros((len(buf), 2))
for k, sig in mono.items():
    p = pan[k]
    mix[:, 0] += sig * level[k] * (1 - max(p, 0))
    mix[:, 1] += sig * level[k] * (1 + min(p, 0))

# 简易混响：合成指数衰减噪声脉冲响应
ir_len = int(1.8 * SR)
ir = rng.standard_normal((ir_len, 2)) * np.exp(-np.arange(ir_len) / SR * 3.2)[:, None]
wet = np.stack([fftconvolve(mix[:, c], ir[:, c])[: len(mix)] for c in range(2)], axis=1)
mix = mix + wet * 0.06

# 开头淡入、结尾淡出
fi = int(1.5 * SR)
mix[:fi] *= np.linspace(0, 1, fi)[:, None]
n_out = int(8 * SR)
end = int(T * SR)
mix[end - n_out : end] *= np.linspace(1, 0, n_out)[:, None]
mix = mix[:end]

mix /= np.max(np.abs(mix)) * 1.15  # 峰值约 -1.2 dBFS
wavfile.write(OUT, SR, (mix * 32767).astype(np.int16))
print("wrote", OUT, f"{T:.0f}s")
