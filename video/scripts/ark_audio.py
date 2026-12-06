"""火山方舟 Doubao Seed-Audio 1.5 (doubao-seed-audio-1-5-261128) 音频生成工具。

用法（在 reach_engine conda 环境下）：
  # 试听开篇片段（默认：干声科普男声 + 带 Vox 低频电子配乐版）
  python -X utf8 video/scripts/ark_audio.py --audition
"""
import argparse
import base64
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT / ".env"
ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3/contents/generations"
MODEL = "doubao-seed-audio-1-5-261128"


def load_ark_key() -> str:
    if os.environ.get("VOLC_ARK_API_KEY"):
        return os.environ["VOLC_ARK_API_KEY"].strip()
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "VOLC_ARK_API_KEY":
                return v.strip().strip('"').strip("'")
    raise RuntimeError("未找到 VOLC_ARK_API_KEY，请在 .env 或环境变量中配置")


def generate_audio(
    prompt_text: str,
    out_path: Path,
    output_format: str = "wav",
    sample_rate: int = 44100,
    speech_rate: int = 0,
    loudness_rate: int = 0,
    pitch_rate: int = 0,
) -> Path:
    api_key = load_ark_key()
    payload = {
        "model": MODEL,
        "content": [{"type": "text", "text": prompt_text}],
        "output_format": output_format,
        "audio_config": {
            "sample_rate": sample_rate,
            "speech_rate": speech_rate,
            "loudness_rate": loudness_rate,
            "pitch_rate": pitch_rate,
        },
        "watermark": False,
    }
    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            raw = resp.read()
            ct = resp.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {body}") from e

    out_path.parent.mkdir(parents=True, exist_ok=True)
    if "json" in ct or raw[:1] in (b"{", b"["):
        obj = json.loads(raw.decode("utf-8", errors="replace"))
        # 解析常见返回字段：content[].audio / data / url / b64
        audio_bytes = None
        audio_url = None
        if isinstance(obj, dict):
            # 1) data.url / data.audio_url / audio_url
            for k in ("audio_url", "url"):
                if isinstance(obj.get(k), str):
                    audio_url = obj[k]
            if not audio_url and isinstance(obj.get("data"), dict):
                d = obj["data"]
                for k in ("audio_url", "url"):
                    if isinstance(d.get(k), str):
                        audio_url = d[k]
                for k in ("audio", "audio_base64", "b64_json", "data"):
                    if isinstance(d.get(k), str) and len(d[k]) > 100:
                        audio_bytes = base64.b64decode(d[k])
                        break
            if not audio_url and isinstance(obj.get("content"), dict):
                audios = obj["content"].get("audios")
                if isinstance(audios, list) and audios and isinstance(audios[0], dict):
                    audio_url = audios[0].get("url")
            if not audio_url and not audio_bytes and isinstance(obj.get("content"), list):
                for item in obj["content"]:
                    if not isinstance(item, dict):
                        continue
                    if isinstance(item.get("audio_url"), dict) and item["audio_url"].get("url"):
                        audio_url = item["audio_url"]["url"]
                    elif isinstance(item.get("audio_url"), str):
                        audio_url = item["audio_url"]
                    elif isinstance(item.get("url"), str):
                        audio_url = item["url"]
                    elif isinstance(item.get("audio"), str) and len(item["audio"]) > 100:
                        audio_bytes = base64.b64decode(item["audio"])
            if not audio_url and not audio_bytes and isinstance(obj.get("data"), list) and obj["data"]:
                first = obj["data"][0]
                if isinstance(first, dict):
                    audio_url = first.get("url") or first.get("audio_url")
                    if not audio_url and isinstance(first.get("b64_json"), str):
                        audio_bytes = base64.b64decode(first["b64_json"])

        if audio_url:
            print(f"  -> 下载音频 URL: {audio_url[:80]}...")
            with urllib.request.urlopen(audio_url, timeout=120) as r2:
                audio_bytes = r2.read()

        if not audio_bytes:
            # 打印结构以便适配
            preview = json.dumps(obj, ensure_ascii=False)[:1000]
            raise RuntimeError(f"已收到 JSON 响应但未识别到音频字段，原始结构: {preview}")

        out_path.write_bytes(audio_bytes)
    else:
        out_path.write_bytes(raw)

    return out_path


AUDITION_CASES = [
    (
        "01_dry_male_doc",
        "安静的录音棚干声环境，无任何背景音乐和杂音。一位三十岁左右的年轻男性科普纪录片解说员，声音沉稳清澈、吐字清晰自然、像懂行的朋友在聊天，语速适中、略带好奇心地说道：“你有没有想过一个问题：从你现在所在的位置开车出发，不限方向，开满整整一个小时，所有能到达的地方连成一片，会是什么形状？在地理学和城市规划里，这张图有一个专门的名字，叫等时圈——它画出的不是距离，而是你在城市里真实的时间边界。”",
    ),
    (
        "02_vox_male_with_bgm",
        "音频以极简克制的深沉低频脉冲合成器开场，带有Vox数据纪录片般的科技质感与微弱的空间呼吸感，音量克制不压人声。一位三十岁左右的年轻男性科普解说员，声音沉稳清澈、吐字清晰、节奏利落地说道：“比如凌晨三点，从北京西单出发，一小时的等时圈能铺开大约八千九百平方公里——比半个北京市还大，边界早已跨出市界。”停顿一秒，低频脉冲微微收紧，解说员语气略微下沉说道：“但到了晚高峰六点，同样的起点，同样开满一小时，这片区域会直接缩水百分之九十五，只剩四百五十平方公里，是凌晨的大约二十分之一。”",
    ),
]


def main():
    parser = argparse.ArgumentParser(description="火山方舟 Seed-Audio 1.5 生成工具")
    parser.add_argument("--audition", action="store_true", help="生成开篇试听样本（纯干声 + 带Vox配乐）")
    parser.add_argument("--prompt", type=str, default="")
    parser.add_argument("--out", type=str, default="video/out/voice_audition/sample.wav")
    args = parser.parse_args()

    if args.audition:
        out_dir = ROOT / "video" / "out" / "voice_audition"
        for name, prompt in AUDITION_CASES:
            out_file = out_dir / f"{name}.wav"
            print(f"[生成] {name} -> {out_file.relative_to(ROOT)}")
            generate_audio(prompt, out_file)
            print(f"       完成 ({out_file.stat().st_size / 1024.0:.1f} KB)")
    elif args.prompt:
        out_file = Path(args.out)
        if not out_file.is_absolute():
            out_file = ROOT / out_file
        generate_audio(args.prompt, out_file)
        print(f"完成: {out_file} ({out_file.stat().st_size / 1024.0:.1f} KB)")
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
