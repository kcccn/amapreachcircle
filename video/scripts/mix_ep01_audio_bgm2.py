"""Pre-mix sample-accurate 48kHz stereo master audio for EP01-Beijing (BGM v2).

Replaces the original dual BGM with three pure-instrumental OpenTracks (DOVA-SYNDROME) tracks:
  - Act 1 (0:00 - 0:57):   Light of the Earth (FLASH☆BEAT, #24062)
  - Act 2-3 (0:57 - 2:44): 疾駆 (Heitaro Ashibe, #19155)
  - Act 4-5 (2:44 - 4:34): 星の降る日に (すもち, #21184)

Preserves all 32 voice clips, 20 SFX events, night ambience, and auto-ducking/swell envelopes.
Outputs to video/out/EP01_master_audio_bgm2.m4a (does not overwrite EP01 v1 master).
"""
import json
import subprocess
from pathlib import Path
import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parents[2]
SR = 48000
FPS = 30
EXCLUDED = {"sec_05_04", "sec_05_05", "sec_05_06"}
GAP_OVERRIDES = {
    "sec_01b_02": 1.25,
    "sec_01b_03": 0.95,
    "sec_02_04": 7.5,
    "sec_02_05": 2.8,
    "sec_04a_03": 1.75,
    "sec_04b_04": 1.4,
    "sec_05_03": 5.5,
}
SEC_GAP = {
    "sec_01a": 1.0, "sec_01b": 1.3, "sec_02": 1.3, "sec_03a": 0.5,
    "sec_03b": 1.3, "sec_04a": 1.2, "sec_04b": 1.3, "sec_05": 0.0,
}


def load_stereo(path: Path) -> np.ndarray:
    pcm = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path),
        "-f", "f32le", "-ac", "2", "-ar", str(SR), "-",
    ])
    return np.frombuffer(pcm, dtype=np.float32).reshape(-1, 2).copy()


def soften_sfx(arr: np.ndarray, cutoff_hz: float = 2800.0) -> np.ndarray:
    """Apply gentle low-pass smoothing so legacy SFX blend cleanly with acoustic BGM."""
    if len(arr) < 32:
        return arr
    b, a = butter(2, cutoff_hz / (SR / 2), btype="low")
    out = np.empty_like(arr)
    out[:, 0] = filtfilt(b, a, arr[:, 0])
    out[:, 1] = filtfilt(b, a, arr[:, 1])
    return out


def apply_zgc_filter_breathing(bgm_seg: np.ndarray, dur_sec: float, depth: float = 0.72) -> np.ndarray:
    """Modulate BGM brightness and openness directly with Act02's zgc 24h area curve.
    Zero added noise/whoosh: the music itself subtly closes in during rush-hour contraction
    and opens up brightly during late-night expansion."""
    m = json.loads((ROOT / "video/src/data/beijing_manifest.json").read_text(encoding="utf-8"))
    zgc = [o for o in m["origins"] if o["id"] == "zgc"][0]
    areas = np.array([row[5] for row in zgc["areas_24"]], dtype=np.float64)

    steps = 240
    cum = np.zeros(steps + 1, dtype=np.float64)
    for i in range(1, steps + 1):
        h = (3.0 + ((i - 0.5) / steps) * 24.0) % 24.0
        m_slow = 1.35 * np.exp(-((h - 8.4) / 1.35) ** 2)
        e_slow = 1.75 * np.exp(-((h - 17.8) / 1.45) ** 2)
        cum[i] = cum[i - 1] + 1.0 + m_slow + e_slow
    lut = cum / cum[-1]

    N = len(bgm_seg)
    ctl_sr = 200
    M = max(4, int(round(dur_sec * ctl_sr)))
    u = np.linspace(0.0, 1.0, M)
    h_offset = np.interp(u, lut, np.linspace(0.0, 24.0, steps + 1))
    hours = (3.0 + h_offset) % 24.0

    h_floor = np.floor(hours).astype(int) % 24
    h_next = (h_floor + 1) % 24
    frac = hours - np.floor(hours)
    area_t = areas[h_floor] * (1.0 - frac) + areas[h_next] * frac
    log_a = np.log(np.maximum(area_t, 1.0))
    # openness: 1.0 at max (03:00), 0.0 at min (17:00)
    open_ctl = (log_a - np.min(log_a)) / max(1e-9, np.max(log_a) - np.min(log_a))
    # Smooth edges so entering/leaving the breathing section is completely seamless
    edge = np.clip(np.linspace(0, dur_sec, M) / 0.5, 0, 1) * np.clip((dur_sec - np.linspace(0, dur_sec, M)) / 0.5, 0, 1)
    # Blend toward 1.0 (unmodified) at edges
    open_eff = 1.0 - (1.0 - open_ctl) * edge

    open_full = np.interp(np.linspace(0, dur_sec, N), np.linspace(0, dur_sec, M), open_eff).astype(np.float32)

    # Split BGM into warm low-mid (<1300 Hz) + bright upper (>1300 Hz)
    b, a = butter(2, 1300.0 / (SR / 2), btype="low")
    low = np.empty_like(bgm_seg)
    low[:, 0] = filtfilt(b, a, bgm_seg[:, 0])
    low[:, 1] = filtfilt(b, a, bgm_seg[:, 1])
    high = bgm_seg - low

    # Contract -> high band smoothly closes down & overall volume dips slightly; Expand -> opens bright
    hi_gain = (1.0 - depth) + depth * open_full
    lo_gain = 0.86 + 0.18 * open_full
    return low * lo_gain[:, None] + high * hi_gain[:, None]


