"""
Prepare precision-cut BGM (2:48.5) & frame-accurate beat grid JSON
for 《北京通勤大作战》 (CommuteWars).

Cuts 《il vento d'oro》 on exact musical bar boundaries:
  - Part A: 00:00.00 -> ~01:39.50 (pre-drop dip at end of Sax/Main phrase)
  - 0.45s breath gap (for Airport Chime #1)
  - Part B: ~03:43.00 -> 04:51.50 (3:45 Piano Solo -> Climax -> Natural Decay)
  - +3.0s tail silence for final CTA freeze card
"""

from __future__ import annotations

import glob
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parents[2]
OUT_WAV = ROOT / "audio" / "commute_wars_bgm.wav"
OUT_PUBLIC_MP3 = ROOT / "video" / "public" / "commute_wars" / "bgm_cut.mp3"
OUT_BEATS_JSON = ROOT / "video" / "src" / "commute_wars" / "beats.json"

FPS = 30
SR = 48000


def load_mono(path: Path, sr: int = 22050) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.check_output(cmd), dtype=np.float32)


def find_exact_bpm_and_phase(y: np.ndarray, sr: int, t0: float, t1: float) -> tuple[float, float]:
    hop = 256
    fps = sr / hop
    b_bp, a_bp = butter(4, [40 / (sr / 2), 200 / (sr / 2)], btype="band")
    y_bass = filtfilt(b_bp, a_bp, y)
    n = len(y) // hop
    env_full = np.sqrt(np.mean(y[: n * hop].reshape(n, hop) ** 2, axis=1))
    env_bass = np.sqrt(np.mean(y_bass[: n * hop].reshape(n, hop) ** 2, axis=1))
    onset = np.maximum(0.0, np.diff(env_full, prepend=0.0)) + 1.6 * np.maximum(
        0.0, np.diff(env_bass, prepend=0.0)
    )

    i0, i1 = int(t0 * fps), int(t1 * fps)
    seg = onset[i0:i1] - np.mean(onset[i0:i1])
    ac = np.correlate(seg, seg, mode="full")[len(seg) - 1 :]
    lag_min = int(fps * 60 / 145)
    lag_max = int(fps * 60 / 125)
    best_lag = lag_min + int(np.argmax(ac[lag_min:lag_max]))
    y0, y1, y2 = ac[best_lag - 1], ac[best_lag], ac[best_lag + 1]
    best_lag = best_lag + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    bpm = 60.0 * fps / best_lag
    beat_s = 60.0 / bpm

    # Find best phase offset in [0, beat_s) maximizing onset alignment
    phases = np.linspace(0.0, beat_s, 200, endpoint=False)
    best_p, best_score = 0.0, -1.0
    for p in phases:
        ts = np.arange(t0 + p, t1, beat_s)
        idxs = np.clip((ts * fps).astype(int), 0, len(onset) - 1)
        score = float(np.sum(onset[idxs]))
        if score > best_score:
            best_score = score
            best_p = p
    # Normalize phase relative to t=0
    phase0 = (t0 + best_p) % beat_s
    return bpm, phase0


def find_strongest_onset(y: np.ndarray, sr: int, t_start: float, t_end: float) -> float:
    i0, i1 = int(t_start * sr), int(t_end * sr)
    win = int(0.02 * sr)
    seg = y[i0:i1]
    n = len(seg) // win
    rms = np.sqrt(np.mean(seg[: n * win].reshape(n, win) ** 2, axis=1))
    diff = np.maximum(0.0, np.diff(rms, prepend=rms[0]))
    k = int(np.argmax(diff))
    return t_start + k * (win / sr)


def find_local_dip(y: np.ndarray, sr: int, t_start: float, t_end: float) -> float:
    i0, i1 = int(t_start * sr), int(t_end * sr)
    win = int(0.05 * sr)
    seg = y[i0:i1]
    n = len(seg) // win
    rms = np.sqrt(np.mean(seg[: n * win].reshape(n, win) ** 2, axis=1))
    k = int(np.argmin(rms))
    return t_start + k * (win / sr)


