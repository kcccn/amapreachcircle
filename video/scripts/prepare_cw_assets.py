"""
Prepare all static assets for CommuteWars (《北京通勤大作战》):
1. Copy compressed .bin isochrone packs + basemap.webp + manifest.json into video/public/commute_wars/
2. Synthesize crisp, high-impact tactical & aviation SFX WAVs in video/public/commute_wars/sfx/
   - chime.wav          : Classic airline cabin PA two-tone ding-dong (E5 -> C5 with shimmer & reverb)
   - impact_drop.wav    : Cinematic sub-bass boom + metallic transient hit
   - whoosh_cut.wav     : Sharp air/cyber transition whoosh
   - radar_ping.wav     : Clean tactical radar lock-on ping
   - collision_spark.wav: Electric/golden impact burst for Act 2 collision
   - wechat_pop.wav     : Crisp mobile message notification pop
   - alarm_pulse.wav    : Tight rush-hour launch pulse
"""

from __future__ import annotations

import shutil
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA = ROOT / "web" / "data" / "beijing"
OUT_DIR = ROOT / "video" / "public" / "commute_wars"
SFX_DIR = OUT_DIR / "sfx"
SR = 48000


def save_wav(path: Path, stereo: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(stereo))) or 1.0
    if peak > 0.96:
        stereo = stereo / peak * 0.96
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def add_simple_reverb(x: np.ndarray, delays_ms=(31, 53, 79, 113), decay=0.32) -> np.ndarray:
    out = x.copy()
    for d_ms in delays_ms:
        d = int(SR * d_ms / 1000)
        if d < len(x):
            out[d:] += x[:-d] * decay
            decay *= 0.72
    return out


def make_airline_chime() -> np.ndarray:
    """Classic two-tone cabin PA chime: E5 (659.25 Hz) -> C5 (523.25 Hz)."""
    dur = 1.65
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = np.zeros_like(t)

    def bell(f0: float, t_on: float, amp: float) -> np.ndarray:
        dt = np.maximum(0.0, t - t_on)
        mask = (t >= t_on).astype(np.float64)
        atk = np.minimum(1.0, dt / 0.008)
        env1 = np.exp(-dt * 3.6)
        env2 = np.exp(-dt * 7.5)
        env3 = np.exp(-dt * 14.0)
        tone = (
            1.0 * np.sin(2 * np.pi * f0 * dt) * env1
            + 0.34 * np.sin(2 * np.pi * (f0 * 2.0) * dt) * env2
            + 0.14 * np.sin(2 * np.pi * (f0 * 3.0) * dt) * env3
            + 0.06 * np.sin(2 * np.pi * (f0 * 4.02) * dt) * env3
        )
        return mask * atk * tone * amp

    sig += bell(659.25, 0.02, 0.72)
    sig += bell(523.25, 0.44, 0.78)
    l = add_simple_reverb(sig, (29, 57, 89, 131), 0.28)
    r = add_simple_reverb(sig, (37, 67, 103, 149), 0.28)
    return np.stack([l, r], axis=1)


def make_impact_drop() -> np.ndarray:
    dur = 1.15
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Sub bass pitch drop 110Hz -> 36Hz
    freq = 36.0 + 82.0 * np.exp(-t * 14.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 3.2) * np.minimum(1.0, t / 0.004)
    # Metallic punch transient
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(len(t))
    b, a = butter(3, [400 / (SR / 2), 4200 / (SR / 2)], btype="band")
    punch = filtfilt(b, a, noise) * np.exp(-t * 28.0) * 0.55
    metal = (np.sin(2 * np.pi * 880 * t) + 0.5 * np.sin(2 * np.pi * 1340 * t)) * np.exp(-t * 18.0) * 0.18
    mono = np.tanh((sub * 1.15 + punch + metal) * 1.35)
    return np.stack([mono, mono], axis=1)


def make_whoosh_cut() -> np.ndarray:
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(len(t))
    b, a = butter(3, [250 / (SR / 2), 3200 / (SR / 2)], btype="band")
    shaped = filtfilt(b, a, noise)
    env = np.sin(np.pi * (t / dur)) ** 1.6
    sweep = np.sin(2 * np.pi * (180 + 900 * (t / dur) ** 1.5) * t) * env * 0.25
    l = (shaped * env * 0.75 + sweep)
    r = np.roll(l, int(SR * 0.004))
    return np.stack([l, r], axis=1)


