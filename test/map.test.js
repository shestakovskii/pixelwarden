import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GRID, addAliases, aggregate, lookupZone, nearest, parseCoord, parseZoneTab, project, steps } from "../web/ui/map/geo.js";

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
  assert.deepEqual(Object.keys(data), ["grid", "places", "nodes", "day"]);
  assert.equal(data.grid.cells.length, GRID.rows);
  assert.ok(data.grid.cells.every((row) => row.length === GRID.cols && /^[01]+$/.test(row)));
  assert.equal(data.places.reduce((sum, p) => sum + p[2], 0), data.nodes);
  assert.ok(data.places.every((p) => p.length === 3 && p.every(Number.isInteger)));
  const zones = json("zones.json");
  for (const zone of ["Europe/Madrid", "America/New_York", "Asia/Shanghai", "Europe/Kiev", "Asia/Calcutta"])
    assert.ok(lookupZone(zone, zones), zone);
  assert.equal(lookupZone("UTC", zones), null);
});
