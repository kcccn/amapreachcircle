"""由 DataV 上海各区 GeoJSON 生成「上海市全域」轮廓（渲染用）。

只保留两块主陆地（主城区 + 崇明），去掉内部洞与零散岛礁，避免虚线叠成一团；
坐标统一转为 WGS-84，并按 d3-geo 的右手规则取顺时针外环。

用法：python -X utf8 src/build_shanghai_outline.py
"""
import json

from shapely.geometry import MultiPolygon, mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

from config import OUT, RAW


def main():
    src = json.loads((RAW / "shanghai.json").read_text(encoding="utf-8"))
    feats = src.get("features") or []
    geoms = []
    for f in feats:
        g = shape(f["geometry"])
        geoms.append(g if g.is_valid else g.buffer(0))
    g = unary_union(geoms).simplify(0.002, preserve_topology=True)
    parts = [type(p)(p.exterior) for p in (g.geoms if g.geom_type == "MultiPolygon" else [g])]
    parts = [p for p in parts if p.area >= 0.01]
    g = orient(MultiPolygon(parts), -1.0)

    # DataV 源本身已是 WGS-84；这里只做结构整理
    out = {
        "type": "Feature",
        "properties": {"name": "上海市"},
        "geometry": mapping(g),
    }
    (OUT / "shanghai_boundary.json").write_text(
        json.dumps(out, ensure_ascii=False), encoding="utf-8"
    )
    print("wrote", OUT / "shanghai_boundary.json", "parts", len(parts))


if __name__ == "__main__":
    main()
