// Run by hand: node tools/map/build.mjs
// Inputs in ../.tools/map (next to the repo):
//   land-50m.json   https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-50m.json  (ISC, Natural Earth, public domain)
//   zone.tab, zone1970.tab, backward  https://data.iana.org/time-zones/tzdb/  (public domain)
//   nodes.json      https://radar.withobsrvr.com/api/v1/node
// Output holds only rounded coordinates and counts: no addresses, keys or names.
import { readFileSync, writeFileSync } from "node:fs";
import { GRID, addAliases, aggregate, pack, parseZoneTab, project } from "../../web/ui/map/geo.js";

const read = (name) => readFileSync(new URL(`../../../.tools/map/${name}`, import.meta.url), "utf8");
const write = (name, value) =>
  writeFileSync(new URL(`../../web/ui/map/${name}`, import.meta.url), JSON.stringify(value) + "\n");

// TopoJSON: arcs are delta encoded; a negative index ~i means arc i reversed.
const topo = JSON.parse(read("land-50m.json"));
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

/**
 * An outline that crosses the 180th meridian jumps from one end of the map to the other. Here it runs on past 180
 * instead, or everything on its latitudes would turn from land to sea. Antarctica goes all the way round: it is closed
 * over the pole.
 */
function ring(ids) {
  const points = ids.flatMap((i) => (i < 0 ? arcs[~i].toReversed() : arcs[i]));
  let turns = 0;
  const line = points.map(([lon, lat], i) => {
    if (i) turns -= Math.round((lon - points[i - 1][0]) / 360);
    return [lon + turns * 360, lat];
  });
  const [first, last] = [line[0][0], line.at(-1)[0]];
  if (Math.abs(last - first) > 180) line.push([last, -90], [first, -90]);
  return line;
}
const polygons = topo.objects.land.geometries.flatMap((g) => (g.type === "Polygon" ? [g.arcs] : g.arcs)).map((polygon) => polygon.map(ring));

/** Where the outlines cross one latitude, as longitudes. */
function crossings(lat) {
  const found = [];
  for (const line of polygons.flat()) {
    for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
      const [x1, y1] = line[i];
      const [x2, y2] = line[j];
      if (y1 > lat !== y2 > lat) found.push(((x2 - x1) * (lat - y1)) / (y2 - y1) + x1);
    }
  }
  return found;
}
/** Land lies behind an odd number of them; an outline that runs on past 180 is seen from the other end too. */
const isLand = (lon, edges) => [lon - 360, lon, lon + 360].reduce((sum, x) => sum + edges.filter((edge) => x < edge).length, 0) % 2 === 1;

const sub = [1 / 6, 1 / 2, 5 / 6];
const cellsOf = ({ cols, rows, north, south }) => Array.from({ length: rows }, (_, r) => {
  const lines = sub.map((dy) => crossings(north - ((r + dy) / rows) * (north - south)));
  return Array.from({ length: cols }, (_, c) => {
    const hits = lines.reduce((sum, edges) => sum + sub.filter((dx) => isLand(((c + dx) / cols) * 360 - 180, edges)).length, 0);
    return hits >= 4 ? "1" : "0";
  }).join("");
});
// The flat map leaves out the ends of the Earth, the globe has all of it, and every island: one that is too small for
// its cell gets the cell in its middle.
const WHOLE = { cols: 360, rows: 180, north: 90, south: -90 };
function wholeEarth() {
  const cells = cellsOf(WHOLE).map((row) => [...row]);
  const cellAt = (lon, lat) => project(((((lon + 180) % 360) + 360) % 360) - 180, lat, WHOLE);
  for (const [line] of polygons) {
    const at = line.map(([lon, lat]) => cellAt(lon, lat));
    if (at.some(([col, row]) => cells[row][col] === "1")) continue;
    const middle = [0, 1].map((axis) => line.reduce((sum, point) => sum + point[axis], 0) / line.length);
    const [col, row] = cellAt(...middle);
    cells[row][col] = "1";
  }
  return cells.map((row) => pack(row.join("")));
}

const nodes = JSON.parse(read("nodes.json"));
const { places, nodes: count } = aggregate(nodes);
const day = nodes.filter((n) => n.active === true).map((n) => n.dateUpdated).sort().at(-1).slice(0, 10);
write("data.json", { grid: { ...GRID, cells: cellsOf(GRID) }, globe: { ...WHOLE, cells: wholeEarth() }, places, nodes: count, day });

// zone.tab keeps one point per country zone, so it wins over the merged zone1970.tab.
const zones = addAliases({ ...parseZoneTab(read("zone1970.tab")), ...parseZoneTab(read("zone.tab")) }, read("backward"));
write("zones.json", zones);

console.log(`active ${nodes.filter((n) => n.active === true).length}, located ${count}, places ${places.length}, day ${day}, zones ${Object.keys(zones).length}`);
