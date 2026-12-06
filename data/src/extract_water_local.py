"""从本地 china-latest.osm.pbf 抽取指定城市 16:9 视野内的二维大江大湖水面多边形（natural=water / waterway=riverbank）。

过滤掉面积过小的池塘（默认保留 >= 0.05 km² 的江河湖泊与水库），
输出到 data/cache/osm_water/{adcode}.geojson（WGS-84），供 build_basemap.py 与 build_time_fields.py 复用。

用法：python -X utf8 extract_water_local.py [adcode ...]
"""
import glob
import json
import os
import sys
import time

import osmium
from shapely import make_valid, wkb as shp_wkb
from shapely.geometry import box, mapping
from shapely.ops import unary_union

from build_basemap import FIELDS, view_bbox_wgs
from config import CACHE, RAW

PBF = RAW / "osm" / "china-latest.osm.pbf"
WATER_CACHE = CACHE / "osm_water"
MIN_AREA_DEG2 = 4.5e-6  # 约 0.05 km²，保留珠江/长江/东湖/西湖/水库，过滤小区池塘


def main():
    only = set(sys.argv[1:])
    boxes = {}
    for p in sorted(glob.glob(str(FIELDS / "*.json"))):
        meta = json.loads(open(p, encoding="utf-8").read())
        if only and meta["adcode"] not in only:
            continue
        s, w, n, e = view_bbox_wgs(meta)
        boxes[meta["adcode"]] = (s, w, n, e, box(w, s, e, n))
    print(f"水面抽取城市 {len(boxes)} 个；读取 {PBF.name}", flush=True)

    wkbfab = osmium.geom.WKBFactory()
    hits = {code: [] for code in boxes}
    t0 = time.time()
    n_area = n_keep = 0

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
        if g.area < MIN_AREA_DEG2:
            continue
        wmin, smin, wmax, smax = g.bounds
        matched = False
        for code, (s, w, n, e, gbox) in boxes.items():
            if wmax < w or wmin > e or smax < s or smin > n:
                continue
            clipped = g.intersection(gbox)
            if not clipped.is_empty and clipped.area >= MIN_AREA_DEG2 * 0.5:
                hits[code].append(clipped)
                matched = True
        if matched:
            n_keep += 1
        if n_area % 100000 == 0:
            print(f"  已扫描 area {n_area:,}，命中大水面 {n_keep:,}，用时 {time.time() - t0:.0f}s", flush=True)

    WATER_CACHE.mkdir(parents=True, exist_ok=True)
    for code, geoms in hits.items():
        merged = unary_union(geoms) if geoms else None
        feats = []
        if merged is not None and not merged.is_empty:
            if not merged.is_valid:
                merged = make_valid(merged)
            # 轻度简化（约 15 m）控制体积
            merged = merged.simplify(0.00015, preserve_topology=True)
            feats.append({"type": "Feature", "properties": {"adcode": code}, "geometry": mapping(merged)})
        out_p = WATER_CACHE / f"{code}.geojson"
        out_p.write_text(
            json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"{code}: 原始命中 {len(geoms)} 块，写入 {out_p.name} ({out_p.stat().st_size / 1024:.0f} KB)", flush=True)
    print(f"完成，用时 {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
