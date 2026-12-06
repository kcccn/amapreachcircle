"""EP01《北京 24 小时》专用 16:9 底图 + 2D 水体抽取。

与 build_basemap.py 的区别：
- 视野不再来自单城等时场，而是 30 个北京地标 384×384 Web-Mercator 场 bbox 的
  最小 16:9 外包框（见 web/data/beijing/manifest.json），保证任何单城 16:9 镜头
  都在底图覆盖范围内。
- 几何直接输出 WGS-84 经纬度（5 位小数），由 Remotion 端按每个镜头的
  Web-Mercator 视野投影绘制，3× 超采样。
- 同时落盘 data/cache/osm_water/110100.geojson 供其他管线复用。

用法：D:/TOOLS/miniconda3/envs/reach_engine/python.exe -X utf8 data/src/extract_ep01_beijing.py
"""
import json
import math
import sys
import time

import osmium
from shapely import make_valid, wkb as shp_wkb
from shapely.geometry import LineString, box, mapping, shape
from shapely.ops import unary_union

from config import CACHE, RAW, ROOT

PBF = RAW / "osm" / "china-latest.osm.pbf"
MANIFEST = ROOT / "web" / "data" / "beijing" / "manifest.json"
OUT_DIR = ROOT / "video" / "public" / "ep01"
WATER_CACHE = CACHE / "osm_water"
ROAD = ("motorway", "trunk", "primary", "secondary")
MIN_WATER_AREA = 4.5e-6  # deg² ≈ 0.05 km²
SIMPLIFY_DEG = 0.00028  # ≈ 30 m


def merc_y(lat: float) -> float:
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def inv_merc_y(y: float) -> float:
    return math.degrees(2 * math.atan(math.exp(y)) - math.pi / 2)


def stage_bbox():
    """30 个场 bbox 的最小 16:9 外包框（Web Mercator）。"""
    m = json.loads(MANIFEST.read_text(encoding="utf-8"))
    bbs = [o["bbox_wgs"] for o in m["origins"]]
    x0 = min(b[0] for b in bbs)
    x1 = max(b[2] for b in bbs)
    y0 = min(merc_y(b[1]) for b in bbs)
    y1 = max(merc_y(b[3]) for b in bbs)
    cx = (math.radians(x0) + math.radians(x1)) / 2
    cy = (y0 + y1) / 2
    h = (y1 - y0) * 1.03
    w = h * 16 / 9
    if w < math.radians(x1 - x0) * 1.03:
        w = math.radians(x1 - x0) * 1.03
        h = w * 9 / 16
    return (
        math.degrees(cx - w / 2),
        inv_merc_y(cy - h / 2),
        math.degrees(cx + w / 2),
        inv_merc_y(cy + h / 2),
    )


def pack_line(ls):
    return [[round(x, 5), round(y, 5)] for x, y in ls.coords]


def pack_poly(p):
    return {
        "outer": [[round(x, 5), round(y, 5)] for x, y in p.exterior.coords],
        "holes": [[[round(x, 5), round(y, 5)] for x, y in r.coords] for r in p.interiors],
    }


def extract_roads_rivers(bbox):
    w, s, e, n = bbox
    roads = {k: [] for k in ROAD}
    rivers = []
    n_way = 0
    fp = (
        osmium.FileProcessor(str(PBF))
        .with_locations("flex_mem")
        .with_filter(osmium.filter.KeyFilter("highway", "waterway"))
    )
    for o in fp:
        if not o.is_way():
            continue
        tags = o.tags
        hw = tags.get("highway")
        ww = tags.get("waterway")
        if not ((hw in roads) or ww == "river"):
            continue
        lats, lons = [], []
        for nd in o.nodes:
            loc = nd.location
            if loc.valid():
                lats.append(loc.lat)
                lons.append(loc.lon)
        if len(lats) < 2:
            continue
        if max(lons) < w or min(lons) > e or max(lats) < s or min(lats) > n:
            continue
        n_way += 1
        ls = LineString(zip(lons, lats)).simplify(SIMPLIFY_DEG)
        if hw in roads:
            roads[hw].append(ls)
        elif tags.get("name"):
            rivers.append(ls)
        if n_way % 20000 == 0:
            print(f"  路网 way {n_way:,} ...", flush=True)
    print(f"  路网/河流完成：{n_way:,} 条", flush=True)
    return roads, rivers


def extract_water(bbox):
    w, s, e, n = bbox
    gbox = box(w, s, e, n)
    wkbfab = osmium.geom.WKBFactory()
    hits = []
    n_area = 0
    fp = (
        osmium.FileProcessor(str(PBF))
        .with_areas()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
        .with_filter(osmium.filter.KeyFilter("natural", "waterway"))
    )
    for o in fp:
        n_area += 1
        tags = o.tags
        if not (tags.get("natural") == "water" or tags.get("waterway") == "riverbank"):
            continue
        try:
            g = shp_wkb.loads(wkbfab.create_multipolygon(o), hex=True)
        except Exception:
            continue
        if g.is_empty:
            continue
        if not g.is_valid:
            g = make_valid(g)
        if g.area < MIN_WATER_AREA:
            continue
        wmin, smin, wmax, smax = g.bounds
        if wmax < w or wmin > e or smax < s or smin > n:
            continue
        clipped = g.intersection(gbox)
        if not clipped.is_empty and clipped.area >= MIN_WATER_AREA * 0.5:
            hits.append(clipped)
        if n_area % 200000 == 0:
            print(f"  水面 area {n_area:,} ...", flush=True)
    print(f"  水面完成：命中 {len(hits)} 块", flush=True)
    WATER_CACHE.mkdir(parents=True, exist_ok=True)
    merged = unary_union(hits) if hits else None
    feats = []
    if merged is not None and not merged.is_empty:
        if not merged.is_valid:
            merged = make_valid(merged)
        feats.append(
            {
                "type": "Feature",
                "properties": {"adcode": "110100"},
                "geometry": mapping(merged),
            }
        )
    (WATER_CACHE / "110100.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return hits


def polys_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [x for x in getattr(g, "geoms", []) if x.geom_type == "Polygon"]


def main():
    bbox = stage_bbox()
    print("stage bbox WGS84:", bbox, flush=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    print("pass 1/2 路网 + 河流", flush=True)
    roads, rivers = extract_roads_rivers(bbox)

    print("pass 2/2 二维水面", flush=True)
    water = extract_water(bbox)

    out = {
        "source": "OpenStreetMap Geofabrik china-latest.osm.pbf",
        "projection": "WGS84 lon/lat, drawn per-shot in Web Mercator",
        "bbox_wgs": list(bbox),
        "roads": {k: [pack_line(x) for x in v] for k, v in roads.items()},
        "rivers": [pack_line(x) for x in rivers],
        "water": [pack_poly(p) for g in water for p in polys_of(g)],
    }
    p = OUT_DIR / "beijing_basemap.json"
    p.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"写入 {p} ({p.stat().st_size / 1024 / 1024:.1f} MB)")
    print("roads", {k: len(v) for k, v in out["roads"].items()}, "rivers", len(out["rivers"]), "water", len(out["water"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
