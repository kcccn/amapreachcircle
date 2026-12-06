"""抓取 Mapbox 等时圈并写入缓存。

用法：
  python fetch_isochrone.py --dev        # 5 城（上海、成都、兰州、拉萨、海口）
  python fetch_isochrone.py             # 全量 cities.csv

Token 只从环境变量 MAPBOX_TOKEN 读取（config.py 会加载 .env）。
原始响应写入 data/cache/{adcode}.json，含请求时间与参数；命中缓存不请求。
"""
import argparse
import csv
import json
import os
import time
from datetime import datetime, timezone

import requests

from config import (CACHE, OUT, RAW, MAPBOX_ISOCHRONE, ISOCHRONE_PARAMS,
                    REQUEST_INTERVAL_SEC, MAX_RETRIES)
from coord import gcj02_to_wgs84

DEV_ADCODES = ["310100", "510100", "620100", "540100", "460100"]
# 上海市（直辖市，暂不进主榜）；源表该行损坏，按市政府驻地 人民大道200号 覆盖
DEV_OVERRIDES = {"310100": {"name": "上海市", "province": "上海市", "lng_gcj": 121.473701, "lat_gcj": 31.230416}}


def load_cities(dev=False):
    rows = list(csv.DictReader((RAW / "cities.csv").open(encoding="utf-8")))
    by_code = {r["adcode"]: r for r in rows}
    if not dev:
        return rows
    out = []
    for ad in DEV_ADCODES:
        if ad in by_code:
            out.append(by_code[ad])
        elif ad in DEV_OVERRIDES:
            out.append({"adcode": ad, **DEV_OVERRIDES[ad]})
        else:
            raise SystemExit(f"dev city missing: {ad}")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dev", action="store_true")
    args = ap.parse_args()

    token = os.environ.get("MAPBOX_TOKEN")
    if not token:
        raise SystemExit("MAPBOX_TOKEN 未设置（可放在仓库根目录 .env）")

    cities = load_cities(args.dev)
    CACHE.mkdir(parents=True, exist_ok=True)
    failures = []
    for i, c in enumerate(cities, 1):
        ad = c["adcode"]
        cp = CACHE / f"{ad}.json"
        if cp.exists():
            print(f"[{i}/{len(cities)}] {c['name']} cache hit")
            continue
        lng_wgs, lat_wgs = gcj02_to_wgs84(float(c["lng_gcj"]), float(c["lat_gcj"]))
        url = MAPBOX_ISOCHRONE.format(lng=f"{lng_wgs:.6f}", lat=f"{lat_wgs:.6f}")
        params = {"access_token": token, **{k: str(v) for k, v in ISOCHRONE_PARAMS.items()}}
        last = None
        for attempt in range(MAX_RETRIES):
            try:
                r = requests.get(url, params=params, timeout=60)
                if r.status_code == 200:
                    payload = r.json()
                    record = {
                        "adcode": ad,
                        "name": c["name"],
                        "requested_at": datetime.now(timezone.utc).isoformat(),
                        "url": MAPBOX_ISOCHRONE,
                        "center_wgs": [round(lng_wgs, 6), round(lat_wgs, 6)],
                        "params": {k: v for k, v in ISOCHRONE_PARAMS.items()},
                        "response": payload,
                    }
                    cp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
                    n = len(payload.get("features", []))
                    print(f"[{i}/{len(cities)}] {c['name']} ok features={n}")
                    break
                last = f"HTTP {r.status_code}: {r.text[:200]}"
            except Exception as e:  # noqa: BLE001
                last = f"{type(e).__name__}: {e}"
            time.sleep(1.5 * (2 ** attempt))
        else:
            failures.append({"adcode": ad, "name": c["name"], "error": last})
            print(f"[{i}/{len(cities)}] {c['name']} FAILED {last}")
        time.sleep(REQUEST_INTERVAL_SEC)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "fetch_failures.json").write_text(
        json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8")
    if failures:
        print(f"FAILURES: {len(failures)} (see data/out/fetch_failures.json)")
    else:
        print("all fetched")


if __name__ == "__main__":
    main()
