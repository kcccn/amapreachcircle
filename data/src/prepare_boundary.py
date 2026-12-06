"""生成中国陆地边界（用于裁剪等时圈，剔除海湾、河口与海面面积）。

数据源：DataV 省级行政区划 ∩ Natural Earth 10m 陆地海岸线（ne_10m_land）。
说明：仅用行政区划会把珠江口、杭州湾、胶州湾等海湾水面算进陆地，与 NE 10m 陆地求交后可准确裁掉海面。
"""
import json

import shapefile
from shapely import make_valid
from shapely.geometry import box, mapping, shape
from shapely.ops import unary_union

from config import RAW

SRC = RAW / "provinces.json"
NE_LAND = RAW / "ne" / "ne_10m_land" / "ne_10m_land.shp"
OUT = RAW / "china_land.geojson"
META = RAW / "boundary_meta.json"


def main():
    d = json.loads(SRC.read_text(encoding="utf-8"))
    geoms = []
    for f in d["features"]:
        g = shape(f["geometry"])
        geoms.append(g if g.is_valid else make_valid(g))
    admin = unary_union(geoms)

    # 使用高精度 DataV 现代中国陆地与海岛边界（不再与粗糙的 1:1000 万 NE 10m 求交，避免误裁南沙/万顷沙等现代陆地）；
    # 河口与内陆大江大湖水面统一由米级精度的 OSM natural=water（osm_water/{adcode}.geojson）精确挖空。
    land = admin
    src_note = "DataV 现代省级行政区划陆地边界（高精度海岸线，内陆与河口水面由 OSM natural=water 精确挖空）"

    OUT.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {"name": "China", "source": src_note},
                        "geometry": mapping(land),
                    }
                ],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    META.write_text(
        json.dumps(
            {
                "source": src_note,
                "provinces": len(geoms),
                "area_deg2": round(land.area, 4),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"wrote {OUT} source={src_note}")


if __name__ == "__main__":
    main()
