"""CW5 节拍网格：从 bgm_cut.mp3 实测 onset 拟合 A/B 两段的 BPM 与相位，输出 src/cw5/beats5.json。

v4 用的 commute_wars/beats.json 按 135.44 BPM 打网格，实测 135.0，A 段末累计漂移 5–6 帧。
用法: python scripts/cw5_beats.py
"""
import json
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MP3 = ROOT / "public/commute_wars/bgm_cut.mp3"
OUT = ROOT / "src/cw5/beats5.json"
SR, FPS, N = 22050, 30, 1024
HOP = SR // 120  # 1/4 帧分辨率
TOTAL = 5138

raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", str(MP3), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32)
fr = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP] * np.hanning(N)
S = np.log1p(np.abs(np.fft.rfft(fr, axis=1)))
flux = np.maximum(0, np.diff(S, axis=0))
full = flux.sum(1)
low = flux[:, :24].sum(1)
t = (np.arange(1, len(S)) * HOP + N / 2) / SR * FPS  # 视频帧
sig = full / np.percentile(full, 99)
sigl = low / np.percentile(low, 99)
rms = np.array([np.sqrt(np.mean(x[int(i / FPS * SR): int((i + 1) / FPS * SR)] ** 2) + 1e-12) for i in range(TOTAL)])


def fit(a, z):
    best = None
    for bpm in np.arange(134.6, 136.0, 0.005):
        per = 60 * FPS / bpm
        for ph in np.arange(0, per, 0.25):
            g = np.arange(a + ph, z, per)
            s = np.interp(g, t, sig).mean()
            if best is None or s > best[0]:
                best = (s, bpm, a + ph, per)
    return best


# A 段：0 – 2990（音乐断点 2997 前）；B 段：BOOM 之后（钢琴段自由节奏不参与拟合）
sA, bpmA, phA, perA = fit(0, 2990)
sB, bpmB, phB, perB = fit(3330, 5050)
print(f"A bpm {bpmA:.3f} first {phA:.2f} score {sA:.3f}")
print(f"B bpm {bpmB:.3f} first {phB:.2f} score {sB:.3f}")

DROP, BOOM_GUESS = 466, 3323  # v4 写的 3323 实测早了 7 帧，以网格上最近的拍为准


def grid(first, per, a, z, anchor):
    g = np.arange(first - per * 400, z, per)
    g = g[(g >= a - 0.5) & (g < z)]
    # 强拍相位：让 anchor（drop / boom）所在拍成为强拍
    k = int(np.argmin(np.abs(g - anchor)))
    print(f"  anchor {anchor} -> nearest beat {g[k]:.2f}")
    return [(float(v), (i - k) % 4 == 0) for i, v in enumerate(g)]


beats = []
for v, d in grid(phA, perA, 0, 2997, DROP):
    beats.append({"t": round(v, 2), "frame": int(round(v)), "down": d, "part": "A"})
for v, d in grid(phB, perB, BOOM_GUESS, 5100, BOOM_GUESS):
    beats.append({"t": round(v, 2), "frame": int(round(v)), "down": d, "part": "B"})

# 乐句重音：onset 最强的局部峰（±20 帧非极大抑制），只取吸附到网格 2 帧以内的
def accents(k=40):
    s = 0.6 * sig + 0.4 * sigl
    idx = [i for i in range(20, len(s) - 20) if s[i] == s[i - 20:i + 21].max()]
    idx = sorted(idx, key=lambda i: -s[i])
    out = []
    bf = np.array([b["t"] for b in beats])
    for i in idx:
        j = int(np.argmin(np.abs(bf - t[i])))
        if abs(bf[j] - t[i]) <= 2.5:
            out.append({"frame": beats[j]["frame"], "strength": round(float(s[i]), 3), "down": beats[j]["down"]})
        if len(out) >= k:
            break
    return sorted(out, key=lambda a: a["frame"])

acc = accents()
score_on = lambda fs: float(np.interp(np.array(fs, float), t, sig).mean())
print("grid score A/B:", round(score_on([b["t"] for b in beats if b["part"] == "A"]), 3), round(score_on([b["t"] for b in beats if b["part"] == "B"]), 3))
print("accents:", [(a["frame"], a["strength"], "D" if a["down"] else "") for a in acc])
OUT.write_text(json.dumps({
    "fps": FPS, "totalFrames": TOTAL,
    "A": {"bpm": round(bpmA, 3), "period": round(perA, 4)},
    "B": {"bpm": round(bpmB, 3), "period": round(perB, 4)},
    "pianoIn": 3011, "boom": next(b["frame"] for b in beats if b["part"] == "B"), "gap": [2997, 3011],
    "beats": beats, "accents": acc,
    "energy": [round(float(v), 4) for v in rms],
}, ensure_ascii=False), encoding="utf-8")
print("wrote", OUT, len(beats), "beats")
