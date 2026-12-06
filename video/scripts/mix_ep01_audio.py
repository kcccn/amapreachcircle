"""Pre-mix sample-accurate 48kHz stereo master audio for EP01-Beijing.

Replicates EP01Root.tsx's exact timeline, auto-ducking & swell BGM envelope,
dual-score crossfade (bgm_cinema + bgm_pulse), night ambience, 32 voice clips,
and 20 SFX events, bypassing Remotion 4.0's Windows 59-track temp-dir race.
"""
import json
import subprocess
from pathlib import Path
import numpy as np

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

    total_sec = cursor + 2.0
    total_frames = int(np.ceil(total_sec * FPS))
    total_samples = int(np.ceil((total_frames / FPS) * SR))
    clip_by_id = {c["id"]: c for c in clips}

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
        en = sec_bounds[act_defs[i + 1][1][0]][0] if i + 1 < len(act_defs) else total_sec
        acts[aid] = {"startSec": st, "endSec": en, "durSec": en - st}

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
    fade_out = np.clip(((total_frames / FPS) - t_arr) / 3.4, 0.0, 1.0)
    master_bgm = (0.30 - 0.155 * duck) * fade_in * fade_out

    in_p = np.clip((t_arr - (acts["act_02"]["startSec"] - 0.8)) / 2.6, 0.0, 1.0)
    out_p = np.clip((acts["act_04"]["startSec"] + 1.2 - t_arr) / 3.0, 0.0, 1.0)
    pulse_mix = np.minimum(in_p, out_p)

    bgm_c = load_stereo(ROOT / "video/public/audio/ep01/bgm_cinema.mp3")
    n_c = min(len(bgm_c), total_samples)
    mix[:n_c] += bgm_c[:n_c] * (master_bgm[:n_c] * (1.0 - pulse_mix[:n_c]))[:, None]

    bgm_p = load_stereo(ROOT / "video/public/audio/ep01/bgm_pulse.mp3")
    p_start = max(0.0, acts["act_02"]["startSec"] - 1.0)
    i0 = int(round(p_start * SR))
    p_dur = int(round((acts["act_02"]["durSec"] + acts["act_03"]["durSec"] + 3.0) * SR))
    n_p = min(len(bgm_p), p_dur, total_samples - i0)
    if n_p > 0:
        mix[i0:i0 + n_p] += bgm_p[:n_p] * (master_bgm[i0:i0 + n_p] * pulse_mix[i0:i0 + n_p] * 0.92)[:, None]

    # 2. Night ambience
    amb = load_stereo(ROOT / "video/public/audio/ep01/sfx/night_ambience.mp3")
    for aid, vol, fi, fo in [("act_01", 0.08, 1.5, 2.0), ("act_04", 0.07, 2.0, 2.5)]:
        st, dur_s = acts[aid]["startSec"], acts[aid]["durSec"]
        i0 = int(round(st * SR))
        n = min(len(amb), int(round(dur_s * SR)), total_samples - i0)
        if n > 0:
            lt = np.arange(n, dtype=np.float32) / SR
            env = vol * np.clip(lt / fi, 0.0, 1.0) * np.clip((dur_s - lt) / fo, 0.0, 1.0)
            mix[i0:i0 + n] += amb[:n] * env[:, None]

    # 3. 32 voice clips
    for c in clips:
        add_clip(load_stereo(ROOT / c["file"]), c["startSec"], 1.0)

    # 4. 20 SFX events
    c = clip_by_id
    sfx_events = [
        ("pulse_start.mp3", c["sec_01a_02"]["startSec"] + 0.3, 0.42),
        ("breath_swell.mp3", c["sec_01a_02"]["startSec"] + 4.8, 0.44),
        ("time_shift.mp3", c["sec_01b_01"]["startSec"] - 0.1, 0.38),
        ("sub_drop.mp3", c["sec_01b_02"]["startSec"] + 1.5, 0.50),
        ("reveal_chime.mp3", c["sec_01b_02"]["startSec"] + 1.6, 0.38),
        ("camera_whoosh.mp3", c["sec_01b_02"]["startSec"] + 2.9, 0.46),
        ("breath_swell.mp3", c["sec_01b_03"]["startSec"] + 0.1, 0.46),
        ("camera_whoosh.mp3", c["sec_02_01"]["startSec"], 0.36),
        ("pulse_start.mp3", c["sec_02_04"]["startSec"], 0.36),
        ("breath_swell.mp3", c["sec_02_05"]["startSec"] + 4.4, 0.46),
        ("camera_whoosh.mp3", c["sec_03a_01"]["startSec"], 0.36),
        ("pulse_start.mp3", c["sec_03a_04"]["startSec"], 0.42),
        ("breath_swell.mp3", c["sec_03a_04"]["startSec"] + 3.6, 0.42),
        ("camera_whoosh.mp3", c["sec_03b_01"]["startSec"], 0.38),
        ("breath_swell.mp3", c["sec_03b_02"]["startSec"] + 0.2, 0.44),
        ("camera_whoosh.mp3", c["sec_04a_01"]["startSec"], 0.34),
        ("pulse_start.mp3", c["sec_04a_02"]["startSec"] - 0.1, 0.36),
        ("breath_swell.mp3", c["sec_04a_04"]["startSec"] - 0.88, 0.52),
        ("camera_whoosh.mp3", c["sec_05_01"]["startSec"], 0.32),
        ("callout_tick.mp3", c["sec_05_03"]["startSec"] + 1.6, 0.30),
    ]
    sfx_cache = {}
    for fn, at_sec, vol in sfx_events:
        if fn not in sfx_cache:
            sfx_cache[fn] = load_stereo(ROOT / "video/public/audio/ep01/sfx" / fn)
        add_clip(sfx_cache[fn], max(0.0, at_sec), vol)

    peak = float(np.max(np.abs(mix)))
    if peak > 0.96:
        mix = np.tanh(mix / 0.96) * 0.96

    out_m4a = ROOT / "video/out/EP01_master_audio.m4a"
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
