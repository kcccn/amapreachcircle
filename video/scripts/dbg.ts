import { geoPath } from "d3-geo";
import rings from "../src/data/chengdu_rings.json";
import { projectionAround } from "../src/geo/projection";
const list = rings as any[];
const c = { lng: 104.06, lat: 30.57 };
const PW=820,PH=640;
const outer = list[list.length-1];
const p1 = projectionAround(c.lng,c.lat,1,PW,PH);
const b = geoPath(p1).bounds({type:"Feature",properties:{},geometry:outer.polygon} as any);
const scale = Math.min((PW-80)/(b[1][0]-b[0][0]), (PH-80)/(b[1][1]-b[0][1]));
console.log("bounds",b,"scale",scale);
const p2 = projectionAround(c.lng,c.lat,scale,PW,PH);
for (const r of list) {
  const d = geoPath(p2)({type:"Feature",properties:{},geometry:r.polygon} as any) || "";
  const bb = geoPath(p2).bounds({type:"Feature",properties:{},geometry:r.polygon} as any);
  console.log(r.minutes, d.length, bb[0].map(Math.round), bb[1].map(Math.round));
}
