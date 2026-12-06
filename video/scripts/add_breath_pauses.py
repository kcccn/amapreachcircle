"""按纪录片节奏为豆包 TTS 3.0 音频精准补足句间/段间气口，并同步平移 voice_manifest.json 词级时间戳。

特点：
1. 自动备份原始干声至 video/out/ep01_voice_raw/（可随时无损重调气口时长，无需重调 API）。
2. 在每个句末（。？！）既有静音中点切开，插入精准毫秒静音 + 10ms 余弦微淡入淡出，零爆音。
3. 支持三档气口：
   - 句内普通句末：target_sentence = 0.72s
   - 段落换行停顿：target_paragraph = 0.95s
   - 关键反转/金句留白：target_dramatic = 1.15s
4. 同步平移所有后续字的 startTime / endTime 与总时长，Remotion 字幕/动画 100% 精准对齐。
"""
import json
import math
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
AUDIO_DIR = ROOT / "video" / "public" / "audio" / "ep01"
CLIPS_DIR = AUDIO_DIR / "clips"
RAW_BACKUP_DIR = ROOT / "video" / "out" / "ep01_voice_raw"
SCRIPT_MD = ROOT / "video" / "scripts" / "ep01_beijing_script.md"

TARGET_SENTENCE_SEC = 0.72
TARGET_PARAGRAPH_SEC = 0.95
TARGET_DRAMATIC_SEC = 1.15

# 关键转折/金句末尾短语（命中则拉宽至 1.15s 纪录片留白）
DRAMATIC_ENDINGS = (
    "没有车。",
    "的边界。",
    "摸不到。",
    "三十倍。",
    "在呼吸。",
    "早抵达。",
    "举步维艰。",
    "才能抵达。",
    "自己的工作。",
    "近了起来。",
    "门的时候。",
    "开始收缩。",
    "见面的朋友。",
    "怎样的生活。",
    "什么形状呢？",
)


def load_paragraph_endings(md_path: Path) -> set[str]:
    """从定稿逐字稿提取每个独立自然段的末尾 4 个字符，用于识别段落级换行。"""
    endings = set()
    for line in md_path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        if len(s) >= 4:
            endings.add(s[-4:])
    return endings


def ensure_raw_backup():
    RAW_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    raw_manifest = RAW_BACKUP_DIR / "voice_manifest.json"
    if not raw_manifest.exists():
        print(f"[备份] 首次运行，备份原始干声至 {RAW_BACKUP_DIR.relative_to(ROOT)}")
        shutil.copy2(AUDIO_DIR / "voice_manifest.json", raw_manifest)
        for mp3 in AUDIO_DIR.glob("sec_*.mp3"):
            shutil.copy2(mp3, RAW_BACKUP_DIR / mp3.name)


def decode_mp3_to_pcm(mp3_path: Path) -> tuple[np.ndarray, int, int]:
    tmp_wav = mp3_path.with_suffix(".tmp_dec.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(mp3_path), str(tmp_wav)],
        check=True,
    )
    with wave.open(str(tmp_wav), "rb") as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        n = wf.getnframes()
        raw = wf.readframes(n)
    tmp_wav.unlink(missing_ok=True)
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
    if ch > 1:
        arr = arr.reshape(-1, ch)
    return arr, sr, ch


def encode_pcm_to_mp3(arr: np.ndarray, sr: int, ch: int, out_mp3: Path):
    tmp_wav = out_mp3.with_suffix(".tmp_enc.wav")
    pcm = np.clip(np.round(arr), -32768, 32767).astype(np.int16)
    with wave.open(str(tmp_wav), "wb") as wf:
        wf.setnchannels(ch)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-i", str(tmp_wav),
            "-codec:a", "libmp3lame", "-b:a", "192k",
            str(out_mp3),
        ],
        check=True,
    )
    tmp_wav.unlink(missing_ok=True)


def find_silence_valley(
    mono: np.ndarray, sr: int, approx_start: float, approx_end: float
) -> tuple[float, float, float]:
    """在真实 PCM 波形中搜索句末静音谷，返回 (谷中心秒数, 实际静音时长秒数, 切点RMS)。"""
    # 豆包 alignment 时间戳与解码后 MP3 波形存在 0.15~0.35s 偏移，扩大窗口找真实静音谷
    search_lo = max(0.0, approx_start - 0.10)
    search_hi = min(len(mono) / sr, approx_end + 0.65)
    win = int(0.030 * sr)  # 30ms 滑窗
    step = int(0.010 * sr)  # 10ms 步长

    i0 = int(search_lo * sr)
    i1 = int(search_hi * sr)
    times = []
    rms_vals = []
    for pos in range(i0, max(i0 + 1, i1 - win), step):
        seg = mono[pos : pos + win]
        rms = float(np.sqrt(np.mean(seg * seg)))
        times.append((pos + win / 2.0) / sr)
        rms_vals.append(rms)

    if not rms_vals:
        mid = (approx_start + approx_end) / 2.0
        return mid, max(0.0, approx_end - approx_start), 0.0

    rms_arr = np.array(rms_vals)
    min_idx = int(np.argmin(rms_arr))
    min_rms = float(rms_arr[min_idx])

    # 以全局最低点向外扩展，找到连续静音谷 (RMS < max(120, min_rms * 3))
    thresh = max(120.0, min_rms * 3.0)
    left = min_idx
    while left > 0 and rms_arr[left - 1] <= thresh:
        left -= 1
    right = min_idx
    while right < len(rms_arr) - 1 and rms_arr[right + 1] <= thresh:
        right += 1

    valley_start = times[left]
    valley_end = times[right]
    valley_mid = (valley_start + valley_end) / 2.0
    valley_dur = max(0.0, valley_end - valley_start)
    mid_idx = (left + right) // 2
    return valley_mid, valley_dur, float(rms_arr[mid_idx])


