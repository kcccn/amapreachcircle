"""核对 51 座出镜城市的时间场与主榜面积是否一致，并列出缺件。

用法：python -X utf8 check_featured.py
"""
import json
import sys

from config import RANKING_JSON, ROOT

FIELDS = ROOT / "video" / "public" / "fields"
BASEMAP = ROOT / "video" / "public" / "basemap"


def main():
    data = json.loads(RANKING_JSON.read_text(encoding="utf-8"))
    cities = data["cities"]
    by_name = {c["name"]: c for c in cities}
    picked = {c["adcode"]: c for c in sorted(cities, key=lambda c: c["rank"])[:10]}
    picked |= {c["adcode"]: c for c in cities if c.get("is_capital") or c.get("is_municipality")}
    for n in [
        "鄂尔多斯市", "大连市", "宁波市", "舟山市", "厦门市", "青岛市", "深圳市",
        "大理白族自治州", "喀什地区", "三亚市", "徐州市",
    ]:
        picked[by_name[n]["adcode"]] = by_name[n]

    missing_field, missing_bm, bad = [], [], []
    print(f"出镜城市 {len(picked)} 个")
    for code, c in sorted(picked.items(), key=lambda kv: kv[1]["rank"]):
        f = FIELDS / f"{code}.json"
        b = BASEMAP / f"{code}.json"
        if not f.exists():
            missing_field.append((code, c["name"]))
            continue
        meta = json.loads(f.read_text(encoding="utf-8"))
        a60 = meta["ring_area_km2"][-1]
        diff = abs(a60 - c["area_km2"]) / max(c["area_km2"], 1)
        flag = "" if diff < 0.005 else f"  !! 面积差 {diff * 100:.1f}%"
        if flag:
            bad.append((code, c["name"], a60, c["area_km2"]))
        if not b.exists():
            missing_bm.append((code, c["name"]))
        print(f"  #{c['rank']:>3} {c['name']:<10} 60min {a60:>8.1f} km²  主榜 {c['area_km2']:>6}{flag}")

    print(f"\n缺时间场 {len(missing_field)}：{missing_field}")
    print(f"缺底图 {len(missing_bm)}：{missing_bm}")
    print(f"面积不一致 {len(bad)}：{bad}")
    return 1 if (missing_field or missing_bm or bad) else 0


if __name__ == "__main__":
    sys.exit(main())