def main() -> None:
    matches = glob.glob(str(ROOT / "audio" / "*vento*.mp3"))
    assert matches, "Could not find *vento*.mp3 in audio/"
    src = Path(matches[0])
    print(f"Source BGM: {src.name}")

    sr_a = 22050
    y = load_mono(src, sr_a)
    bpm_a, phase_a = find_exact_bpm_and_phase(y, sr_a, 16.0, 96.0)
    beat_s = 60.0 / bpm_a
    print(f"Part A BPM={bpm_a:.3f}, beat={beat_s:.4f}s, phase0={phase_a:.4f}s")

    # Locate key musical landmarks in source
    drop1_src = find_strongest_onset(y, sr_a, 14.7, 15.6)
    cut_a_end = find_local_dip(y, sr_a, 99.1, 100.0)
    piano_in_src = find_local_dip(y, sr_a, 222.8, 223.8)
    piano_boom_src = find_strongest_onset(y, sr_a, 233.2, 234.4)
    part_b_end = 291.50
    gap_s = 0.48  # clean half-second breath for Airport Chime #1
    tail_s = 3.00

    print(
        f"Landmarks (src): drop1={drop1_src:.3f}s, cutA_end={cut_a_end:.3f}s, "
        f"piano_in={piano_in_src:.3f}s, piano_boom={piano_boom_src:.3f}s"
    )

    # Render precision-cut WAV & MP3 via ffmpeg filter_complex
    OUT_WAV.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC_MP3.parent.mkdir(parents=True, exist_ok=True)

    part_b_dur = part_b_end - piano_in_src
    fade_out_a = 0.08
    fade_in_b = 0.04
    fc = (
        f"[0:a]atrim=start=0:end={cut_a_end:.4f},asetpts=PTS-STARTPTS,"
        f"afade=t=out:st={cut_a_end - fade_out_a:.4f}:d={fade_out_a:.4f}[a];"
        f"aevalsrc=0:c=stereo:s={SR}:d={gap_s:.4f}[g];"
        f"[0:a]atrim=start={piano_in_src:.4f}:end={part_b_end:.4f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:st=0:d={fade_in_b:.4f}[b];"
        f"aevalsrc=0:c=stereo:s={SR}:d={tail_s:.4f}[t];"
        f"[a][g][b][t]concat=n=4:v=0:a=1[out]"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-filter_complex", fc, "-map", "[out]", "-ar", str(SR), str(OUT_WAV)],
        check=True,
    )
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(OUT_WAV), "-b:a", "192k", str(OUT_PUBLIC_MP3)],
        check=True,
    )

    # Now analyze the final cut audio to produce beat grid & energy curve at 30fps
    y_cut = load_mono(OUT_WAV, sr_a)
    total_sec = len(y_cut) / sr_a
    total_frames = int(round(total_sec * FPS))

    part_b_offset = cut_a_end + gap_s
    piano_boom_cut = part_b_offset + (piano_boom_src - piano_in_src)

    # Compute per-frame RMS energy (normalized 0..1) and bass energy for reactive visuals
    b_bp, a_bp = butter(4, [40 / (sr_a / 2), 180 / (sr_a / 2)], btype="band")
    y_cut_bass = filtfilt(b_bp, a_bp, y_cut)
    spf = sr_a / FPS
    energy = []
    bass = []
    for f_idx in range(total_frames):
        s0 = int(f_idx * spf)
        s1 = min(len(y_cut), int((f_idx + 1) * spf))
        if s1 > s0:
            energy.append(float(np.sqrt(np.mean(y_cut[s0:s1] ** 2))))
            bass.append(float(np.sqrt(np.mean(y_cut_bass[s0:s1] ** 2))))
        else:
            energy.append(0.0)
            bass.append(0.0)
    max_e = max(energy) or 1.0
    max_b = max(bass) or 1.0
    energy_norm = [round(v / max_e, 3) for v in energy]
    bass_norm = [round(v / max_b, 3) for v in bass]

    # Build beat timestamps for Part A and Part B separately (locked to their phases)
    _, phase_b = find_exact_bpm_and_phase(y_cut, sr_a, piano_boom_cut, total_sec - tail_s - 6.0)
    beats = []
    # Part A beats aligned to drop1_src as downbeat
    n_pre = int(drop1_src / beat_s)
    t_start_a = drop1_src - n_pre * beat_s
    idx = 0
    t = t_start_a
    while t < cut_a_end - 0.05:
        bar_pos = (idx - n_pre) % 4
        beats.append(
            {
                "t": round(t, 4),
                "frame": int(round(t * FPS)),
                "part": "A",
                "downbeat": bar_pos == 0,
                "barPos": int(bar_pos),
            }
        )
        t += beat_s
        idx += 1

    # Part B beats aligned to piano_boom_cut as downbeat
    n_pre_b = int((piano_boom_cut - part_b_offset) / beat_s)
    t_start_b = piano_boom_cut - n_pre_b * beat_s
    idx_b = 0
    t = t_start_b
    while t < total_sec - tail_s - 4.0:
        bar_pos = (idx_b - n_pre_b) % 4
        beats.append(
            {
                "t": round(t, 4),
                "frame": int(round(t * FPS)),
                "part": "B",
                "downbeat": bar_pos == 0,
                "barPos": int(bar_pos),
            }
        )
        t += beat_s
        idx_b += 1

    # Compute act boundaries strictly snapped to downbeats
    def snap_downbeat(target_t: float) -> dict:
        dbs = [b for b in beats if b["downbeat"]]
        best = min(dbs, key=lambda b: abs(b["t"] - target_t))
        return best

    act1_start = snap_downbeat(drop1_src)  # ~15.0s
    act2_start = snap_downbeat(55.5)       # ~55.5s
    act3_start_t = cut_a_end               # ~99.5s (chime + piano)
    act3_boom = snap_downbeat(piano_boom_cut)  # ~110.5s
    act4_start = snap_downbeat(135.5)      # ~135.5s

    payload = {
        "fps": FPS,
        "bpm": round(bpm_a, 3),
        "beatSec": round(beat_s, 4),
        "totalSec": round(total_sec, 3),
        "totalFrames": total_frames,
        "cuts": {
            "partAEndSec": round(cut_a_end, 4),
            "gapSec": gap_s,
            "partBStartSec": round(part_b_offset, 4),
            "pianoBoomSec": round(piano_boom_cut, 4),
            "tailSec": tail_s,
        },
        "acts": {
            "prologue": {"startFrame": 0, "endFrame": act1_start["frame"]},
            "act1_huitian": {"startFrame": act1_start["frame"], "endFrame": act2_start["frame"]},
            "act2_dinner": {"startFrame": act2_start["frame"], "endFrame": int(round(act3_start_t * FPS))},
            "act3_airport": {
                "startFrame": int(round(act3_start_t * FPS)),
                "pianoInFrame": int(round(part_b_offset * FPS)),
                "boomFrame": act3_boom["frame"],
                "endFrame": act4_start["frame"],
            },
            "act4_finale": {"startFrame": act4_start["frame"], "endFrame": total_frames},
        },
        "beats": beats,
        "energy": energy_norm,
        "bass": bass_norm,
    }

    OUT_BEATS_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_BEATS_JSON.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUT_WAV.relative_to(ROOT)} & {OUT_PUBLIC_MP3.relative_to(ROOT)}")
    print(f"Wrote {OUT_BEATS_JSON.relative_to(ROOT)} ({len(beats)} beats, {total_frames} frames = {total_sec:.2f}s)")
    print("Act boundaries (frames / sec):")
    for k, v in payload["acts"].items():
        s_f, e_f = v["startFrame"], v["endFrame"]
        print(f"  {k:14s}: {s_f:4d}..{e_f:4d} ({s_f/FPS:6.2f}s .. {e_f/FPS:6.2f}s, dur={(e_f-s_f)/FPS:5.2f}s)")


if __name__ == "__main__":
    main()
