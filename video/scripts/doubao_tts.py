"""豆包语音合成大模型 3.0 (doubao-seed-tts-3.0) 生产脚本。

支持：
  1. 单段试听合成（附逐字时间戳 alignment JSON）
  2. 一键按章节合成 ep01_beijing_script.md 全片 6 节配音 + 精确时长与逐字对齐表

用法（在 reach_engine conda 环境下）：
  # 单段合成
  python -X utf8 video/scripts/doubao_tts.py --text "你好" --out video/out/voice_audition/sample.mp3

  # 批量合成全片定稿逐字稿（6 节独立 MP3 + alignments.json）
  python -X utf8 video/scripts/doubao_tts.py --script video/scripts/ep01_beijing_script.md --out-dir video/out/ep01_voice
"""
import argparse
import base64
import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT / ".env"
BASE_URL = "https://voice.cn-beijing.volces.com/api/v3/text-to-speech"
DEFAULT_MODEL = "doubao-seed-tts-3.0"
DEFAULT_SPEAKER = "multi_female_tuanzi_v3_uranus_bigtts"


def load_api_key() -> str:
    if os.environ.get("VOLC_TTS_API_KEY"):
        return os.environ["VOLC_TTS_API_KEY"].strip()
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "VOLC_TTS_API_KEY":
                return v.strip().strip('"').strip("'")
    raise RuntimeError("未找到 VOLC_TTS_API_KEY，请在 .env 或环境变量中配置")


def synthesize_tts3(
    text: str,
    out_mp3: Path,
    speaker: str = DEFAULT_SPEAKER,
    speed: float = 1.1,
    model_id: str = DEFAULT_MODEL,
) -> dict:
    api_key = load_api_key()
    url = f"{BASE_URL}/{speaker}/streaming"
    payload = {
        "text": text,
        "model_id": model_id,
        "enable_subtitle": True,
        "voice_settings": {"speed": speed},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "X-Api-Key": api_key,
            "Content-Type": "application/json",
        },
        method="POST",
    )

    audio = bytearray()
    segments = []
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            for raw_line in resp:
                s = raw_line.decode("utf-8", errors="replace").strip()
                if not s:
                    continue
                obj = json.loads(s)
                ev = obj.get("event")
                if ev == "audio" and obj.get("audio"):
                    audio.extend(base64.b64decode(obj["audio"]))
                elif ev == "alignment":
                    segments.append({
                        "text": obj.get("text", ""),
                        "words": [
                            {
                                "word": w.get("word", ""),
                                "startTime": w.get("startTime", 0.0),
                                "endTime": w.get("endTime", 0.0),
                            }
                            for w in (obj.get("words") or [])
                        ],
                    })
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {body}") from e

    if not audio:
        raise RuntimeError("接口未返回音频数据")

    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    out_mp3.write_bytes(audio)

    duration = 0.0
    for seg in segments:
        if seg["words"]:
            duration = max(duration, float(seg["words"][-1]["endTime"]))

    return {
        "file": str(out_mp3.relative_to(ROOT)).replace("\\", "/"),
        "speaker": speaker,
        "model_id": model_id,
        "speed": speed,
        "bytes": len(audio),
        "duration_sec": round(duration, 3),
        "segments": segments,
    }


def parse_script_sections(md_path: Path) -> list[dict]:
    """解析带标签或标准 Markdown 逐字稿中的 `## sec_xxx · 标题` 或 `### 01. 标题` 分块。"""
    lines = md_path.read_text(encoding="utf-8").splitlines()
    sections = []
    cur = None
    for line in lines:
        s = line.strip()
        m_new = re.match(r"^##\s+(sec_[0-9a-zA-Z_]+)\s*[·\-–—:]\s*(.+)$", s)
        m_old = re.match(r"^###\s+(\d+)\.\s+(.+)$", s)
        if m_new:
            if cur:
                sections.append(cur)
            cur = {"id": m_new.group(1), "title": m_new.group(2).strip(), "paragraphs": []}
            continue
        if m_old:
            if cur:
                sections.append(cur)
            num = m_old.group(1)
            title = re.sub(r"（.*?）", "", m_old.group(2)).strip()
            cur = {"id": f"sec_{num}", "title": title, "paragraphs": []}
            continue
        if not cur:
            continue
        if not s or s.startswith("---") or s.startswith("####") or s.startswith(">"):
            continue
        if s.startswith("`[") and s.endswith("]`"):
            continue
        clean = s.replace("**", "")
        clean = re.sub(r"（Isochrone）", "", clean)
        cur["paragraphs"].append(clean)
    if cur:
        sections.append(cur)

    for sec in sections:
        sec["text"] = "".join(sec["paragraphs"])
        sec["clean_text"] = re.sub(r"\[[^\]]+\]", "", sec["text"])
    return sections


def main():
    parser = argparse.ArgumentParser(description="豆包 TTS 3.0 语音合成工具")
    parser.add_argument("--speaker", default=DEFAULT_SPEAKER)
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--text", type=str, default="")
    parser.add_argument("--out", type=str, default="video/out/voice_audition/tts3_sample.mp3")
    parser.add_argument("--script", type=str, default="", help="Markdown 逐字稿路径，按分块批量合成")
    parser.add_argument("--out-dir", type=str, default="video/public/audio/ep01")
    args = parser.parse_args()

    if args.script:
        md_path = Path(args.script)
        if not md_path.is_absolute():
            md_path = ROOT / md_path
        out_dir = Path(args.out_dir)
        if not out_dir.is_absolute():
            out_dir = ROOT / out_dir
        sections = parse_script_sections(md_path)
        manifest = {"speaker": args.speaker, "speed": args.speed, "model_id": DEFAULT_MODEL, "sections": []}
        total_sec = 0.0
        for sec in sections:
            out_mp3 = (out_dir / f"{sec['id']}.mp3").resolve()
            print(f"[合成] {sec['id']} {sec['title']} ({len(sec['clean_text'])} 净字) -> {out_mp3.relative_to(ROOT)}")
            res = synthesize_tts3(sec["text"], out_mp3, speaker=args.speaker, speed=args.speed)
            spoken = "".join(w["word"] for seg in res["segments"] for w in seg["words"])
            # 校验是否有标签词泄漏到口播正文中
            tags = re.findall(r"\[([^\]]+)\]", sec["text"])
            leaked = [t for t in set(tags) if t in spoken]
            if leaked:
                print(f"  [!] 警告: 疑似标签被误读进正文: {leaked}")
            res["id"] = sec["id"]
            res["title"] = sec["title"]
            res["text"] = sec["clean_text"]
            res["tagged_text"] = sec["text"]
            manifest["sections"].append(res)
            total_sec += res["duration_sec"]
            print(f"       完成: {res['duration_sec']:.2f}s ({res['bytes']/1024:.1f} KB)")
        manifest["total_duration_sec"] = round(total_sec, 3)
        meta_path = out_dir / "voice_manifest.json"
        meta_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n全部完成！总净语音时长: {total_sec:.2f}s，对齐清单已写入 {meta_path.relative_to(ROOT)}")
    elif args.text:
        out_mp3 = Path(args.out)
        if not out_mp3.is_absolute():
            out_mp3 = ROOT / out_mp3
        res = synthesize_tts3(args.text, out_mp3.resolve(), speaker=args.speaker, speed=args.speed)
        print(f"完成: {out_mp3} ({res['duration_sec']:.2f}s, {res['bytes']/1024:.1f} KB)")
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
