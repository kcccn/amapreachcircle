import { geoPath } from "d3-geo";
import rings from "../src/data/chengdu_rings.json";
import { projectionAround } from "../src/geo/projection";
const list = rings as any[];
const c = { lng: 104.06, lat: 30.57 };
const PW=820,PH=640;
const p2 = projectionAround(c.lng,c.lat,140.1,PW,PH);
console.log("origin", p2([c.lng,c.lat]));
for (const r of list) {
  const g = r.polygon;
  const c0 = (g.type==="Polygon"? g.coordinates[0][0] : g.coordinates[0][0][0]);
  console.log(r.minutes, "first", c0, "proj", p2(c0));
}