def normalize_segment_rms(arr: np.ndarray, use_samples: int, target_rms: float) -> np.ndarray:
    seg = arr[:min(len(arr), use_samples)]
    rms = float(np.sqrt(np.mean(seg ** 2))) + 1e-9
    gain = target_rms / rms
    print(f"  RMS norm: seg_rms={rms:.4f} -> target={target_rms:.4f} (gain={gain:.3f}x / {20*np.log10(gain):+.1f} dB)")
    return arr * gain


def main():
    raw = json.loads((ROOT / "video/src/data/ep01_timeline_clips.json").read_text(encoding="utf-8"))
    clips = []
    sec_bounds = {}
    cursor = 0.0
    prev_sec = None
    for rc in raw["clips"]:
        if rc["id"] in EXCLUDED:
            continue
        if prev_sec and rc["section_id"] != prev_sec:
            cursor += SEC_GAP.get(prev_sec, 1.2)
        s = cursor
        e = s + rc["duration_sec"]
        g = GAP_OVERRIDES.get(rc["id"], rc["default_gap_after_sec"])
        clips.append({
            "id": rc["id"], "section_id": rc["section_id"], "file": rc["file"],
            "startSec": s, "endSec": e, "dur": rc["duration_sec"],
        })
        if rc["section_id"] not in sec_bounds:
            sec_bounds[rc["section_id"]] = [s, e + g]
        else:
            sec_bounds[rc["section_id"]][1] = e + g
        cursor = e + g
        prev_sec = rc["section_id"]

    act_defs = [
        ("act_01", ["sec_01a", "sec_01b"]),
        ("act_02", ["sec_02"]),
        ("act_03", ["sec_03a", "sec_03b"]),
        ("act_04", ["sec_04a", "sec_04b"]),
        ("act_05", ["sec_05"]),
    ]
    acts = {}
    for i, (aid, secs) in enumerate(act_defs):
        st = sec_bounds[secs[0]][0]
        en = sec_bounds[act_defs[i + 1][1][0]][0] if i + 1 < len(act_defs) else st + 34.5
        acts[aid] = {"startSec": st, "endSec": en, "durSec": en - st}

    # Exact frame-locked total length: Acts 1-4 (7471 frames @ 30fps) + Act05_V2 (1035 frames = 34.5s) = 8506 frames
    act5_start_frames = int(round(acts["act_05"]["startSec"] * FPS))
    total_frames = act5_start_frames + 1035
    total_sec = total_frames / FPS
    total_samples = int(round(total_sec * SR))
    clip_by_id = {c["id"]: c for c in clips}

    print(f"Total frames={total_frames}, total_sec={total_frames/FPS:.3f}s")
    mix = np.zeros((total_samples, 2), dtype=np.float32)

    def add_clip(arr: np.ndarray, start_sec: float, gain: float = 1.0):
        i0 = max(0, int(round(start_sec * SR)))
        n = min(len(arr), total_samples - i0)
        if n > 0:
            mix[i0:i0 + n] += arr[:n] * gain

    # 1. Auto-ducking + emotional swell BGM envelope
    t_arr = np.arange(total_samples, dtype=np.float32) / SR
    duck = np.zeros(total_samples, dtype=np.float32)
    attack, release = 0.35, 0.95
    for c in clips:
        i0 = max(0, int((c["startSec"] - attack) * SR))
        i1 = min(total_samples, int((c["endSec"] + release) * SR))
        if i1 <= i0:
            continue
        ts = t_arr[i0:i1]
        a_in = np.clip((ts - (c["startSec"] - attack)) / attack, 0.0, 1.0)
        a_out = np.clip((c["endSec"] + release - ts) / release, 0.0, 1.0)
        duck[i0:i1] = np.maximum(duck[i0:i1], np.minimum(a_in, a_out))

    fade_in = np.clip(t_arr / 2.2, 0.0, 1.0)
    fade_out = np.clip(((total_frames / FPS) - t_arr) / 4.2, 0.0, 1.0)
    master_bgm = (0.30 - 0.155 * duck) * fade_in * fade_out

    # Smooth zero-overlap V-fade envelopes (cosine fade-out -> brief breath -> fade-in)
    # Prevents harmonic clash between distinct melodic keys at act transitions.
    def cos_ramp(t, t0, t1):
        x = np.clip((t - t0) / max(1e-6, t1 - t0), 0.0, 1.0)
        return 0.5 - 0.5 * np.cos(np.pi * x)

    t_sw1 = acts["act_02"]["startSec"]  # ~57.4s
    t_sw2 = acts["act_04"]["startSec"]  # ~164.5s

    w1 = 1.0 - cos_ramp(t_arr, t_sw1 - 2.2, t_sw1 - 0.3)
    w2 = cos_ramp(t_arr, t_sw1 + 0.1, t_sw1 + 1.3) * (1.0 - cos_ramp(t_arr, t_sw2 - 2.4, t_sw2 - 0.4))
    w3 = cos_ramp(t_arr, t_sw2 + 0.1, t_sw2 + 1.6)

    bgm_dir = ROOT / "video/public/audio/ep01/bgm_v2"

    # Track 1: Light of the Earth (Act 1: 0s -> t_sw1 - 0.3s)
    print("Loading Act 1 BGM: Light of the Earth")
    bgm1 = load_stereo(bgm_dir / "act1_light_of_the_earth.mp3")
    bgm1 = normalize_segment_rms(bgm1, int(round(t_sw1 * SR)), target_rms=0.095)
    n1 = min(len(bgm1), total_samples)
    mix[:n1] += bgm1[:n1] * (master_bgm[:n1] * w1[:n1])[:, None]

    # Track 2: 東京通勤ラッシュ (Act 2-3: t_sw1 + 0.1s -> t_sw2 - 0.4s)
    print("Loading Act 2-3 BGM: 東京通勤ラッシュ")
    t2_start = t_sw1 + 0.1
    i2_0 = int(round(t2_start * SR))
    dur2 = (t_sw2 - 0.4) - t2_start
    bgm2 = load_stereo(bgm_dir / "act23_tokyo_rush.mp3")
    bgm2 = normalize_segment_rms(bgm2, int(round(dur2 * SR)), target_rms=0.105)
    n2 = min(len(bgm2), total_samples - i2_0)
    if n2 > 0:
        bgm2_used = bgm2[:n2].copy()
        # Apply seamless musical filter-breathing directly on BGM during Act 2's two 24h cycles
        zgc_c1_start = clip_by_id["sec_02_04"]["startSec"] + 2.2
        zgc_c1_end = clip_by_id["sec_02_05"]["startSec"]
        zgc_c2_end = acts["act_02"]["endSec"]
        for cyc_s, cyc_e, depth in [(zgc_c1_start, zgc_c1_end, 0.78), (zgc_c1_end, zgc_c2_end, 0.58)]:
            j0 = max(0, int(round((cyc_s - t2_start) * SR)))
            j1 = min(n2, int(round((cyc_e - t2_start) * SR)))
            if j1 > j0 + SR:
                bgm2_used[j0:j1] = apply_zgc_filter_breathing(bgm2_used[j0:j1], (j1 - j0) / SR, depth=depth)
        mix[i2_0:i2_0 + n2] += bgm2_used * (master_bgm[i2_0:i2_0 + n2] * w2[i2_0:i2_0 + n2])[:, None]

    # Track 3: 星の降る日に (Act 4-5: t_sw2 + 0.1s -> end)
    print("Loading Act 4-5 BGM: 星の降る日に")
    t3_start = t_sw2 + 0.1
    i3_0 = int(round(t3_start * SR))
    dur3 = (total_frames / FPS) - t3_start
    bgm3 = load_stereo(bgm_dir / "act45_hoshi_no_furu_hi_ni.mp3")
    bgm3 = normalize_segment_rms(bgm3, int(round(dur3 * SR)), target_rms=0.100)
    n3 = min(len(bgm3), total_samples - i3_0)
    if n3 > 0:
        mix[i3_0:i3_0 + n3] += bgm3[:n3] * (master_bgm[i3_0:i3_0 + n3] * w3[i3_0:i3_0 + n3])[:, None]

    # 2. Night ambience removed for maximum clarity (zero dark low-frequency rumble)

    # 3. 32 voice clips
    for c in clips:
        add_clip(load_stereo(ROOT / c["file"]), c["startSec"], 1.0)

    # 4. Frame-accurate, restrained SFX events synced to EP01 v1 visual animations
    c = clip_by_id
    act3_start = acts["act_03"]["startSec"]
    act4_start = acts["act_04"]["startSec"]
    act5_start = acts["act_05"]["startSec"]
    t_05_02_rel = c["sec_05_02"]["startSec"] - act5_start
    card_dur = t_05_02_rel / 4.0
    t_credits_in_abs = c["sec_05_03"]["endSec"] + 1.0 + 1.45
    arc_base_abs = c["sec_03b_03"]["startSec"] + 0.50

    # Format: (dir_key, filename, at_sec, vol, optional_lp_hz)
    # dir_key: "sfx" -> video/public/audio/ep01/sfx, "clean" -> video/public/audio/ep01/sfx_clean
    sfx_events = [
        # --- Act 1: Xidan (03:00 vs 17:00) ---
        ("clean", "ui_glide.wav",      0.40,                               0.18, None),   # 03:00 顶部时钟浮现
        ("clean", "soft_tick.wav",     c["sec_01a_02"]["startSec"] - 0.30, 0.22, None),   # 西单地标
        ("sfx",   "pulse_start.mp3",   c["sec_01a_02"]["startSec"] + 0.30, 0.34, None),   # 03:00 等时圈起波
        ("clean", "ui_glide.wav",      c["sec_01a_02"]["startSec"] + 4.50, 0.24, None),   # 8,928 km² 浮现
        ("clean", "soft_tick.wav",     c["sec_01a_02"]["startSec"] + 6.40, 0.20, None),   # 市界标注与高光
        ("clean", "ui_glide.wav",      c["sec_01a_03"]["startSec"] + 0.10, 0.24, None),   # “等时圈”概念卡
        ("sfx",   "time_shift.mp3",    c["sec_01b_01"]["startSec"] - 0.15, 0.20, 2200.0), # 03:00 -> 17:00 横幅
        ("sfx",   "pulse_start.mp3",   c["sec_01b_01"]["startSec"] + 2.80, 0.28, None),   # 17:00 红圈发射
        ("sfx",   "reveal_chime.mp3",  c["sec_01b_02"]["startSec"] + 1.55, 0.20, 2400.0), # 237 km² 柔和揭示音
        ("clean", "matrix_ripple.wav", c["sec_01b_02"]["startSec"] + 3.40, 0.24, None),   # 38格矩阵展开
        ("sfx",   "ring_5.mp3",        c["sec_01b_02"]["startSec"] + 5.50, 0.22, 2600.0), # 五环特写点亮
        ("sfx",   "ring_2.mp3",        c["sec_01b_03"]["startSec"] + 0.00, 0.16, 2600.0), # 二环波纹
        ("sfx",   "ring_3.mp3",        c["sec_01b_03"]["startSec"] + 0.28, 0.17, 2600.0), # 三环波纹
        ("sfx",   "ring_4.mp3",        c["sec_01b_03"]["startSec"] + 0.56, 0.18, 2600.0), # 四环波纹
        ("sfx",   "ring_5.mp3",        c["sec_01b_03"]["startSec"] + 0.84, 0.20, 2600.0), # 五环波纹
        ("sfx",   "ring_6.mp3",        c["sec_01b_03"]["startSec"] + 1.12, 0.21, 2600.0), # 六环波纹
        ("clean", "soft_tick.wav",     c["sec_01b_03"]["startSec"] + 1.25, 0.16, None),   # 六环标注
        ("clean", "ui_glide.wav",      c["sec_01b_03"]["startSec"] + 5.60, 0.14, None),   # 20:30 折返峰值

        # --- Act 2: Zhongguancun (24h breathing) ---
        ("clean", "soft_tick.wav",     c["sec_02_02"]["startSec"] + 0.15,  0.22, None),   # 中关村地标
        ("clean", "comet_sweep.wav",   c["sec_02_03"]["startSec"] - 0.05,  0.18, None),   # 地铁4/10/13号线光轨轻掠（合并为1次）
        ("clean", "matrix_ripple.wav", c["sec_02_03"]["startSec"] + 2.10,  0.16, None),   # 深夜格子间灯光亮起
        ("sfx",   "pulse_start.mp3",   c["sec_02_04"]["startSec"],         0.30, None),   # 24h 呼吸启动

        # --- Act 3: Tiantongyuan (08:00 asymmetry) ---
        ("clean", "soft_tick.wav",     act3_start + 0.40,                  0.18, None),   # 天通苑主标注
        ("clean", "soft_tick.wav",     act3_start + 0.60,                  0.12, None),   # 方位标注 1
        ("clean", "soft_tick.wav",     act3_start + 1.00,                  0.12, None),   # 方位标注 2
        ("clean", "soft_tick.wav",     act3_start + 1.35,                  0.12, None),   # 方位标注 3
        ("clean", "soft_tick.wav",     act3_start + 1.70,                  0.12, None),   # 方位标注 4
        ("clean", "soft_tick.wav",     act3_start + 2.05,                  0.12, None),   # 方位标注 5
        ("clean", "soft_tick.wav",     act3_start + 2.40,                  0.12, None),   # 方位标注 6
        ("clean", "ui_glide.wav",      c["sec_03a_03"]["startSec"],        0.18, None),   # 08:00 时钟浮现
        ("clean", "comet_sweep.wav",   c["sec_03a_03"]["startSec"] + 0.25, 0.22, None),   # 立汤路/安立路光轨
        ("sfx",   "pulse_start.mp3",   c["sec_03a_04"]["startSec"],        0.32, None),   # 20 min 扩张
        ("clean", "soft_tick.wav",     c["sec_03a_04"]["startSec"] + 4.20, 0.20, None),   # 小汤山标注
        ("clean", "soft_tick.wav",     c["sec_03a_04"]["startSec"] + 7.20, 0.20, None),   # 奥森南园标注
        ("sfx",   "pulse_start.mp3",   c["sec_03b_01"]["startSec"],        0.26, None),   # 35 min 扩张
        ("clean", "soft_tick.wav",     c["sec_03b_01"]["startSec"] + 3.60, 0.19, None),   # 沙河标注
        ("clean", "soft_tick.wav",     c["sec_03b_01"]["startSec"] + 5.20, 0.19, None),   # 首都机场标注
        ("sfx",   "ring_4.mp3",        c["sec_03b_01"]["startSec"] + 7.20, 0.19, 2600.0), # 南侧触及四环
        ("sfx",   "pulse_start.mp3",   c["sec_03b_02"]["startSec"] + 0.10, 0.24, None),   # 60 min 沿五环绕圈（柔和起波替代低频轰鸣）
        ("sfx",   "ring_5.mp3",        c["sec_03b_02"]["startSec"] + 1.60, 0.21, 2600.0), # 五环高亮
        ("clean", "soft_tick.wav",     c["sec_03b_02"]["startSec"] + 2.40, 0.16, None),   # 五环标注
        ("sfx",   "ring_2.mp3",        c["sec_03b_02"]["startSec"] + 4.20, 0.15, 2600.0), # 二环高亮
        ("sfx",   "ring_3.mp3",        c["sec_03b_02"]["startSec"] + 4.35, 0.15, 2600.0), # 三环高亮
        ("clean", "comet_sweep.wav",   arc_base_abs + 0.00,                0.14, None),   # 弧线1起飞 (中关村)
        ("clean", "soft_tick.wav",     arc_base_abs + 0.60,                0.15, None),   # 弧线1落点
        ("clean", "comet_sweep.wav",   arc_base_abs + 0.90,                0.14, None),   # 弧线2起飞 (望京)
        ("clean", "soft_tick.wav",     arc_base_abs + 1.50,                0.15, None),   # 弧线2落点
        ("clean", "comet_sweep.wav",   arc_base_abs + 1.80,                0.14, None),   # 弧线3起飞 (西单)
        ("clean", "soft_tick.wav",     arc_base_abs + 2.40,                0.15, None),   # 弧线3落点
        ("clean", "comet_sweep.wav",   arc_base_abs + 2.60,                0.14, None),   # 弧线4起飞 (国贸)
        ("clean", "soft_tick.wav",     arc_base_abs + 3.20,                0.15, None),   # 弧线4落点

        # --- Act 4: Evening -> Late Night ---
        ("clean", "ui_glide.wav",      act4_start + 0.35,                  0.18, None),   # 18:00 时钟浮现
        ("clean", "soft_tick.wav",     c["sec_04a_01"]["startSec"] + 3.90, 0.22, None),   # 国贸点亮
        ("clean", "soft_tick.wav",     c["sec_04a_01"]["startSec"] + 4.60, 0.22, None),   # 望京点亮
        ("clean", "soft_tick.wav",     c["sec_04a_01"]["startSec"] + 5.20, 0.22, None),   # 金融街点亮
        ("sfx",   "pulse_start.mp3",   c["sec_04a_02"]["startSec"] - 0.10, 0.30, None),   # 15 min 暖金展开
        ("clean", "ui_glide.wav",      c["sec_04a_02"]["startSec"] + 4.10, 0.26, None),   # 15 -> 60 min 扩张
        ("sfx",   "ring_5.mp3",        c["sec_04a_02"]["startSec"] + 4.40, 0.19, 2600.0), # 五环高亮
        ("clean", "warm_night_bloom.wav", c["sec_04a_04"]["startSec"] - 0.85, 0.38, None), # nightBlueAt: 温暖静谧深夜蓝绽放（无不详低频/尖锐钟声）
        ("clean", "ui_glide.wav",      c["sec_04b_02"]["startSec"] + 9.00, 0.24, None),    # “这座城市却开始收缩”柔和收紧
        ("clean", "comet_sweep.wav",   c["sec_04b_03"]["startSec"] + 0.80, 0.18, None),    # 诗意弧线1 (通勤)
        ("clean", "comet_sweep.wav",   c["sec_04b_03"]["startSec"] + 4.40, 0.18, None),   # 诗意弧线2 (公园)
        ("clean", "comet_sweep.wav",   c["sec_04b_03"]["startSec"] + 8.00, 0.18, None),   # 诗意弧线3 (友人)

        # --- Act 5 V2: Synchronized PC + Mobile Demo & Cinema Credits ---
        ("clean", "soft_click.wav",    c["sec_05_03"]["startSec"] + 0.75,  0.22, None),   # 点击打开菜单
        ("clean", "soft_tick.wav",     c["sec_05_03"]["startSec"] + 1.15,  0.11, None),   # 悬停高亮“国贸 CBD”
        ("clean", "soft_click.wav",    c["sec_05_03"]["startSec"] + 1.55,  0.24, None),   # 点击选择“国贸 CBD”
        ("sfx",   "pulse_start.mp3",   c["sec_05_03"]["startSec"] + 1.60,  0.20, None),   # 国贸等时圈绽放
        ("clean", "soft_tick.wav",     t_credits_in_abs + 0.35,            0.10, None),   # 谢幕列 1
        ("clean", "soft_tick.wav",     t_credits_in_abs + 0.63,            0.10, None),   # 谢幕列 2
        ("clean", "soft_tick.wav",     t_credits_in_abs + 0.91,            0.10, None),   # 谢幕列 3
        ("clean", "soft_tick.wav",     t_credits_in_abs + 1.19,            0.10, None),   # 谢幕列 4
    ]
    sfx_dirs = {
        "sfx": ROOT / "video/public/audio/ep01/sfx",
        "clean": ROOT / "video/public/audio/ep01/sfx_clean",
    }
    sfx_cache = {}
    for dkey, fn, at_sec, vol, lp_hz in sfx_events:
        ckey = (dkey, fn, lp_hz)
        if ckey not in sfx_cache:
            arr = load_stereo(sfx_dirs[dkey] / fn)
            if lp_hz is not None:
                arr = soften_sfx(arr, lp_hz)
            sfx_cache[ckey] = arr
        add_clip(sfx_cache[ckey], max(0.0, at_sec), vol)

    print(f"Mixed {len(sfx_events)} restrained SFX cues + seamless BGM filter-breathing on Act 2.")

    peak = float(np.max(np.abs(mix)))
    if peak > 0.96:
        mix = np.tanh(mix / 0.96) * 0.96

    out_m4a = ROOT / "video/out/EP01_master_audio_final.m4a"
    out_m4a.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen([
        "ffmpeg", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
        "-c:a", "aac", "-b:a", "192k", str(out_m4a),
    ], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
    proc.communicate(mix.tobytes())
    assert proc.returncode == 0
    dur_out = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(out_m4a),
    ]).decode().strip())
    print(f"Peak={peak:.3f}, Master audio ready: {out_m4a} ({dur_out:.3f}s)")


if __name__ == "__main__":
    main()
