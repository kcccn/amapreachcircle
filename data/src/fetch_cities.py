"""抓取地级行政区坐标表。

来源：阿里云 DataV 行政区划（高德口径的行政区中心点）。
输出：data/raw/cities.csv
字段：adcode,name,province,level,lng_gcj,lat_gcj

说明：
- 只保留 level == "city" 的地级行政区（含地区、自治州、盟）。
- 直辖市的区县是 level == "district"，不会进入主榜（CLAUDE.md 1：直辖市待定）。
- DataV 的中心点为 GCJ-02，调用 Mapbox 前由 coord.py 转为 WGS84。
"""
import csv
import json
import sys
import time

import requests

from config import RAW, CITY_TABLE_URL, CITY_TABLE_FETCH_DATE

UA = {"User-Agent": "amapreachcircle-data/1.0"}
PROVINCES_URL = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json"


def get_json(url, tries=3):
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=40)
            r.raise_for_status()
            return r.json()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (2 ** i))
    raise RuntimeError(f"failed: {url}: {last}")


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    provinces = get_json(PROVINCES_URL)["features"]
    rows = []
    for p in provinces:
        pp = p["properties"]
        if pp.get("level") != "province" or "adcode" not in pp:
            continue
        if pp["adcode"] in (710000, 810000, 820000):  # 港澳台不进主榜
            continue
        adcode = pp["adcode"]
        url = CITY_TABLE_URL.format(adcode=adcode)
        try:
            feats = get_json(url)["features"]
        except Exception as e:  # noqa: BLE001
            print(f"[warn] {pp['name']} {adcode}: {e}", file=sys.stderr)
            continue
        for f in feats:
            q = f["properties"]
            if q.get("level") != "city":
                continue
            center = q.get("center")
            if not center:
                continue
            rows.append({
                "adcode": q["adcode"],
                "name": q["name"],
                "province": pp["name"],
                "level": q["level"],
                "lng_gcj": round(center[0], 6),
                "lat_gcj": round(center[1], 6),
            })
        time.sleep(0.2)

    # 去重（个别省界重复出现的飞地可能重复）
    seen, uniq = set(), []
    for r in rows:
        if r["adcode"] in seen:
            continue
        seen.add(r["adcode"])
        uniq.append(r)
    uniq.sort(key=lambda r: (r["province"], r["adcode"]))

    out = RAW / "cities_datav.csv"
    with out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["adcode", "name", "province", "level", "lng_gcj", "lat_gcj"])
        w.writeheader()
        w.writerows(uniq)

    print(f"wrote {out} rows={len(uniq)} fetched={CITY_TABLE_FETCH_DATE}")
    for r in uniq:
        if r["name"] in ("南京市", "苏州市", "成都市", "兰州市", "拉萨市", "海口市", "北京市"):
            print(r)


if __name__ == "__main__":
    main()
