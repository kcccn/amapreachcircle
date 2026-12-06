"""把 10–60 分钟 6 档等时圈转成“到达时间场”图片，用于渲染等时圈从起点向外蔓延。

做法：
1. 每一档先取起点连通块、裁剪到陆地（与主榜口径一致），再与前面各档取并集，保证只增不减。
2. 以起点为中心做方位等距投影（距离无畸变），栅格化。
3. 相邻两档之间，用到“内圈”与“外圈边界”的距离比例插值，得到连续的到达时间 T（分钟）。
4. 编码成 PNG：R、G 两个通道合成 16 位整数 v = round(T*1000)，v=65535 表示不可达（圈外）。A 恒为 255，避免预乘 alpha 破坏数据。

输出：
  video/public/fields/{adcode}.png
  video/public/fields/{adcode}.json   （投影参数、像素与米的比例、各档面积等）

用法：python -X utf8 build_time_fields.py [adcode ...]   不带参数则处理 cache/multi 下的所有城市
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt
from shapely import make_valid
from shapely.geometry import Point, shape
from shapely.ops import transform, unary_union

from config import CACHE, RAW, ROOT, RANKING_JSON
from postprocess import load_land, to_equal_area, keep_component_containing

OUT_DIR = ROOT / "video" / "public" / "fields"
MINUTES_2 = list(range(2, 62, 2))
MINUTES_10 = [10, 20, 30, 40, 50, 60]
SIZE = 1024          # 长边像素数
PAD = 0.06           # 边距占比
UNREACHABLE = 65535


def load_rings_raw(adcode):
    """优先读取 2 分钟精采样缓存（cache/multi2），不存在则回退到 10 分钟缓存（cache/multi）。"""
    m2_files = sorted(glob.glob(str(CACHE / "multi2" / f"{adcode}_g*.json")))
    if m2_files:
        by_m, center = {}, None
        for p in m2_files:
            rec = json.loads(open(p, encoding="utf-8").read())
            center = rec["center_wgs"]
            for f in rec["response"]["features"]:
                g = shape(f["geometry"])
                by_m[int(f["properties"]["contour"])] = g if g.is_valid else make_valid(g)
        return MINUTES_2, by_m, center

    by_m, center = {}, None
    for key in ("a", "b"):
        rec = json.loads((CACHE / "multi" / f"{adcode}_{key}.json").read_text(encoding="utf-8"))
        center = rec["center_wgs"]
        for f in rec["response"]["features"]:
            g = shape(f["geometry"])
            by_m[int(f["properties"]["contour"])] = g if g.is_valid else make_valid(g)
    return MINUTES_10, by_m, center


def build_rings(adcode, land_ea):
    """返回 (分钟列表, 等积投影下的各档几何列表, 起点 lon/lat)。"""
    minutes, by_m, center = load_rings_raw(adcode)
    origin_ea = to_equal_area(Point(center))
    rings, prev = [], None
    for m in minutes:
        g = by_m[m]
        g_ea = to_equal_area(g)
        g_ea, _ = keep_component_containing(g_ea, origin_ea)
        g_ea = g_ea.intersection(land_ea)
        if not g_ea.is_valid:
            g_ea = make_valid(g_ea)
        if prev is not None:
            g_ea = unary_union([g_ea, prev])
        rings.append(g_ea)
        prev = g_ea
    return minutes, rings, center


def polys_of(g):
    if g.geom_type == "Polygon":
        return [g]
    return [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]


def rasterize(geom_local, w, h, xmin, ymax, mpp):
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)

    def px(coords):
        return [((x - xmin) / mpp, (ymax - y) / mpp) for x, y in coords]

    for p in polys_of(geom_local):
        d.polygon(px(p.exterior.coords), fill=1)
        for ring in p.interiors:
            d.polygon(px(ring.coords), fill=0)
    return np.array(img, dtype=bool)


def build_one(adcode, name, land_ea, final_area=None):
    minutes, rings_ea, center = build_rings(adcode, land_ea)
    lon0, lat0 = center
    aeqd = f"+proj=aeqd +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m +no_defs"
    from config import EQUAL_AREA_PROJ

    to_local = Transformer.from_crs(EQUAL_AREA_PROJ, aeqd, always_xy=True)
    rings = [transform(lambda x, y: to_local.transform(x, y), g) for g in rings_ea]

    # 以起点为中心的对称视野：保证起点在画面中心，便于不同城市同比例尺对比
    xmin0, ymin0, xmax0, ymax0 = rings[-1].bounds
    half = max(abs(xmin0), abs(xmax0), abs(ymin0), abs(ymax0)) * (1 + PAD)
    mpp = 2 * half / SIZE
    w = h = SIZE
    xmin, ymax = -half, half

    masks = [rasterize(g, w, h, xmin, ymax, mpp) for g in rings]
    # 若存在 OSM 二维大江大湖水面，则从等时圈里挖空水域（保留跨江桥梁在底图路网层显现）
    osm_water_path = CACHE / "osm_water" / f"{adcode}.geojson"
    if osm_water_path.exists():
        wd = json.loads(osm_water_path.read_text(encoding="utf-8"))
        if wd.get("features"):
            to_local_wgs = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
            water_geom = unary_union([shape(f["geometry"]) for f in wd["features"]])
            water_local = transform(lambda x, y: to_local_wgs.transform(x, y), water_geom)
            water_mask = rasterize(water_local, w, h, xmin, ymax, mpp)
            masks = [m & ~water_mask for m in masks]
    ox, oy = int(round((0 - xmin) / mpp)), int(round((ymax - 0) / mpp))
    origin_mask = np.zeros((h, w), dtype=bool)
    origin_mask[max(0, oy - 1): oy + 2, max(0, ox - 1): ox + 2] = True
    # 起点本身可能不在栅格化后的最内圈内（吸附偏差），强制并入最内圈
    masks[0] |= origin_mask
    for i in range(1, len(masks)):
        masks[i] |= masks[i - 1]

    T = np.full((h, w), np.nan, dtype=np.float64)
    prev_mask, prev_t = origin_mask, 0
    for k, (m, t1) in enumerate(zip(masks, minutes)):
        band = m & ~prev_mask
        if band.any():
            d_in = distance_transform_edt(~prev_mask)           # 到内圈的距离
            d_out = distance_transform_edt(m)                   # 到外圈边界的距离
            f = d_in / np.maximum(d_in + d_out, 1e-9)
            T[band] = prev_t + (t1 - prev_t) * f[band]
        prev_mask, prev_t = m, t1
    T[origin_mask & np.isnan(T)] = 0.0
    T[masks[0] & np.isnan(T)] = 0.0

    v = np.where(np.isnan(T), UNREACHABLE, np.clip(np.round(T * 1000), 0, 60000)).astype(np.uint16)
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., 0] = (v >> 8).astype(np.uint8)
    rgba[..., 1] = (v & 255).astype(np.uint8)
    rgba[..., 3] = 255
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, "RGBA").save(OUT_DIR / f"{adcode}.png", optimize=True)

    areas = [round(g.area / 1e6, 1) for g in rings_ea]
    # 30 档一起请求时 Mapbox 返回的 60 分钟多边形与单档请求略有差异（<1%）。
    # 面积口径以主榜（单档 60 分钟、同一陆地裁剪）为准：按比例归一到主榜面积，
    # 保证画面上滚动的数字最终严格等于 ranking.json 里的值。
    if final_area and areas[-1] > 0:
        k = final_area / areas[-1]
        areas = [round(a * k, 1) for a in areas]
        areas[-1] = float(final_area)
    meta = {
        "adcode": adcode,
        "name": name,
        "center_wgs": [lon0, lat0],
        "aeqd": aeqd,
        "width": w,
        "height": h,
        "xmin_m": xmin,
        "ymax_m": ymax,
        "meters_per_pixel": mpp,
        "origin_px": [ox, oy],
        "minutes": minutes,
        "ring_area_km2": areas,
        "encoding": "v = R*256 + G; minutes = v/1000; v==65535 -> unreachable",
    }
    (OUT_DIR / f"{adcode}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    return meta


def main():
    land_ea = to_equal_area(load_land(RAW / "china_land.geojson"))
    rank = {c["adcode"]: c for c in json.loads(RANKING_JSON.read_text(encoding="utf-8"))["cities"]}
    codes = sys.argv[1:] or sorted(
        {os.path.basename(p).split("_")[0] for p in glob.glob(str(CACHE / "multi2" / "*_g0.json"))}
        | {os.path.basename(p).split("_")[0] for p in glob.glob(str(CACHE / "multi" / "*_a.json"))}
    )
    for code in codes:
        c = rank[code]
        meta = build_one(code, c["name"], land_ea, c["area_km2"])
        a60 = meta["ring_area_km2"][-1]
        diff = abs(a60 - c["area_km2"]) / max(c["area_km2"], 1)
        flag = "" if diff < 0.005 else "  <-- 与主榜面积不一致"
        print(f"{code} {c['name']}: 60分钟 {a60} km²（主榜 {c['area_km2']}）{flag}  视野 {meta['meters_per_pixel']*meta['width']/1000:.0f} km")


if __name__ == "__main__":
    main()
