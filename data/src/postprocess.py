"""等时圈后处理：修复、连通块、裁剪、等积投影、面积、简化（CLAUDE.md 2.4）。

与规范文字的偏差（已记录在 checks/report.md）：
连通块判断放在「裁剪到陆地」之前。否则跨海桥隧城市（厦门、舟山等）会被
陆地边界切成岛内/大陆两块，再按起点取块时会丢掉大陆部分。规范的意图是
剔除轮渡/跨境造成的飞地，因此连通性应基于原始等时圈判断。
"""
import json

from pyproj import Transformer
from shapely import make_valid
from shapely.geometry import Point, mapping, shape
from shapely.ops import transform

from config import EQUAL_AREA_PROJ, SIMPLIFY_TOLERANCE_M

_TO_EA = Transformer.from_crs("EPSG:4326", EQUAL_AREA_PROJ, always_xy=True)
_TO_WGS = Transformer.from_crs(EQUAL_AREA_PROJ, "EPSG:4326", always_xy=True)


def load_land(path):
    d = json.loads(path.read_text(encoding="utf-8"))
    g = shape(d["features"][0]["geometry"])
    return g if g.is_valid else make_valid(g)


def to_equal_area(geom):
    return transform(lambda x, y: _TO_EA.transform(x, y), geom)


def to_wgs84(geom):
    return transform(lambda x, y: _TO_WGS.transform(x, y), geom)


def response_geometry(payload):
    feats = payload.get("features") or []
    if not feats:
        return None
    geoms = []
    for f in feats:
        g = shape(f["geometry"])
        geoms.append(g if g.is_valid else make_valid(g))
    g = geoms[0]
    for other in geoms[1:]:
        g = g.union(other)
    return g if g.is_valid else make_valid(g)


def keep_component_containing(geom, origin):
    """只保留包含起点的连通块；起点不在任何块内时取最近块并记录距离。"""
    if geom.geom_type == "Polygon":
        parts = [geom]
    elif geom.geom_type == "MultiPolygon":
        parts = list(geom.geoms)
    else:
        parts = [g for g in getattr(geom, "geoms", []) if g.geom_type in ("Polygon", "MultiPolygon")]
    if not parts:
        return None, 0.0
    for p in parts:
        if p.contains(origin) or p.touches(origin):
            return p, 0.0
    nearest = min(parts, key=lambda p: p.distance(origin))
    return nearest, nearest.distance(origin)


def _count_points(geom):
    return sum(len(ring.coords) for poly in getattr(geom, "geoms", [geom]) for ring in [poly.exterior, *poly.interiors])


def simplify_for_render(geom, max_points=800):
    """统一容差 + 点数上限：小城市保留细节，大城市避免 JSON 膨胀。"""
    for tol in (SIMPLIFY_TOLERANCE_M, 300, 500, 800, 1200, 2000):
        s = geom.simplify(tol, preserve_topology=True)
        if _count_points(s) <= max_points:
            return s
    return s


def _round_geom(geom, ndigits=4):
    """把渲染多边形坐标压到 4 位小数（约 11 m），控制 ranking.json 体积。"""
    d = mapping(geom)

    def r(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], ndigits), round(c[1], ndigits)]
        return [r(x) for x in c]

    d["coordinates"] = r(d["coordinates"])
    return d


def process_city(record, land_ea):
    """返回 (result_dict, diagnostics)。land_ea 为投影后的陆地。"""
    raw = response_geometry(record["response"])
    if raw is None:
        raise ValueError("no features in response")
    origin = Point(record["center_wgs"][0], record["center_wgs"][1])

    raw_ea = to_equal_area(raw)
    origin_ea = to_equal_area(origin)
    area_before = raw_ea.area / 1e6

    # 1) 先在原始等时圈里取起点连通块（剔除轮渡/跨境飞地）
    kept_ea, snap_dist_m = keep_component_containing(raw_ea, origin_ea)
    if kept_ea is None:
        raise ValueError("empty after connectivity")

    # 2) 再裁剪到中国陆地
    clipped_ea = kept_ea.intersection(land_ea)
    if not clipped_ea.is_valid:
        clipped_ea = make_valid(clipped_ea)
    if clipped_ea.is_empty:
        area_final = 0.0
        render_ea = clipped_ea
    else:
        area_final = clipped_ea.area / 1e6
        render_ea = simplify_for_render(clipped_ea)

    render_wgs = to_wgs84(render_ea) if not render_ea.is_empty else render_ea
    clipped_ratio = max(0.0, 1.0 - area_final / area_before) if area_before > 0 else 0.0

    result = {
        "area_km2": int(round(area_final)),
        "clipped_ratio": round(clipped_ratio, 4),
        "polygon_render": _round_geom(render_wgs) if not render_ea.is_empty else None,
    }
    diag = {
        "area_before_km2": round(area_before, 1),
        "area_kept_km2": round(kept_ea.area / 1e6, 1),
        "snap_dist_m": round(snap_dist_m, 1),
        "origin_inside": snap_dist_m == 0.0,
    }
    return result, diag