def process_section(sec: dict, para_endings: set[str]) -> dict:
    sec_id = sec["id"]
    raw_mp3 = RAW_BACKUP_DIR / f"{sec_id}.mp3"
    out_mp3 = AUDIO_DIR / f"{sec_id}.mp3"

    audio, sr, ch = decode_mp3_to_pcm(raw_mp3)
    mono = audio.mean(axis=1) if ch > 1 else audio
    words = [w for seg in sec["segments"] for w in seg["words"]]

    # 找出所有句末切点（基于真实波形静音谷）及需要补足的静音时长
    inserts = []  # list of (audio_split_t, align_split_t, add_sec, label)
    for i in range(len(words) - 1):
        w_cur = words[i]
        w_nxt = words[i + 1]
        if w_cur["word"] not in "。？！":
            continue
        align_end = float(w_cur["endTime"])
        align_nxt = float(w_nxt["startTime"])
        valley_mid, actual_gap, splice_rms = find_silence_valley(mono, sr, align_end, align_nxt)

        tail_str = "".join(words[k]["word"] for k in range(max(0, i - 5), i + 1))

        if any(tail_str.endswith(d) for d in DRAMATIC_ENDINGS):
            target = TARGET_DRAMATIC_SEC
            kind = "金句/转折"
        elif any(tail_str.endswith(p) for p in para_endings):
            target = TARGET_PARAGRAPH_SEC
            kind = "段间"
        else:
            target = TARGET_SENTENCE_SEC
            kind = "句间"

        add_sec = target - actual_gap
        if add_sec > 0.04:
            align_mid = (align_end + align_nxt) / 2.0
            inserts.append((
                valley_mid,
                align_mid,
                add_sec,
                f"{kind}(实测{actual_gap:.2f}s->{target:.2f}s, RMS={splice_rms:4.1f}) ...{tail_str[-4:]}",
            ))

    # 确保切点严格递增
    inserts.sort(key=lambda x: x[0])

    # 切分并插入静音（带 10ms 余弦微淡入淡出，防止拼接咔哒声）
    fade_n = int(0.010 * sr)
    chunks = []
    prev_idx = 0
    total_len = len(audio)
    for split_t, _align_t, add_sec, desc in inserts:
        idx = max(prev_idx, min(total_len, int(round(split_t * sr))))
        seg_arr = audio[prev_idx:idx].copy()
        if len(seg_arr) > fade_n:
            ramp_out = 0.5 * (1.0 + np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32)))
            if ch > 1:
                ramp_out = ramp_out[:, None]
            seg_arr[-fade_n:] *= ramp_out
        chunks.append(seg_arr)

        sil_n = int(round(add_sec * sr))
        sil = np.zeros((sil_n, ch), dtype=np.float32) if ch > 1 else np.zeros(sil_n, dtype=np.float32)
        chunks.append(sil)
        prev_idx = idx
        print(f"    + {add_sec:.2f}s @ {split_t:5.2f}s  {desc}")

    tail_arr = audio[prev_idx:].copy()
    if chunks and len(tail_arr) > fade_n:
        ramp_in = 0.5 * (1.0 - np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32)))
        if ch > 1:
            ramp_in = ramp_in[:, None]
        tail_arr[:fade_n] *= ramp_in
    chunks.append(tail_arr)

    # 给拼接后的中间语音段开头加 10ms 微淡入
    for ci in range(2, len(chunks) - 1, 2):
        seg_arr = chunks[ci]
        if len(seg_arr) > fade_n:
            ramp_in = 0.5 * (1.0 - np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32)))
            if ch > 1:
                ramp_in = ramp_in[:, None]
            seg_arr[:fade_n] *= ramp_in

    merged = np.concatenate(chunks, axis=0)
    encode_pcm_to_mp3(merged, sr, ch, out_mp3)

    # 同步导出“单句独立切片”（供 Remotion 像剪辑软件时间轴一样自由拖动句间留白）
    CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    # 构造每个单句切片的音频区间 [a_start, a_end] 与词级时间戳区间 [al_start, al_end]
    audio_bounds = [0] + [max(0, min(total_len, int(round(x[0] * sr)))) for x in inserts] + [total_len]
    align_bounds = [0.0] + [x[1] for x in inserts] + [1e9]
    # 每个切点后的默认建议留白（最后一句默认留 1.20s 跨节转场）
    gap_after_list = []
    for _sp_t, _al_t, add_s, desc in inserts:
        # 从 desc 解析目标停顿，或用默认档位
        if "金句/转折" in desc:
            gap_after_list.append(TARGET_DRAMATIC_SEC)
        elif "段间" in desc:
            gap_after_list.append(TARGET_PARAGRAPH_SEC)
        else:
            gap_after_list.append(TARGET_SENTENCE_SEC)
    gap_after_list.append(1.20)  # 章节末尾默认呼吸留白

    clips_meta = []
    for ci in range(len(audio_bounds) - 1):
        i0, i1 = audio_bounds[ci], audio_bounds[ci + 1]
        al0, al1 = align_bounds[ci], align_bounds[ci + 1]
        clip_arr = audio[i0:i1].copy()
        if len(clip_arr) > fade_n:
            ramp_in = 0.5 * (1.0 - np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32)))
            ramp_out = 0.5 * (1.0 + np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32)))
            if ch > 1:
                ramp_in = ramp_in[:, None]
                ramp_out = ramp_out[:, None]
            if ci > 0:
                clip_arr[:fade_n] *= ramp_in
            if ci < len(audio_bounds) - 2:
                clip_arr[-fade_n:] *= ramp_out

        clip_id = f"{sec_id}_{ci + 1:02d}"
        clip_mp3 = CLIPS_DIR / f"{clip_id}.mp3"
        encode_pcm_to_mp3(clip_arr, sr, ch, clip_mp3)

        # 提取该切片包含的逐字时间戳（转为切片内部相对时间）
        clip_t0_sec = i0 / sr
        clip_words = []
        for w in words:
            st = float(w["startTime"])
            et = float(w["endTime"])
            if al0 <= st < al1:
                clip_words.append({
                    "word": w["word"],
                    "startTime": round(max(0.0, st - clip_t0_sec), 3),
                    "endTime": round(max(0.0, et - clip_t0_sec), 3),
                })

        clips_meta.append({
            "id": clip_id,
            "section_id": sec_id,
            "file": str(clip_mp3.relative_to(ROOT)).replace("\\", "/"),
            "duration_sec": round(len(clip_arr) / sr, 3),
            "default_gap_after_sec": gap_after_list[ci],
            "text": "".join(w["word"] for w in clip_words),
            "words": clip_words,
        })

    # 同步平移所有词级时间戳
    new_sec = json.loads(json.dumps(sec, ensure_ascii=False))
    for seg in new_sec["segments"]:
        for w in seg["words"]:
            st = float(w["startTime"])
            et = float(w["endTime"])
            shift = sum(add_s for _sp_t, al_t, add_s, _ in inserts if st >= al_t)
            w["startTime"] = round(st + shift, 3)
            w["endTime"] = round(et + shift, 3)

    new_dur = round(len(merged) / sr, 3)
    new_sec["duration_sec"] = new_dur
    new_sec["bytes"] = out_mp3.stat().st_size
    new_sec["pauses_added_sec"] = round(sum(x[2] for x in inserts), 3)
    new_sec["clips"] = clips_meta
    return new_sec


