/**
 * 全国等积圆锥投影（Albers），与 data/src/config.py 的 EQUAL_AREA_PROJ 一致：
 * +proj=aea +lat_1=25 +lat_2=47 +lat_0=0 +lon_0=105 +datum=WGS84
 *
 * 只在这里定义一次。
 */
import { geoConicEqualArea, geoPath } from "d3-geo";
import type { GeoPermissibleObjects } from "d3-geo";

export function makeChinaProjection() {
  return geoConicEqualArea()
    .parallels([25, 47])
    .rotate([-105, 0])
    .center([0, 0]);
}

export function projectFeature(
  feature: GeoPermissibleObjects,
  width: number,
  height: number,
  padding = 0
) {
  const projection = makeChinaProjection();
  projection.fitExtent(
    [
      [padding, padding],
      [width - padding, height - padding],
    ],
    feature
  );
  return projection;
}

/** 以某个城市为视野中心、固定比例尺的投影（用于城市特写与并排比较）。 */
export function projectionAround(
  lng: number,
  lat: number,
  scale: number,
  width: number,
  height: number
) {
  const base = makeChinaProjection().scale(1).translate([0, 0]);
  const p = base([lng, lat]) as [number, number];
  return makeChinaProjection()
    .scale(scale)
    .translate([width / 2 - scale * p[0], height / 2 - scale * p[1]]);
}

/** 用给定 feature 的投影范围求一个统一的 scale（同一比例尺并排比较时使用）。 */
export function fitScale(
  features: GeoPermissibleObjects[],
  width: number,
  height: number,
  padding: number
) {
  const base = makeChinaProjection().scale(1).translate([0, 0]);
  const path = geoPath(base);
  let maxW = 0;
  let maxH = 0;
  for (const f of features) {
    const b = path.bounds(f);
    maxW = Math.max(maxW, b[1][0] - b[0][0]);
    maxH = Math.max(maxH, b[1][1] - b[0][1]);
  }
  return Math.min((width - padding * 2) / maxW, (height - padding * 2) / maxH);
}
