import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SLOTS } from "../web/ui/profile/things.js";

const model = JSON.parse(readFileSync(new URL("../web/ui/warden/model.json", import.meta.url), "utf8"));
/** The places of all cubes of a thing, see tools/warden/build.py. */
function placesOf({ count, data }) {
  const bytes = Buffer.from(data, "base64");
  return Array.from({ length: count }, (_, i) => [0, 1, 2].map((axis) => bytes[i + axis * count] - 64));
}
const key = (place) => place.join(":");

test("every thing he can wear has its cubes, worn and folded", () => {
  for (const [slot, values] of Object.entries(SLOTS)) {
    for (const value of values) {
      assert.ok(model.parts[`${slot}.${value}`]?.count, `${slot}.${value} is not in model.json`);
      assert.ok(model.packed[`${slot}.${value}`]?.count, `${slot}.${value} is not there folded`);
    }
  }
});

test("what goes around the neck lies on every suit and never in it", () => {
  for (const suit of SLOTS.suit) {
    const trim = model.parts[`trim.${suit}`];
    for (const scarf of SLOTS.scarf) {
      const fitted = model.over[`scarf.${scarf}@${suit}`];
      assert.ok(fitted?.count, `scarf.${scarf} is not cut for suit.${suit}`);
      const taken = new Set(placesOf(model.parts[`suit.${suit}`]).map(key));
      if (trim && !model.covered[suit].includes(scarf)) for (const place of placesOf(trim)) taken.add(key(place));
      const shared = placesOf(fitted).filter((place) => taken.has(key(place)));
      assert.equal(shared.length, 0, `scarf.${scarf} and suit.${suit} share ${shared.length} cubes`);
    }
  }
});

test("a chain goes all the way round the neck", () => {
  const { chain, medal, garland } = Object.fromEntries(["chain", "medal", "garland"].map((name) => [name, placesOf(model.parts[`scarf.${name}`])]));
  for (const places of [chain, medal, garland]) {
    const sides = new Set(places.map(([x, , z]) => Math.floor((Math.atan2(x, z + 2) / Math.PI + 1) * 7.999)));
    assert.equal(sides.size, 16); // sixteen directions, and there is some of it in each
  }
});
