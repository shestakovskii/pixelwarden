import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GRID, addAliases, aggregate, landOf, lookupZone, nearest, pack, parseCoord, parseZoneTab, project, steps, unpack } from "../web/ui/map/geo.js";
import { along, chooseWay, onGlobe, overGlobe } from "../web/ui/flights.js";

const json = (name) => JSON.parse(readFileSync(new URL(`../web/ui/map/${name}`, import.meta.url), "utf8"));

test("projection stays inside the grid", () => {
  assert.deepEqual(project(-180, 84), [0, 0]);
  assert.deepEqual(project(180, -90), [GRID.cols - 1, GRID.rows - 1]);
});

test("IANA coordinates and aliases", () => {
  assert.deepEqual(parseCoord("+4025-00341"), [-3.7, 40.4]);
  assert.deepEqual(parseCoord("+404251-0740023"), [-74, 40.7]);
  const table = addAliases(parseZoneTab("#x\nIN\t+2232+08822\tAsia/Kolkata\n"), "Link\tAsia/Kolkata\t\tAsia/Calcutta\n");
  assert.deepEqual(lookupZone("Asia/Calcutta", table), [88.4, 22.5]);
  assert.equal(lookupZone("UTC", table), null);
  assert.equal(lookupZone("toString", table), null);
});

test("only active, located nodes are counted and nothing else leaks", () => {
  const geoData = { latitude: 40.4, longitude: -3.7 };
  const out = aggregate([
    { active: true, geoData, ip: "1.2.3.4" },
    { active: true, geoData },
    { active: false, geoData },
    { active: true, geoData: {} },
  ]);
  assert.deepEqual(out, { places: [[-4, 40, 2]], nodes: 2 });
});

test("lines are staircases to the nearest visible places", () => {
  const path = steps([2, 2], [6, 0]);
  assert.deepEqual(path.at(-1), [6, 0]);
  path.slice(1).forEach(([c, r], i) => assert.equal(Math.abs(c - path[i][0]) + Math.abs(r - path[i][1]), 1));
  assert.deepEqual(nearest([0, 0], [[0, 0, 1], [100, 0, 1], [20, 0, 1]], 1), [[20, 0, 1]]);
});

test("built data is consistent and anonymous", () => {
  const data = json("data.json");
  assert.deepEqual(Object.keys(data), ["grid", "globe", "places", "nodes", "day"]);
  assert.equal(data.grid.cells.length, GRID.rows);
  assert.ok(data.grid.cells.every((row) => row.length === GRID.cols && /^[01]+$/.test(row)));
  assert.equal(data.places.reduce((sum, p) => sum + p[2], 0), data.nodes);
  assert.ok(data.places.every((p) => p.length === 3 && p.every(Number.isInteger)));
  const zones = json("zones.json");
  for (const zone of ["Europe/Madrid", "America/New_York", "Asia/Shanghai", "Europe/Kiev", "Asia/Calcutta"])
    assert.ok(lookupZone(zone, zones), zone);
  assert.equal(lookupZone("UTC", zones), null);
});

test("transfers fly between two seen places of dry land", () => {
  const land = landOf(json("data.json").grid);
  assert.ok(land.length > 1000 && land.every(([lon, lat]) => Math.abs(lon) < 180 && lat < 84 && lat > -58));
  const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-9);
  const [a, b] = [onGlobe([10, 50]), onGlobe([60, 20])];
  assert.ok(near(along(a, b, 0), a) && near(along(a, b, 1), b) && near(along(a, a, 0.5), a));
  assert.ok(Math.abs(Math.hypot(...along(a, b, 0.4)) - 1) < 1e-9);
  let way = null; // it tries by chance and may find none, then the page asks again
  for (let i = 0; i < 50 && !way; i++) way = chooseWay(land, ([, , z]) => z > 0.3);
  assert.ok(way.a[2] > 0.3 && way.b[2] > 0.3 && way.angle >= 0.45 && way.angle <= 1.5);
  assert.equal(chooseWay(land, () => false), null);
});

test("the globe has both ends of the Earth: ice in the south, sea in the north", () => {
  const { cells: packed, cols, rows, north, south } = json("data.json").globe;
  const cells = packed.map(unpack);
  assert.ok(cells.length === rows && cells.every((row) => row.length === cols));
  assert.equal(unpack(pack("011000011111")), "011000011111");
  const isLand = (lon, lat) => cells[Math.floor(((north - lat) / (north - south)) * rows)][Math.floor(((lon + 180) / 360) * cols)] === "1";
  for (const [lon, lat] of [[0, -80], [90, -75], [-120, -78], [179, -87], [-40, 72], [20, 50], [135, -25],
    // North of 64 degrees, on both sides of the 180th meridian, and islands
    [88, 69], [130, 67], [-110, 66], [-175, 66], [-155.5, 19.6], [57.5, -20.3], [14.4, 35.9], [16, 78]]) assert.ok(isLand(lon, lat), `${lon} ${lat}`);
  for (const [lon, lat] of [[0, 88], [-150, 85], [0, -60], [-150, 0]]) assert.ok(!isLand(lon, lat), `${lon} ${lat}`);
});

test("a transfer over the globe stays on the seen side", () => {
  const host = {};
  const spot = ([x, y, z], height) => ({ x: x * (1 + height), y: y * (1 + height), front: z > 0, facing: z });
  const globe = overGlobe(host, spot, [[0, 0], [40, 20], [180, 0]]);
  const way = globe.choose();
  assert.ok(way.a[2] > 0.3 && way.b[2] > 0.3);
  assert.ok(Math.hypot(globe.at(way, 0.5).x, globe.at(way, 0.5).y) > 0);
  assert.equal(overGlobe(host, () => ({ facing: -1 }), [[0, 0], [40, 20]]).choose(), null);
});
