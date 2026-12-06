"""为出镜城市生成底图：路网（高速/国道/省道）、河流、湖泊、陆地轮廓。

输入：video/public/fields/{adcode}.json（由 build_time_fields.py 生成，含方位等距投影参数）
数据：
  - OSM（Overpass）：highway=motorway|trunk|primary，waterway=river；原始响应缓存到 data/cache/osm/{adcode}.json
  - Natural Earth 10m：陆地、湖泊、河流中心线（data/raw/ne/，只读）
输出：video/public/basemap/{adcode}.json
  所有几何已换算到 1024×1024 像素坐标（与时间场图片同一坐标系），渲染端直接画 SVG。

用法：python -X utf8 build_basemap.py [adcode ...]   不带参数则处理 video/public/fields 下全部城市
"""
import glob
import json
import os
import sys
import time

import requests
import shapefile  # pyshp
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, Polygon, box, shape
from shapely.ops import transform

from config import CACHE, RAW, ROOT

FIELDS = ROOT / "video" / "public" / "fields"
OUT_DIR = ROOT / "video" / "public" / "basemap"
OSM_CACHE = CACHE / "osm"
NE = RAW / "ne"
OVERPASS = "https://overpass-api.de/api/interpreter"
HEADERS = {"User-Agent": "amapreachcircle-video/0.1 (personal data viz project)", "Accept": "application/json"}
INTERVAL = 6.0
MAX_RETRIES = 5
VIEW_PAD = 1.04
ASPECT_16_9 = 16 / 9
# 需要与其他城市锁定同一物理比例尺（displayMetersPerPixel）的镜头：
# 这些镜头会缩小到底图 mpp 更大的一侧（zoom < 1），1820×1024 的底图铺不满屏幕，
# 因此按实际 zoom 生成更宽的画布。
FIXED_MPP = {
    "440700": 152.0,  # 第一章第 1 名 / 第四章第 1 名
    "110100": 125.0,  # 第一章四城同比例尺
    "310100": 125.0,
    "420100": 125.0,
    "410100": 125.0,
}


def basemap_dims(meta):
    """按 16:9 宽屏扩宽底图画布，保证铺满 1920×1080 屏幕无左右黑边。"""
    H = meta["height"]
    W = int(round(H * ASPECT_16_9))
    if W % 2 == 1:
        W += 1
    fixed = FIXED_MPP.get(meta["adcode"])
    if fixed:
        z = meta["meters_per_pixel"] / fixed
        W = max(W, int(round(1920 / z * 1.04)) + 16)
        H = max(H, int(round(1080 / z * 1.04)) + 16)
    return W, H


def view_bbox_wgs(meta):
    W, H = basemap_dims(meta)
    half_x = meta["meters_per_pixel"] * W / 2 * VIEW_PAD
    half_y = meta["meters_per_pixel"] * H / 2 * VIEW_PAD
    inv = Transformer.from_crs(meta["aeqd"], "EPSG:4326", always_xy=True)
    pts = [inv.transform(x, y) for x in (-half_x, 0, half_x) for y in (-half_y, 0, half_y)]
    lons, lats = zip(*pts)
    return min(lats), min(lons), max(lats), max(lons)


def _query(q):
    last = None
    for attempt in range(MAX_RETRIES):
        try:
            r = requests.post(OVERPASS, data={"data": q}, headers=HEADERS, timeout=300)
            if r.status_code == 200:
                return r.json()
            last = f"HTTP {r.status_code}: {r.text[:120]!r}"
        except Exception as e:  # noqa: BLE001
            last = f"{type(e).__name__}: {e}"
        wait = 30 * (2 ** attempt)
        print(f"   重试 {attempt + 1}/{MAX_RETRIES}（{last}），等待 {wait}s", flush=True)
        time.sleep(wait)
    raise RuntimeError(last)


def fetch_osm(adcode, bbox, tiles=3):
    """把视野切成 tiles×tiles 小块逐块请求，按 way id 去重合并；原始响应缓存。"""
    path = OSM_CACHE / f"{adcode}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    s, w, n, e = bbox
    seen, elements = set(), []
    for i in range(tiles):
        for j in range(tiles):
            ts, tn = s + (n - s) * i / tiles, s + (n - s) * (i + 1) / tiles
            tw, te = w + (e - w) * j / tiles, w + (e - w) * (j + 1) / tiles
            q = (
                "[out:json][timeout:120];("
                f'way["highway"~"^(motorway|trunk|primary)$"]({ts:.5f},{tw:.5f},{tn:.5f},{te:.5f});'
                f'way["waterway"="river"]({ts:.5f},{tw:.5f},{tn:.5f},{te:.5f});'
                ");out geom tags;"
            )
            payload = _query(q)
            for el in payload.get("elements", []):
                if el["id"] not in seen:
                    seen.add(el["id"])
                    elements.append(el)
            print(f"   {adcode} 块 {i},{j}: 累计 {len(elements)} 条", flush=True)
            time.sleep(INTERVAL)
    payload = {"source": "Overpass API", "bbox": [s, w, n, e], "tiles": tiles, "elements": elements}
    OSM_CACHE.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return payload


_ne_cache = {}


def ne_geoms(name):
    if name not in _ne_cache:
        r = shapefile.Reader(str(NE / name / f"{name}.shp"))
        _ne_cache[name] = [shape(s.__geo_interface__) for s in r.shapes()]
    return _ne_cache[name]


def px_transform(meta):
    fwd = Transformer.from_crs("EPSG:4326", meta["aeqd"], always_xy=True)
    W, H = basemap_dims(meta)
    mpp = meta["meters_per_pixel"]
    xmin = -W / 2 * mpp
    ymax = H / 2 * mpp

    def f(x, y, z=None):
        X, Y = fwd.transform(x, y)
        return ((X - xmin) / mpp, (ymax - Y) / mpp)

    return lambda geom: transform(f, geom)


