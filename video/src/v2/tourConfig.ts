import type { MapPalette } from "../components/SpreadingIsochrone";
import type { Ranking } from "../types";

export type TourGroup = {
  line: number;
  codes: string[];
  notes?: Record<string, string>;
};

export type TourConfig = {
  section: string;
  kicker: string;
  chapterTitle: string;
  chapterSubtitle: string;
  chapterLabel: string;
  palette: MapPalette;
  teaserCodes: string[];
  cardFrames: number;
  groups: TourGroup[];
  /** 每组旁白里提到的省会/代表城总数（用于画角落进度） */
  cityCount: number;
};

/** 3.1 平原与盆地（14 城） —— 出场顺序与旁白 5 行逐句对应。 */
export const C1_PLAINS: TourConfig = {
  section: "V2_C1",
  kicker: "03 · 之一",
  chapterTitle: "平原与盆地",
  chapterSubtitle: "第一组 · 14 城 · 高速网向四周放射",
  chapterLabel: "01 · 平原与盆地",
  palette: "emerald",
  teaserCodes: [
    "370100", "220100", "120100", "410100", "130100", "340100", "510100",
    "140100", "230100", "320300", "610100", "210100", "110100", "150600",
  ],
  cardFrames: 57,
  groups: [
    { line: 2, codes: ["370100", "220100", "120100", "410100"], notes: {
      "370100": "北枕黄河 · 南依泰山余脉",
      "220100": "松辽平原腹地",
      "120100": "海河下游 · 华北平原东端",
      "410100": "黄河之南 · 中原腹地",
    } },
    { line: 3, codes: ["130100", "340100", "510100", "140100", "230100", "320300", "210100", "610100"], notes: {
      "130100": "沿太行山东麓铺开",
      "340100": "守在巢湖之畔",
      "510100": "居中天府盆地",
      "140100": "顺着汾河谷地舒展",
      "230100": "松嫩平原上的笔直纵深",
      "320300": "淮海平原的干线枢纽",
      "210100": "辽河平原的放射中心",
      "610100": "关中平原 · 南望秦岭",
    } },
    { line: 4, codes: ["110100", "150600"], notes: {
      "110100": "北依燕山 · 西枕太行 · 核心区路口密集",
      "150600": "开阔高原上的星轨式路网",
    } },
  ],
  cityCount: 14,
};

/** 3.2 江河与海岸（16 城）。 */
export const C2_RIVERS: TourConfig = {
  section: "V2_C2",
  kicker: "03 · 之二",
  chapterTitle: "江河与海岸",
  chapterSubtitle: "第二组 · 16 城 · 水网切出的轮廓",
  chapterLabel: "02 · 江河与海岸",
  palette: "cyan",
  teaserCodes: ["330100", "440100", "420100", "310100", "440300", "330900"],
  cardFrames: 57,
  groups: [
    { line: 1, codes: ["330100", "440100"], notes: {
      "330100": "一面钱塘江 · 一面西山",
      "440100": "珠江穿城 · 北面山地收窄",
    } },
    { line: 2, codes: ["320100", "420100", "360100", "430100"], notes: {
      "320100": "长江斜穿而过",
      "420100": "长江与汉江交汇 · 千湖之城",
      "360100": "赣江之畔 · 紧邻鄱阳湖",
      "430100": "湘江穿城而过",
    } },
    { line: 3, codes: ["330200", "310100", "440300", "370200", "350200", "350100", "210200", "460100", "460200"], notes: {
      "330200": "沿杭州湾延展",
      "310100": "东临东海 · 北依长江口",
      "440300": "紧贴海湾",
      "370200": "环抱胶州湾",
      "350200": "跨海连上大陆",
      "350100": "顺着闽江口入海",
      "210200": "伸入黄渤海之间的半岛尖端",
      "460100": "海南岛北端 · 贴海岸拉开弧线",
      "460200": "海南岛南端 · 贴海岸拉开弧线",
    } },
    { line: 4, codes: ["330900"], notes: {
      "330900": "东海群岛 · 顺跨海大桥跳上大陆",
    } },
  ],
  cityCount: 16,
};

/** 3.3 山谷、高原与绿洲（11 城）。 */
export const C3_VALLEYS: TourConfig = {
  section: "V2_C3",
  kicker: "03 · 之三",
  chapterTitle: "山谷与高原",
  chapterSubtitle: "第三组 · 11 城 · 地形接管画笔",
  chapterLabel: "03 · 山谷与高原",
  palette: "crimson",
  teaserCodes: ["640100", "520100", "500100", "650100"],
  cardFrames: 57,
  groups: [
    { line: 1, codes: ["640100", "520100", "530100", "500100"], notes: {
      "640100": "贺兰山与黄河之间 · 河套走廊",
      "520100": "云贵高原 · 喀斯特群山",
      "530100": "顺着高速伸出细长触角",
      "500100": "长江与嘉陵江交汇 · 穿桥过隧",
    } },
    { line: 2, codes: ["650100", "532900", "620100", "150100"], notes: {
      "650100": "背靠天山北麓",
      "532900": "绕着洱海铺开",
      "620100": "南北两山夹出的狭长河谷",
      "150100": "北面紧靠阴山",
    } },
    { line: 3, codes: ["653100", "630100", "540100"], notes: {
      "653100": "塔里木盆地边缘的绿洲星云",
      "630100": "沿湟水河谷延伸",
      "540100": "沿拉萨河谷延伸 · 面积小不等于交通差",
    } },
  ],
  cityCount: 11,
};

export function cityMap(data: Ranking) {
  const m = new Map<string, Ranking["cities"][number]>();
  for (const c of data.cities) m.set(c.adcode, c);
  return m;
}

/** 校验配置里的 adcode 都存在于 ranking，且没有重复。 */
export function validateTour(cfg: TourConfig, data: Ranking) {
  const m = cityMap(data);
  const seen = new Set<string>();
  for (const g of cfg.groups) {
    for (const code of g.codes) {
      if (!m.has(code)) throw new Error(`${cfg.section}: 未找到 adcode ${code}`);
      if (seen.has(code)) throw new Error(`${cfg.section}: 重复出场 ${code}`);
      seen.add(code);
    }
  }
  if (seen.size !== cfg.cityCount) {
    throw new Error(`${cfg.section}: 城市数 ${seen.size} 与 cityCount ${cfg.cityCount} 不一致`);
  }
  return m;
}