def main():
    ensure_raw_backup()
    para_endings = load_paragraph_endings(SCRIPT_MD)
    raw_manifest = json.loads((RAW_BACKUP_DIR / "voice_manifest.json").read_text(encoding="utf-8"))

    new_manifest = {
        "speaker": raw_manifest["speaker"],
        "speed": raw_manifest["speed"],
        "model_id": raw_manifest["model_id"],
        "breath_padded": True,
        "sections": [],
    }
    all_clips = []
    total_sec = 0.0
    for sec in raw_manifest["sections"]:
        print(f"[加气口+切片] {sec['id']} {sec['title']} (原 {sec['duration_sec']:.2f}s)")
        updated = process_section(sec, para_endings)
        all_clips.extend(updated.pop("clips"))
        new_manifest["sections"].append(updated)
        total_sec += updated["duration_sec"]
        print(f"       -> 新时长: {updated['duration_sec']:.2f}s (+{updated['pauses_added_sec']:.2f}s)")

    new_manifest["total_duration_sec"] = round(total_sec, 3)
    (AUDIO_DIR / "voice_manifest.json").write_text(
        json.dumps(new_manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    timeline_meta = {
        "speaker": raw_manifest["speaker"],
        "speed": raw_manifest["speed"],
        "model_id": raw_manifest["model_id"],
        "note": "单句可拖动时间轴切片清单：Remotion 按序列挂载每个 clip，可按画面节奏自由调整每句的 gap_after_sec，无需重跑 TTS 或重剪音频。",
        "clip_count": len(all_clips),
        "clips": all_clips,
    }
    (AUDIO_DIR / "timeline_clips.json").write_text(
        json.dumps(timeline_meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"\n全部完成！整段总净时长: {total_sec:.2f}s；已同步导出 {len(all_clips)} 条可拖动单句切片至 {CLIPS_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
