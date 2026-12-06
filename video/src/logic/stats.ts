import type { City } from "../types";

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function regionAverages(cities: City[]) {
  const groups: Record<string, number[]> = {};
  for (const c of cities) {
    if (c.area_km2 <= 0) continue;
    (groups[c.region] ??= []).push(c.area_km2);
  }
  return Object.entries(groups).map(([region, xs]) => ({
    region,
    count: xs.length,
    mean: Math.round(mean(xs)),
  }));
}

/** clipped_ratio 明显大于 0 视为“被陆地/海岸线裁掉较多”。阈值仅用于分组叙述。 */
export function clipGroups(cities: City[]) {
  const valid = cities.filter((c) => c.area_km2 > 0);
  const coastal = valid.filter((c) => c.clipped_ratio >= 0.05);
  const inland = valid.filter((c) => c.clipped_ratio < 0.05);
  return {
    coastal: { count: coastal.length, mean: Math.round(mean(coastal.map((c) => c.area_km2))) },
    inland: { count: inland.length, mean: Math.round(mean(inland.map((c) => c.area_km2))) },
  };
}

export function provinceFirstVsRest(cities: City[]) {
  const valid = cities.filter((c) => c.area_km2 > 0);
  const first = valid.filter((c) => c.rank_in_province === 1);
  const rest = valid.filter((c) => c.rank_in_province > 1);
  return {
    first: { count: first.length, mean: Math.round(mean(first.map((c) => c.area_km2))) },
    rest: { count: rest.length, mean: Math.round(mean(rest.map((c) => c.area_km2))) },
  };
}
