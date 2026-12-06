"""生成统一口径的城市坐标表 data/raw/cities.csv（333 个地级行政区，不含 4 直辖市，直辖市由 add_municipalities.py 并入）。

数据源：阿里云 DataV 行政区划（高德口径行政区中心点，GCJ-02）。
说明：此前曾使用 GaoHR CN_city_2020.csv，经核查有 49 座城市偏离市区 10–636 km（如广州落在增城、杭州落在建德、兴安盟落在黑龙江），
      因此统一切换为高德/DataV 行政区中心点，保证全国口径统一且定位准确。
"""
import csv
import json
from datetime import date

from config import RAW
from coord import gcj02_to_wgs84

DATAV_CSV = RAW / "cities_datav.csv"
OUT_CSV = RAW / "cities.csv"
OUT_WGS = RAW / "cities_wgs.csv"
META = RAW / "cities_meta.json"


def is_municipality(code6):
    return code6[:2] in ("11", "12", "31", "50")


def is_provincial_direct(code6):
    return code6[2:4] == "90"


def main():
    current = [r for r in csv.DictReader(DATAV_CSV.open(encoding="utf-8"))]
    current = [r for r in current if int(r["adcode"]) % 100 == 0]

    out, wgs_rows = [], []
    for r in current:
        ad = r["adcode"]
        if is_municipality(ad) or is_provincial_direct(ad):
            continue
        lng_gcj = float(r["lng_gcj"])
        lat_gcj = float(r["lat_gcj"])
        lng_wgs, lat_wgs = gcj02_to_wgs84(lng_gcj, lat_gcj)
        out.append({
            "adcode": ad,
            "name": r["name"],
            "province": r["province"],
            "level": "city",
            "lng_gcj": round(lng_gcj, 6),
            "lat_gcj": round(lat_gcj, 6),
        })
        wgs_rows.append({
            "adcode": ad,
            "name": r["name"],
            "province": r["province"],
            "lng_wgs": round(lng_wgs, 6),
            "lat_wgs": round(lat_wgs, 6),
        })

    out.sort(key=lambda x: x["adcode"])
    wgs_rows.sort(key=lambda x: x["adcode"])
    with OUT_CSV.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["adcode", "name", "province", "level", "lng_gcj", "lat_gcj"])
        w.writeheader()
        w.writerows(out)
    with OUT_WGS.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["adcode", "name", "province", "lng_wgs", "lat_wgs"])
        w.writeheader()
        w.writerows(wgs_rows)

    meta = {
        "generated_at": date.today().isoformat(),
        "count": len(out),
        "source": "阿里云 DataV 行政区划（高德口径行政区中心点，GCJ-02）",
        "division_source": "阿里云 DataV 行政区划（高德口径）",
        "coordinate_note": "源为 GCJ-02，管线调用 Mapbox 前转为 WGS-84；已弃用含大面积错位的 CN_city_2020.csv",
    }
    META.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT_CSV} count={len(out)}")


if __name__ == "__main__":
    main()
