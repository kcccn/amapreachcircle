"""把 4 个直辖市并入城市坐标表（337 城口径）。

直辖市不是地级行政区，DataV 抓取阶段被排除；这里从 GaoHR 2020 政府驻地表补入，
与其余城市同一来源、同一转换流程。
"""
import csv

from config import RAW
from coord import wgs84_to_gcj02

TARGETS = [
    ("110100", "北京市", "北京市", 116.3979471, 39.9081726),
    ("120100", "天津市", "天津市", 117.195264, 39.084253),
    # 源表上海市该行字段错位，按市政府驻地（人民大道 200 号）覆盖
    ("310100", "上海市", "上海市", 121.473701, 31.230416),
    ("500100", "重庆市", "重庆市", 106.548283, 29.565550),
]


def main():
    path = RAW / "cities.csv"
    rows = list(csv.DictReader(path.open(encoding="utf-8")))
    have = {r["adcode"] for r in rows}
    added = []
    for ad, name, prov, lng_wgs, lat_wgs in TARGETS:
        if ad in have:
            continue
        lng, lat = wgs84_to_gcj02(lng_wgs, lat_wgs)
        added.append(
            {
                "adcode": ad,
                "name": name,
                "province": prov,
                "level": "municipality",
                "lng_gcj": f"{lng:.6f}",
                "lat_gcj": f"{lat:.6f}",
            }
        )
    if added:
        with path.open("a", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["adcode", "name", "province", "level", "lng_gcj", "lat_gcj"])
            for r in added:
                w.writerow(r)
    print(f"added {len(added)} municipalities, total {len(rows) + len(added)}")


if __name__ == "__main__":
    main()
