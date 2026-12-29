// Pure helpers for the pixel map: projection, time zone lookup, node aggregation.
export const GRID = { cols: 140, rows: 62, north: 84, south: -58 };

const clamp = (v, max) => Math.min(max, Math.max(0, v));

/** lon/lat to the [column, row] of the cell that contains it. */
export function project(lon, lat, { cols, rows, north, south } = GRID) {
  return [
    clamp(Math.floor(((lon + 180) / 360) * cols), cols - 1),
    clamp(Math.floor(((north - lat) / (north - south)) * rows), rows - 1),
  ];
}

/** The [lon, lat] of a point of the map; across and down are shares of its width and height. */
export const unproject = (across, down, { north, south } = GRID) => [
  Math.min(1, Math.max(0, across)) * 360 - 180,
  north - Math.min(1, Math.max(0, down)) * (north - south),
];

/** A row of cells, "0110...", four of them in one sign, and back. */
export const pack = (row) => row.replace(/.{4}/g, (four) => parseInt(four, 2).toString(16));
export const unpack = (row) => row.replace(/./g, (sign) => parseInt(sign, 16).toString(2).padStart(4, "0"));

/** The [longitude, latitude] of every cell with land. */
export const landOf = ({ cells, ...grid }) =>
  cells.flatMap((row, r) =>
    [...row].flatMap((cell, c) => (cell === "1" ? [unproject((c + 0.5) / grid.cols, (r + 0.5) / grid.rows, grid)] : [])),
  );

/** ISO 6709 as used by the IANA tables (+4025-00341 or +404251-0740023) to [lon, lat]. */
export function parseCoord(text) {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?([+-])(\d{3})(\d{2})(\d{2})?$/.exec(text);
  if (!m) return null;
  const deg = (sign, d, min, sec = 0) =>
    Math.round((sign === "-" ? -10 : 10) * (+d + min / 60 + sec / 3600)) / 10;
  return [deg(m[5], m[6], m[7], m[8]), deg(m[1], m[2], m[3], m[4])];
}

/** zone.tab / zone1970.tab rows to { zone: [lon, lat] }. */
export function parseZoneTab(text) {
  const table = {};
  for (const line of text.split("\n")) {
    if (line.startsWith("#")) continue;
    const [, coord, zone] = line.trim().split("\t");
    const point = zone && parseCoord(coord);
    if (point) table[zone] = point;
  }
  return table;
}

/** Adds old names from the IANA "backward" file; never overrides a zone that has coordinates. */
export function addAliases(table, text) {
  const out = { ...table };
  const links = [...text.matchAll(/^Link[ \t]+(\S+)[ \t]+(\S+)/gm)];
  for (const [, target, alias] of links) if (!out[alias] && table[target]) out[alias] = table[target];
  return out;
}

export const lookupZone = (zone, table) => (Object.hasOwn(table, zone) ? table[zone] : null);

/** Active nodes (the data's own `active` flag) grouped by location rounded to whole degrees. */
export function aggregate(nodes) {
  const places = new Map();
  let count = 0;
  for (const node of nodes) {
    const { latitude, longitude } = node.geoData ?? {};
    if (node.active !== true || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (latitude === 0 && longitude === 0) continue;
    const lon = Math.round(longitude);
    const lat = Math.round(latitude);
    const key = `${lon},${lat}`;
    const place = places.get(key) ?? [lon, lat, 0];
    place[2] += 1;
    places.set(key, place);
    count += 1;
  }
  return { places: [...places.values()].sort((a, b) => b[2] - a[2] || a[0] - b[0] || a[1] - b[1]), nodes: count };
}

function distance([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(h));
}

/** The closest places that are far enough on the grid for a line to be visible, and that far from each other too. */
export function nearest(from, places, limit = 3, minCells = 3, grid = GRID, apart = 0) {
  const cells = (a, b) => {
    const [[c0, r0], [c1, r1]] = [project(a[0], a[1], grid), project(b[0], b[1], grid)];
    return Math.abs(c0 - c1) + Math.abs(r0 - r1);
  };
  const found = [];
  for (const place of places.toSorted((a, b) => distance(from, a) - distance(from, b))) {
    if (found.length === limit) break;
    if (cells(from, place) >= minCells && found.every((other) => cells(other, place) >= apart)) found.push(place);
  }
  return found;
}

/** Staircase of cells from a to b: every step moves one cell sideways or up/down. */
export function steps([c0, r0], [c1, r1]) {
  const dc = Math.abs(c1 - c0);
  const dr = Math.abs(r1 - r0);
  const out = [[c0, r0]];
  for (let i = 0, j = 0; i < dc || j < dr; ) {
    if (j >= dr || (i < dc && (i + 0.5) / dc <= (j + 0.5) / dr)) i++;
    else j++;
    out.push([c0 + Math.sign(c1 - c0) * i, r0 + Math.sign(r1 - r0) * j]);
  }
  return out;
}
