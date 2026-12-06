import type { City } from "../types";

/** 参与比较的城市：排除面积为 0（如三沙，可达范围全在海域）。 */
export function comparable(cities: City[]): City[] {
  return cities.filter((c) => c.area_km2 > 0 && c.polygon_render);
}

/** 钩子镜头：面积最大与最小（非零）的一对，纯函数。 */
export function pickHookPair(cities: City[]): [City, City] {
  const valid = comparable(cities);
  if (valid.length < 2) {
    throw new Error("need at least 2 comparable cities");
  }
  const sorted = [...valid].sort((a, b) => b.area_km2 - a.area_km2);
  return [sorted[0], sorted[sorted.length - 1]];
}

export function topN(cities: City[], n: number): City[] {
  return [...cities].sort((a, b) => a.rank - b.rank).slice(0, n);
}

export function bottomN(cities: City[], n: number): City[] {
  return [...cities].sort((a, b) => b.rank - a.rank).slice(0, n);
}

/** 面积最小的非零城市（大陆末位，用于首尾呼应）。 */
export function lastNonZero(cities: City[]): City {
  return comparable(cities).sort((a, b) => a.area_km2 - b.area_km2)[0];
}

/** 前十名里省会 / 直辖市的数量。 */
export function topCenterCount(cities: City[]): number {
  return topN(cities, 10).filter((c) => c.is_capital || c.is_municipality).length;
}

export type ProvinceStanding = {
  province: string;
  winner: City; // 省内面积第一
  capital: City; // 省会（直辖市为自身）
  gap: number; // winner.area - capital.area
};

/** 27 省 / 自治区：省内第一 vs 省会；不含 4 直辖市。 */
export function provincialStandings(cities: City[]): ProvinceStanding[] {
  const groups = new Map<string, City[]>();
  for (const c of cities) {
    if (c.is_municipality) continue;
    const arr = groups.get(c.province) ?? [];
    arr.push(c);
    groups.set(c.province, arr);
  }
  const out: ProvinceStanding[] = [];
  for (const [province, arr] of groups) {
    const winner = arr.find((c) => c.rank_in_province === 1) ?? arr[0];
    const capital = arr.find((c) => c.is_capital);
    if (!capital) continue;
    out.push({ province, winner, capital, gap: winner.area_km2 - capital.area_km2 });
  }
  return out.sort((a, b) => b.gap - a.gap);
}
