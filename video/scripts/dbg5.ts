import { geoPath, geoMercator } from "d3-geo";
const sq:any={type:"Polygon",coordinates:[[[104,30],[104.1,30],[104.1,30.1],[104,30.1],[104,30]]]};
const p=geoMercator().scale(1000).translate([400,300]);
console.log("mercator sq", geoPath(p).bounds(sq));
const rev:any={type:"Polygon",coordinates:[sq.coordinates[0].slice().reverse()]};
console.log("reversed", geoPath(p).bounds(rev));
