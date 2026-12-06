import assert from "node:assert/strict";
import test from "node:test";
import type { City } from "../types";
import {
  bottomN,
  comparable,
  lastNonZero,
  pickHookPair,
  provincialStandings,
  topCenterCount,
  topN,
} from "./select";
import { shortName } from "./names";
import { clipGroups, provinceFirstVsRest, regionAverages } from "./stats";

const poly = { type: "Polygon" as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };

function city(adcode: string, name: string, rank: number, area: number, extra: Partial<City> = {}): City {
  return {
    adcode,
    name,
    province: "测试省",
    region: "东部",
    lng: 0,
    lat: 0,
    area_km2: area,
    rank,
    rank_in_province: 1,
    clipped_ratio: 0,
    is_capital: false,
    is_municipality: false,
    polygon_render: poly,
    ...extra,
  };
}

const cities: City[] = [
  city("3", "丙市", 1, 900),
  city("1", "甲市", 2, 500),
  city("2", "乙市", 3, 100),
  city("4", "丁市", 4, 0, { clipped_ratio: 1 }),
];

test("comparable 排除面积为 0 的城市", () => {
  assert.deepEqual(
    comparable(cities).map((c) => c.adcode),
    ["3", "1", "2"]
  );
});

test("pickHookPair 取最大与最小非零城市", () => {
  const [max, min] = pickHookPair(cities);
  assert.equal(max.adcode, "3");
  assert.equal(min.adcode, "2");
});

test("topN / bottomN 按 rank 排序", () => {
  assert.deepEqual(topN(cities, 2).map((c) => c.rank), [1, 2]);
  assert.deepEqual(bottomN(cities, 2).map((c) => c.rank), [4, 3]);
});

test("pickHookPair 少于两个可比城市时报错", () => {
  assert.throws(() => pickHookPair([cities[3]]));
});

test("shortName 去掉行政后缀与民族名", () => {
  assert.equal(shortName("江门市"), "江门");
  assert.equal(shortName("北京市"), "北京");
  assert.equal(shortName("南京市"), "南京");
  assert.equal(shortName("甘孜藏族自治州"), "甘孜");
  assert.equal(shortName("阿坝藏族羌族自治州"), "阿坝");
  assert.equal(shortName("怒江傈僳族自治州"), "怒江");
  assert.equal(shortName("大兴安岭地区"), "大兴安岭");
  assert.equal(shortName("锡林郭勒盟"), "锡林郭勒");
});

test("lastNonZero 取最小非零城市（跳过三沙式 0 值）", () => {
  assert.equal(lastNonZero(cities).adcode, "2");
});

test("topCenterCount 统计前十名里的省会 / 直辖市", () => {
  const top = [
    city("a", "甲", 1, 100, { is_capital: true }),
    city("b", "乙", 2, 90),
    city("c", "丙", 3, 80, { is_municipality: true }),
  ];
  assert.equal(topCenterCount(top), 2);
});

test("provincialStandings 排除直辖市并按反超差值排序", () => {
  const list = [
    city("1", "省会甲", 1, 100, { province: "甲省", is_capital: true, rank_in_province: 2 }),
    city("2", "地市甲", 2, 300, { province: "甲省", rank_in_province: 1 }),
    city("3", "省会乙", 3, 200, { province: "乙省", is_capital: true, rank_in_province: 1 }),
    city("4", "直辖市", 4, 500, { province: "丁市", is_municipality: true, is_capital: true }),
  ];
  const st = provincialStandings(list);
  assert.equal(st.length, 2);
  assert.equal(st[0].province, "甲省");
  assert.equal(st[0].winner.adcode, "2");
  assert.equal(st[0].gap, 200);
  assert.equal(st[1].gap, 0);
});

test("统计函数只用有效城市", () => {
  const r = regionAverages(cities);
  const east = r.find((x) => x.region === "东部");
  assert.equal(east?.count, 3);
  const p = provinceFirstVsRest(cities);
  assert.equal(p.first.count, 3);

  const clipped = clipGroups(cities);
  assert.equal(clipped.coastal.count, 0); // 唯一被裁剪的城市面积为 0，不参与
});
