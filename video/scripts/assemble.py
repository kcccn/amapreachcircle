"""拼接各镜头、叠加硬字幕与配音，输出成片。

用法：python scripts/assemble.py
依赖：out/scenes/*.mp4 与 ../audio/narration.wav、../script/subtitles.srt
"""
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
VIDEO = HERE.parent
ROOT = VIDEO.parent
SCENES = VIDEO / "out" / "scenes"
SRT = ROOT / "script" / "subtitles.srt"
NARR = ROOT / "audio" / "narration.wav"
OUT = VIDEO / "out" / "final.mp4"
CONCAT = VIDEO / "out" / "concat.mp4"
FONT = "C\\:/Windows/Fonts/msyh.ttc"

ORDER = [
    "S01-Hook",
    "S02-Caliber",
    "S03-Overview",
    "S04-BottomTen",
    "S05-Scroll",
    "S06-TopTen",
    "S07-ProvincialWar",
    "S08-Method",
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
    lst = VIDEO / "out" / "concat.txt"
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
            "box=1:boxcolor=black@0.55:boxborderw=14:x=(w-text_w)/2:y=h-175:"
            "enable='between(t,%f,%f)'" % (FONT, esc(text), a, b)
        )
    script = VIDEO / "out" / "subs.filter"
    script.write_text("[0:v]" + ",".join(filters) + "[v]\n", encoding="utf-8")

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(CONCAT),
            "-i",
            str(NARR),
            "-filter_complex_script",
            str(script),
            "-map",
            "[v]",
            "-map",
            "1:a",
            "-c:v",
            "libx264",
            "-crf",
            "18",
            "-preset",
            "medium",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-shortest",
            str(OUT),
        ],
        check=True,
        capture_output=True,
    )
    print("wrote", OUT)


if __name__ == "__main__":
    main()
