import assert from "node:assert/strict";
import test from "node:test";
import ranking from "../data/ranking.json";
import type { Ranking } from "../types";
import { C1_PLAINS, C2_RIVERS, C3_VALLEYS, validateTour } from "../v2/tourConfig";
import { SECTIONS, groupSlots, spreadFrames } from "../v2/timing";

const data = ranking as unknown as Ranking;

test("三组巡礼配置全部可解析、无重复、数量为 14/16/11", () => {
  assert.equal(C1_PLAINS.cityCount, 14);
  assert.equal(C2_RIVERS.cityCount, 16);
  assert.equal(C3_VALLEYS.cityCount, 11);
  validateTour(C1_PLAINS, data);
  validateTour(C2_RIVERS, data);
  validateTour(C3_VALLEYS, data);
  assert.equal(14 + 16 + 11, 41);
});

test("巡礼城市与全国前十不重叠（南宁归前十）", () => {
  const top10 = new Set(
    [...data.cities].sort((a, b) => a.rank - b.rank).slice(0, 10).map((c) => c.adcode)
  );
  for (const cfg of [C1_PLAINS, C2_RIVERS, C3_VALLEYS]) {
    for (const g of cfg.groups) {
      for (const code of g.codes) assert.ok(!top10.has(code), `${code} 不应重复出现在巡礼`);
    }
  }
});

test("巡礼出场城市 = 全部 31 省会/直辖市（除南宁）+ 11 座代表城", () => {
  const shown = new Set<string>();
  for (const cfg of [C1_PLAINS, C2_RIVERS, C3_VALLEYS]) {
    for (const g of cfg.groups) for (const code of g.codes) shown.add(code);
  }
  const caps = data.cities
    .filter((c) => (c.is_capital || c.is_municipality) && c.adcode !== "450100")
    .map((c) => c.adcode);
  for (const code of caps) assert.ok(shown.has(code), `省会 ${code} 未出场`);
  assert.equal(caps.length, 30);
});

test("旁白行内均分的时间窗口铺满该行（含末城 pause）", () => {
  const sec = SECTIONS.V2_C1;
  const slots = groupSlots(sec, 3, 8);
  assert.equal(slots.length, 8);
  const line = sec.lines[3];
  assert.equal(slots[slots.length - 1].endF, Math.round((line.rel_start + line.duration + line.pause_after) * 30));
  for (let i = 1; i < slots.length; i++) assert.equal(slots[i].startF, slots[i - 1].endF);
});

test("蔓延帧数占比不超过镜头，且留足定格停留", () => {
  for (const f of [60, 90, 150, 300]) {
    const s = spreadFrames(f);
    assert.ok(s < f, "蔓延应短于整个镜头");
    assert.ok(f - s >= 15, "至少留 0.5s 定格");
  }
});
