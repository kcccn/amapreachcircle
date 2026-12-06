"""为全部 52 座出镜城市抓取 10–60 分钟 6 档等时圈（用于“蔓延”动画）。

名单：
  - 全国前十名（10 城）
  - 全国 31 个省级行政区的省会与直辖市（31 城）
  - 11 座高辨识度特色代表城（鄂尔多斯、大连、宁波、舟山、厦门、青岛、深圳、大理、喀什、三亚、徐州）

先查缓存，命中不请求；失败重试 3 次；仍失败写入失败清单。
用法：python -X utf8 fetch_featured.py [--dry]
"""
import json
import os
import sys
import time
from datetime import datetime, timezone

import requests

from config import CACHE, OUT, MAPBOX_ISOCHRONE, REQUEST_INTERVAL_SEC, MAX_RETRIES, RANKING_JSON

GROUPS = {
    f"g{i}": list(range(2 + i * 8, min(61, 2 + (i + 1) * 8), 2))
    for i in range(8)
}  # 2, 4, 6, ..., 60 分钟共 30 档（每批最多 4 档，共 8 次请求/城）
OUT_DIR = CACHE / "multi2"

TOP_N = 10
EXTRA_NAMES = [
    # 11 座特色代表城
    "鄂尔多斯市",
    "大连市",
    "宁波市",
    "舟山市",
    "厦门市",
    "青岛市",
    "深圳市",
    "大理白族自治州",
    "喀什地区",
    "三亚市",
    "徐州市",
]


def resolve():
    data = json.loads(RANKING_JSON.read_text(encoding="utf-8"))
    cities = data["cities"]
    by_name = {c["name"]: c for c in cities}

    picked = {}
    # 1) 全国前十
    for c in sorted(cities, key=lambda c: c["rank"])[:TOP_N]:
        picked[c["adcode"]] = c
    # 2) 全部 31 省会 + 直辖市
    for c in cities:
        if c.get("is_capital") or c.get("is_municipality"):
            picked[c["adcode"]] = c
    # 3) 11 座特色代表城
    missing = []
    for n in EXTRA_NAMES:
        c = by_name.get(n)
        if c is None:
            missing.append(n)
        else:
            picked[c["adcode"]] = c
    return picked, missing


def fetch_one(token, adcode, name, key, minutes, lng, lat):
    path = OUT_DIR / f"{adcode}_{key}.json"
    if path.exists():
        return "cache"
    url = MAPBOX_ISOCHRONE.format(lng=f"{lng:.6f}", lat=f"{lat:.6f}")
    params = {
        "access_token": token,
        "contours_minutes": ",".join(str(m) for m in minutes),
        "polygons": "true",
        "denoise": 1,
        "generalize": 0,
    }
    last = None
    for attempt in range(MAX_RETRIES):
        try:
            r = requests.get(url, params=params, timeout=60)
            if r.status_code == 200:
                payload = r.json()
                rec = {
                    "adcode": adcode,
                    "name": name,
                    "requested_at": datetime.now(timezone.utc).isoformat(),
                    "center_wgs": [round(lng, 6), round(lat, 6)],
                    "params": {k: v for k, v in params.items() if k != "access_token"},
                    "response": payload,
                }
                path.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
                time.sleep(REQUEST_INTERVAL_SEC)
                return "ok"
            last = f"HTTP {r.status_code}: {r.text[:200]}"
        except Exception as e:  # noqa: BLE001
            last = f"{type(e).__name__}: {e}"
        time.sleep(2 ** attempt)
    return f"FAIL {last}"


def main():
    picked, missing = resolve()
    print(f"出镜城市 {len(picked)} 个；未解析：{missing}", flush=True)
    if missing:
        raise SystemExit("名单中有城市在 ranking.json 找不到，请修正名称")
    if "--dry" in sys.argv:
        for c in sorted(picked.values(), key=lambda c: c["rank"]):
            print(f"  #{c['rank']:>3} {c['name']} ({c['adcode']})")
        return

    token = os.environ.get("MAPBOX_TOKEN")
    if not token:
        raise SystemExit("MAPBOX_TOKEN 未设置")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    failures = []
    for c in sorted(picked.values(), key=lambda c: c["rank"]):
        adcode = c["adcode"]
        base = json.loads((CACHE / f"{adcode}.json").read_text(encoding="utf-8"))
        lng, lat = base["center_wgs"]
        for key, minutes in GROUPS.items():
            res = fetch_one(token, adcode, c["name"], key, minutes, lng, lat)
            if res != "cache":
                print(f"{c['name']} {key}: {res}", flush=True)
            if res.startswith("FAIL"):
                failures.append({"adcode": adcode, "name": c["name"], "group": key, "error": res})
    (OUT / "fetch_featured_failures.json").write_text(
        json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"全部完成，共 {len(picked)} 城，失败 {len(failures)}")


if __name__ == "__main__":
    main()
