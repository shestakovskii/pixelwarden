// Run by hand: node tools/map/build.mjs
// Inputs in ../.tools/map (next to the repo):
//   land-110m.json  https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json  (ISC, Natural Earth, public domain)
//   zone.tab, zone1970.tab, backward  https://data.iana.org/time-zones/tzdb/  (public domain)
//   nodes.json      https://radar.withobsrvr.com/api/v1/node
// Output holds only rounded coordinates and counts: no addresses, keys or names.
import { readFileSync, writeFileSync } from "node:fs";
import { GRID, addAliases, aggregate, parseZoneTab } from "../../web/ui/map/geo.js";

const read = (name) => readFileSync(new URL(`../../../.tools/map/${name}`, import.meta.url), "utf8");
const write = (name, value) =>
  writeFileSync(new URL(`../../web/ui/map/${name}`, import.meta.url), JSON.stringify(value) + "\n");

// TopoJSON: arcs are delta encoded; a negative index ~i means arc i reversed.
const topo = JSON.parse(read("land-110m.json"));
const { scale, translate } = topo.transform;
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  });
});
const ring = (ids) => ids.flatMap((i) => (i < 0 ? [...arcs[~i]].reverse() : arcs[i]));
const rings = topo.objects.land.geometries.flatMap((g) =>
  (g.type === "Polygon" ? [g.arcs] : g.arcs).flatMap((polygon) => polygon.map(ring)),
);

function isLand(lon, lat) {
  let inside = false;
  for (const points of rings) {
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[j];
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}


// The outline of Antarctica in the file is open towards the pole: south of its coast everything is ice on land.
const isGround = (lon, lat) => lat < -84 || isLand(lon, lat);
const sub = [1 / 6, 1 / 2, 5 / 6];
const cellsOf = ({ cols, rows, north, south }) => Array.from({ length: rows }, (_, r) =>
  Array.from({ length: cols }, (_, c) => {
    let hits = 0;
    for (const dy of sub)
      for (const dx of sub)
        if (isGround(((c + dx) / cols) * 360 - 180, north - ((r + dy) / rows) * (north - south))) hits++;
    return hits >= 4 ? "1" : "0";
  }).join(""),
);
// The flat map leaves out the ends of the Earth, the globe has all of it.
const WHOLE = { cols: 180, rows: 90, north: 90, south: -90 };

const nodes = JSON.parse(read("nodes.json"));
const { places, nodes: count } = aggregate(nodes);
const day = nodes.filter((n) => n.active === true).map((n) => n.dateUpdated).sort().at(-1).slice(0, 10);
write("data.json", { grid: { ...GRID, cells: cellsOf(GRID) }, globe: { ...WHOLE, cells: cellsOf(WHOLE) }, places, nodes: count, day });

// zone.tab keeps one point per country zone, so it wins over the merged zone1970.tab.
const zones = addAliases({ ...parseZoneTab(read("zone1970.tab")), ...parseZoneTab(read("zone.tab")) }, read("backward"));
write("zones.json", zones);

console.log(`active ${nodes.filter((n) => n.active === true).length}, located ${count}, places ${places.length}, day ${day}, zones ${Object.keys(zones).length}`);