def lines_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    return [x for x in getattr(g, "geoms", []) if x.geom_type == "LineString"]


def polys_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [x for x in getattr(g, "geoms", []) if x.geom_type == "Polygon"]


def to_px(geom, w, h):
    return geom  # 占位：几何已在像素坐标系里


def pack_line(ls, tol=0.6):
    ls = ls.simplify(tol)
    return [[round(x, 1), round(y, 1)] for x, y in ls.coords]


def pack_poly(p, tol=0.8):
    p = p.simplify(tol)
    if p.is_empty:
        return None
    return {
        "outer": [[round(x, 1), round(y, 1)] for x, y in p.exterior.coords],
        "holes": [[[round(x, 1), round(y, 1)] for x, y in r.coords] for r in p.interiors],
    }


def build_one(adcode):
    meta = json.loads((FIELDS / f"{adcode}.json").read_text(encoding="utf-8"))
    W, H = basemap_dims(meta)
    bbox = view_bbox_wgs(meta)
    s, w, n, e = bbox
    geo_box = box(w, s, e, n)
    to_px = px_transform(meta)
    frame = box(-20, -20, W + 20, H + 20)

    osm = fetch_osm(adcode, bbox)
    roads = {"motorway": [], "trunk": [], "primary": [], "secondary": []}
    rivers = []
    for el in osm.get("elements", []):
        geom = el.get("geometry")
        if not geom or len(geom) < 2:
            continue
        ls = LineString([(p["lon"], p["lat"]) for p in geom])
        tags = el.get("tags", {})
        hw = tags.get("highway")
        if hw in roads:
            roads[hw].append(ls)
        elif tags.get("waterway") == "river" and tags.get("name"):
            # 只保留有正式名称的主干河流，过滤掉大量无名小溪/排灌沟渠
            rivers.append(ls)

    def px_lines(lines, min_len=1.0):
        out = []
        for ls in lines:
            g = to_px(ls).intersection(frame)
            out += [pack_line(x) for x in lines_of(g) if x.length > min_len]
        return out

    # 高精度现代陆地轮廓：优先用 china_land.geojson（DataV 现代海岸线，含南沙/万顷沙等），不再用粗糙的 1:1000 万 NE 10m
    land = []
    china_land_path = RAW / "china_land.geojson"
    if china_land_path.exists():
        cl = json.loads(china_land_path.read_text(encoding="utf-8"))
        for feat in cl.get("features", []):
            cg = shape(feat["geometry"]).intersection(geo_box)
            if not cg.is_empty:
                for p in polys_of(to_px(cg).intersection(frame)):
                    pk = pack_poly(p, tol=0.6)
                    if pk:
                        land.append(pk)
    else:
        for g in ne_geoms("ne_10m_land"):
            c = g.intersection(geo_box)
            if not c.is_empty:
                for p in polys_of(to_px(c).intersection(frame)):
                    pk = pack_poly(p)
                    if pk:
                        land.append(pk)
    lakes = []
    water_union_wgs = None
    # 优先叠加本地 OSM 二维大江大湖水面（珠江、长江、东湖、洱海等）
    osm_water_path = CACHE / "osm_water" / f"{adcode}.geojson"
    if osm_water_path.exists():
        wd = json.loads(osm_water_path.read_text(encoding="utf-8"))
        wgeoms = [shape(feat["geometry"]) for feat in wd.get("features", [])]
        if wgeoms:
            from shapely.ops import unary_union
            water_union_wgs = unary_union(wgeoms).buffer(0.0003)  # 约 30 m 缓冲，剔除被二维水面覆盖的冗余中心线
            for wg in wgeoms:
                for p in polys_of(to_px(wg).intersection(frame)):
                    pk = pack_poly(p, tol=0.5)
                    if pk:
                        lakes.append(pk)
    for g in ne_geoms("ne_10m_lakes"):
        c = g.intersection(geo_box)
        if not c.is_empty:
            for p in polys_of(to_px(c).intersection(frame)):
                pk = pack_poly(p)
                if pk:
                    lakes.append(pk)
    ne_rivers = []
    for g in ne_geoms("ne_10m_rivers_lake_centerlines"):
        c = g.intersection(geo_box)
        if not c.is_empty:
            ne_rivers += lines_of(c) if c.geom_type != "MultiLineString" else list(c.geoms)

    # 剔除已被二维水面多边形包住的冗余河流中心线
    if water_union_wgs is not None:
        clean_rivers = []
        for ls in rivers + ne_rivers:
            diff = ls.difference(water_union_wgs)
            if not diff.is_empty:
                clean_rivers.extend(lines_of(diff))
        final_rivers = px_lines(clean_rivers, min_len=18.0)
    else:
        final_rivers = px_lines(rivers, min_len=18.0) + px_lines(ne_rivers, min_len=6.0)

    out = {
        "adcode": adcode,
        "width": W,
        "height": H,
        "land": land,
        "lakes": lakes,
        "rivers": final_rivers,
        "roads": {k: px_lines(v) for k, v in roads.items()},
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"{adcode}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = (OUT_DIR / f"{adcode}.json").stat().st_size / 1024
    cnt = {k: len(v) for k, v in out["roads"].items()}
    print(f"{adcode} {meta['name']}: 路 {cnt} 河 {len(out['rivers'])} 湖 {len(lakes)} 陆地块 {len(land)}  {size:.0f} KB")


def main():
    codes = sys.argv[1:] or sorted(os.path.basename(p)[:-5] for p in glob.glob(str(FIELDS / "*.json")))
    for c in codes:
        build_one(c)


if __name__ == "__main__":
    main()
