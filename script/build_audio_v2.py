"""根据 timing_v2.json 拼合 v2 旁白音轨、生成字幕 SRT，并与原创 BGM 混音（含人声闪避 + -14 LUFS 响度归一）。

输出：
  audio/narration_v2.wav
  script/subtitles_v2.srt
  audio/bgm_v2.wav
  audio/mix_v2.wav
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TIMING = ROOT / "script" / "timing_v2.json"
NARR_DIR = ROOT / "audio" / "narration_v2"
OUT_NARR = ROOT / "audio" / "narration_v2.wav"
OUT_SRT = ROOT / "script" / "subtitles_v2.srt"
OUT_BGM = ROOT / "audio" / "bgm_v2.wav"
OUT_MIX = ROOT / "audio" / "mix_v2.wav"


def fmt_srt_ts(sec):
    ms = int(round(sec * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def split_subtitles(text, limit=18):
    parts = re.split(r"(?<=[，。；！？、：——])", text)
    chunks, cur = [], ""
    for p in parts:
        if not p:
            continue
        if len(cur) + len(p) <= limit:
            cur += p
        else:
            if cur:
                chunks.append(cur.rstrip("，。；、"))
            cur = p
    if cur:
        chunks.append(cur.rstrip("，。；、"))
    # 单句超过 limit 时再按字数切开，避免一行字幕过长；不切断连续的英文/数字单词
    out = []
    for c in chunks:
        while len(c) > limit:
            cut = limit
            while cut > 0 and cut < len(c) and re.match(r"[A-Za-z0-9]", c[cut]) and re.match(r"[A-Za-z0-9]", c[cut - 1]):
                cut -= 1
            if cut == 0:
                cut = limit
            out.append(c[:cut].rstrip("，。；、"))
            c = c[cut:].lstrip()
        if c:
            out.append(c)
    return [c for c in out if c]


def main():
    timing = json.loads(TIMING.read_text(encoding="utf-8"))
    total_sec = timing["total_sec"]

    inputs = ["-f", "lavfi", "-t", f"{total_sec:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    filter_parts = []
    mix_labels = ["[0:a]"]
    srt_cues = []
    in_idx = 1

    for sid, info in timing["sections"].items():
        base_t = info["start_sec"]
        for line in info["lines"]:
            t = base_t + line["rel_start"]
            mp3 = NARR_DIR / line["file"]
            inputs += ["-i", str(mp3)]
            delay_ms = int(round(t * 1000))
            lbl = f"[a{in_idx}]"
            filter_parts.append(f"[{in_idx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={delay_ms}|{delay_ms}{lbl}")
            mix_labels.append(lbl)
            in_idx += 1

            chunks = split_subtitles(line["text"])
            total_chars = max(1, sum(len(c) for c in chunks))
            ct = t
            for ch in chunks:
                cd = line["duration"] * (len(ch) / total_chars)
                srt_cues.append((ct, ct + cd, ch))
                ct += cd

    filter_complex = ";".join(filter_parts) + f";{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0[out]"
    subprocess.run(
        ["ffmpeg", "-y", *inputs, "-filter_complex", filter_complex, "-map", "[out]", "-ar", "48000", "-ac", "2", str(OUT_NARR)],
        check=True,
        capture_output=True,
    )
    print("wrote", OUT_NARR)

    srt_lines = []
    for idx, (a, b, txt) in enumerate(srt_cues, 1):
        srt_lines.append(f"{idx}\n{fmt_srt_ts(a)} --> {fmt_srt_ts(b)}\n{txt}\n")
    OUT_SRT.write_text("\n".join(srt_lines), encoding="utf-8")
    print(f"wrote {OUT_SRT} ({len(srt_cues)} cues)")

    subprocess.run(
        [sys.executable, "-X", "utf8", str(ROOT / "script" / "compose_bgm.py"), f"{total_sec:.2f}"],
        check=True,
    )

    mix_filter = (
        "[0:a]asplit=2[v_main][v_sc];"
        "[1:a]volume=0.16[bgm_low];"
        "[bgm_low][v_sc]sidechaincompress=threshold=0.02:ratio=4:attack=30:release=450[bgm_duck];"
        "[v_main][bgm_duck]amix=inputs=2:duration=first:normalize=0,"
        "loudnorm=I=-14:TP=-1.5:LRA=11[out]"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(OUT_NARR),
            "-i",
            str(OUT_BGM),
            "-filter_complex",
            mix_filter,
            "-map",
            "[out]",
            "-ar",
            "48000",
            "-ac",
            "2",
            str(OUT_MIX),
        ],
        check=True,
        capture_output=True,
    )
    print("wrote", OUT_MIX)


if __name__ == "__main__":
    main()
