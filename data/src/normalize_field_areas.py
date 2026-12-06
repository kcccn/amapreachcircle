"""把已生成时间场 meta 里的各档面积按比例归一到主榜的 60 分钟面积。

原因：一次请求 30 档等时圈时，Mapbox 返回的 60 分钟多边形与单档请求略有差异（<1%）。
主榜面积是唯一口径，画面 HUD 的最终数字必须严格等于 ranking.json，因此按比例缩放。

用法：python -X utf8 normalize_field_areas.py
"""
import json
import sys

from config import RANKING_JSON, ROOT

FIELDS = ROOT / "video" / "public" / "fields"


def main():
    rank = {c["adcode"]: c for c in json.loads(RANKING_JSON.read_text(encoding="utf-8"))["cities"]}
    n = 0
    for p in sorted(FIELDS.glob("*.json")):
        meta = json.loads(p.read_text(encoding="utf-8"))
        code = meta["adcode"]
        final = rank[code]["area_km2"]
        areas = meta["ring_area_km2"]
        if areas[-1] == final:
            continue
        k = final / areas[-1]
        meta["ring_area_km2"] = [round(a * k, 1) for a in areas]
        meta["ring_area_km2"][-1] = float(final)
        p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
        n += 1
        print(f"{code} {meta['name']}: {areas[-1]} -> {final}")
    print(f"归一 {n} 个城市")


if __name__ == "__main__":
    sys.exit(main())