def make_radar_ping() -> np.ndarray:
    dur = 0.45
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = np.minimum(1.0, t / 0.003) * np.exp(-t * 12.0)
    tone = (np.sin(2 * np.pi * 1760 * t) + 0.25 * np.sin(2 * np.pi * 3520 * t)) * env * 0.55
    l = add_simple_reverb(tone, (23, 47), 0.22)
    r = add_simple_reverb(tone, (31, 59), 0.22)
    return np.stack([l, r], axis=1)


def make_collision_spark() -> np.ndarray:
    dur = 0.85
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(99)
    # Golden chord + sub hit + high shimmer
    sub = np.sin(2 * np.pi * (48 + 70 * np.exp(-t * 16)) * t) * np.exp(-t * 4.5) * 0.75
    chord = (
        np.sin(2 * np.pi * 587.33 * t)
        + np.sin(2 * np.pi * 880.00 * t)
        + np.sin(2 * np.pi * 1174.66 * t)
    ) * np.exp(-t * 4.2) * 0.22
    b, a = butter(3, 2800 / (SR / 2), btype="high")
    spark = filtfilt(b, a, rng.standard_normal(len(t))) * np.exp(-t * 15.0) * 0.4
    mono = np.tanh((sub + chord + spark) * 1.2)
    l = add_simple_reverb(mono, (21, 43), 0.25)
    r = add_simple_reverb(mono, (27, 53), 0.25)
    return np.stack([l, r], axis=1)


def make_wechat_pop() -> np.ndarray:
    dur = 0.22
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Crisp two-step upward pop
    f = np.where(t < 0.055, 880.0, 1318.5)
    env = np.minimum(1.0, t / 0.003) * np.exp(-t * 22.0)
    tone = (np.sin(2 * np.pi * f * t) + 0.2 * np.sin(2 * np.pi * 2 * f * t)) * env * 0.65
    return np.stack([tone, tone], axis=1)


def make_alarm_pulse() -> np.ndarray:
    dur = 0.55
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    gate = ((t < 0.14) | ((t >= 0.20) & (t < 0.36))).astype(np.float64)
    tone = (np.sin(2 * np.pi * 620 * t) + 0.3 * np.sin(2 * np.pi * 930 * t)) * gate * np.exp(-t * 2.5) * 0.45
    return np.stack([tone, tone], axis=1)


def main() -> None:
    # 1. Copy basemap, manifest, and needed .bin packs
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(WEB_DATA / "basemap.webp", OUT_DIR / "basemap.webp")
    shutil.copy2(WEB_DATA / "manifest.json", OUT_DIR / "manifest.json")

    fields_out = OUT_DIR / "fields"
    fields_out.mkdir(parents=True, exist_ok=True)
    # Copy the key origins needed for high-res frontline rendering
    needed = ["xidan", "tty", "hlg", "zgc", "tongzhou", "guomao", "jrj", "pkx"]
    for oid in needed:
        shutil.copy2(WEB_DATA / "fields" / f"{oid}.bin", fields_out / f"{oid}.bin")
    print(f"Copied basemap.webp, manifest.json, and {len(needed)} .bin packs -> {OUT_DIR.relative_to(ROOT)}")

    # 2. Synthesize SFX
    save_wav(SFX_DIR / "chime.wav", make_airline_chime())
    save_wav(SFX_DIR / "impact_drop.wav", make_impact_drop())
    save_wav(SFX_DIR / "whoosh_cut.wav", make_whoosh_cut())
    save_wav(SFX_DIR / "radar_ping.wav", make_radar_ping())
    save_wav(SFX_DIR / "collision_spark.wav", make_collision_spark())
    save_wav(SFX_DIR / "wechat_pop.wav", make_wechat_pop())
    save_wav(SFX_DIR / "alarm_pulse.wav", make_alarm_pulse())
    print(f"Synthesized 7 SFX WAVs -> {SFX_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
