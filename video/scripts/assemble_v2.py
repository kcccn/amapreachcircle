"""拼接 v2 各章节镜头、叠加硬字幕，混入 mix_v2.wav，输出成片。

用法：python scripts/assemble_v2.py
依赖：out/scenes/v2/*.mp4、../audio/mix_v2.wav、../script/subtitles_v2.srt
"""
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
VIDEO = HERE.parent
ROOT = VIDEO.parent
SCENES = VIDEO / "out" / "scenes_v2"
SRT = ROOT / "script" / "subtitles_v2.srt"
MIX = ROOT / "audio" / "mix_v2.wav"
OUT = VIDEO / "out" / "final_v2.mp4"
CONCAT = VIDEO / "out" / "concat_v2.mp4"
FONT = "C\\:/Windows/Fonts/msyh.ttc"
SUBTITLE_Y = "h-155"  # CLAUDE.md §9.3：字幕统一 y = h - 155

ORDER = [
    "V2-A-Hook",
    "V2-B-Caliber",
    "V2-C1-Plains",
    "V2-C2-Rivers",
    "V2-C3-Valleys",
    "V2-D-TopTen",
    "V2-E-Coda",
    "V2-F-Method",
]


def parse_srt(path):
    blocks = re.split(r"\n\s*\n", path.read_text(encoding="utf-8").strip())
    cues = []
    for b in blocks:
        lines = b.strip().splitlines()
        if len(lines) < 3:
            continue
        a, _arrow, c = lines[1].partition(" --> ")
        cues.append((ts(a), ts(c), " ".join(lines[2:])))
    return cues


def ts(s):
    h, m, rest = s.strip().split(":")
    sec = float(rest.replace(",", "."))
    return int(h) * 3600 + int(m) * 60 + sec


def esc(text):
    return text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def main():
    missing = [n for n in ORDER if not (SCENES / f"{n}.mp4").exists()]
    if missing:
        raise SystemExit(f"缺少镜头：{missing}")

    lst = VIDEO / "out" / "concat_v2.txt"
    lst.write_text(
        "\n".join(f"file '{SCENES / (n + '.mp4')}'" for n in ORDER) + "\n",
        encoding="utf-8",
    )
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(CONCAT)],
        check=True,
        capture_output=True,
    )

    cues = parse_srt(SRT)
    filters = []
    for a, b, text in cues:
        filters.append(
            "drawtext=fontfile='%s':text='%s':fontsize=36:fontcolor=white:"
            "box=1:boxcolor=black@0.55:boxborderw=14:x=(w-text_w)/2:y=%s:"
            "enable='between(t,%f,%f)'" % (FONT, esc(text), SUBTITLE_Y, a, b)
        )
    script = VIDEO / "out" / "subs_v2.filter"
    script.write_text("[0:v]" + ",".join(filters) + "[v]\n", encoding="utf-8")

    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", str(CONCAT),
            "-i", str(MIX),
            "-filter_complex_script", str(script),
            "-map", "[v]",
            "-map", "1:a",
            "-c:v", "libx264",
            "-crf", "18",
            "-preset", "medium",
            "-pix_fmt", "yuv420p",
            "-r", "30",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ar", "48000",
            "-shortest",
            str(OUT),
        ],
        check=True,
        capture_output=True,
    )
    print("wrote", OUT)


if __name__ == "__main__":
    main()
