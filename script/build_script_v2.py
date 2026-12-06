"""把 narration_v2.json 的占位符替换成 ranking.json 里的数据，并用 edge-tts 分句合成配音与时间轴。

输出：
  script/narration_v2_filled.json
  audio/narration_v2/{sec_id}_{idx}.mp3
  script/timing_v2.json   （每个镜头、每句的精确起始时间、时长与帧数）
"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RANKING = ROOT / "data" / "out" / "ranking.json"
SRC = ROOT / "script" / "narration_v2.json"
OUT_FILLED = ROOT / "script" / "narration_v2_filled.json"
OUT_AUDIO_DIR = ROOT / "audio" / "narration_v2"
OUT_TIMING = ROOT / "script" / "timing_v2.json"
FPS = 30


def short(name):
    s = re.sub(r"(市|地区|盟|林区|特别行政区)$", "", name)
    s = re.sub(r"自治州$", "", s)
    ethnic = (
        "蒙古|藏|维吾尔|回|哈萨克|柯尔克孜|锡伯|塔吉克|乌孜别克|俄罗斯|达斡尔|鄂温克|鄂伦春|赫哲|满|朝鲜|壮|苗|侗|瑶|白|土家|哈尼|傣|傈僳|佤|拉祜|纳西|景颇|布朗|阿昌|普米|怒|德昂|独龙|基诺|彝|水|仡佬|布依|羌|土|仫佬|毛南|京|高山|黎|畲"
    )
    pattern = re.compile(rf"({ethnic})+族?$")
    while True:
        m = pattern.search(s)
        if not m or len(s) - len(m.group(0)) < 2:
            break
        s = s[: -len(m.group(0))]
    return s


def short_prov(p):
    return re.sub(r"(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$", "", p)


def synth(text, path, voice, rate="+0%"):
    subprocess.run(
        [
            "edge-tts",
            "--voice",
            voice,
            "--rate",
            rate,
            "--text",
            text,
            "--write-media",
            str(path),
        ],
        check=True,
        capture_output=True,
    )


def probe_duration(path):
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return float(out.stdout.strip())


def main():
    data = json.loads(RANKING.read_text(encoding="utf-8"))
    cities = data["cities"]
    by_rank = {c["rank"]: c for c in cities}
    by_name = {c["name"]: c for c in cities}
    last_nz = next(c for c in sorted(cities, key=lambda c: -c["rank"]) if c["area_km2"] > 0)

    vals = {
        "cities.length": str(len(cities)),
        "top1.name": short(by_rank[1]["name"]),
        "top1.area": str(int(round(by_rank[1]["area_km2"]))),
        "ratio": str(round(by_rank[1]["area_km2"] / last_nz["area_km2"])),
    }
    for r in range(1, 11):
        c = by_rank[r]
        vals[f"{r}.rank"] = str(c["rank"])
        vals[f"{r}.name"] = short(c["name"])
        vals[f"{r}.province"] = short_prov(c["province"])
        vals[f"{r}.area"] = str(int(round(c["area_km2"])))

    named = {
        "beijing": "北京市",
        "shanghai": "上海市",
        "wuhan": "武汉市",
        "zhengzhou": "郑州市",
        "jinan": "济南市",
        "hangzhou": "杭州市",
        "guangzhou": "广州市",
        "yinchuan": "银川市",
    }
    for key, cname in named.items():
        c = by_name[cname]
        vals[f"{key}.rank"] = str(c["rank"])
        vals[f"{key}.name"] = short(c["name"])
        vals[f"{key}.area"] = str(int(round(c["area_km2"])))

    def fill(text):
        def repl(m):
            k = m.group(1)
            if k not in vals:
                raise KeyError(f"未知占位符: {k}")
            return vals[k]
        return re.sub(r"\{([a-zA-Z0-9_.]+)\}", repl, text)

    spec = json.loads(SRC.read_text(encoding="utf-8"))
    voice = spec["voice"]
    default_rate = spec.get("rate", "+0%")
    OUT_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    # 清理旧的 mp3 防止残留
    for old in OUT_AUDIO_DIR.glob("*.mp3"):
        old.unlink()

    filled_sections = []
    timing = {"fps": FPS, "sections": {}, "total_sec": 0.0, "total_frames": 0}
    cur_t = 0.0

    for sec in spec["sections"]:
        sid = sec["id"]
        rate = sec.get("rate", default_rate)
        lines_out = []
        line_timings = []
        rel_t = 0.25  # 镜头开场 0.25s 后进人声
        for idx, item in enumerate(sec["lines"], 1):
            raw = item["text"] if isinstance(item, dict) else item
            pause = float(item.get("pause_after", 0.5)) if isinstance(item, dict) else 0.5
            text = fill(raw)
            lines_out.append({"text": text, "pause_after": pause})
            mp3 = OUT_AUDIO_DIR / f"{sid}_{idx}.mp3"
            print(f"synth {mp3.name} ({len(text)} 字)", flush=True)
            synth(text, mp3, voice, rate)
            dur = round(probe_duration(mp3), 3)
            line_timings.append(
                {
                    "file": mp3.name,
                    "text": text,
                    "rel_start": round(rel_t, 3),
                    "duration": dur,
                    "pause_after": pause,
                }
            )
            rel_t += dur + pause

        filled_sections.append({"id": sid, "rate": rate, "lines": lines_out})
        sec_frames = int(round(rel_t * FPS))
        sec_dur = round(sec_frames / FPS, 3)

        timing["sections"][sid] = {
            "start_sec": round(cur_t, 3),
            "duration_sec": sec_dur,
            "frames": sec_frames,
            "lines": line_timings,
        }
        cur_t += sec_dur

    timing["total_sec"] = round(cur_t, 3)
    timing["total_frames"] = sum(s["frames"] for s in timing["sections"].values())
    OUT_FILLED.write_text(
        json.dumps({"voice": voice, "rate": default_rate, "sections": filled_sections}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    OUT_TIMING.write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n=== V2 52城版总时长：{timing['total_sec']:.1f}s ({timing['total_sec']/60:.2f} 分钟 / {timing['total_frames']} 帧) ===")
    for sid, info in timing["sections"].items():
        print(f"  {sid:6s} start={info['start_sec']:6.1f}s  dur={info['duration_sec']:5.1f}s ({info['frames']:4d}f)")


if __name__ == "__main__":
    main()
