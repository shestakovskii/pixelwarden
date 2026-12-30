import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SLOTS } from "../web/ui/profile/things.js";
import { paintIcon } from "../web/ui/warden/flat.js";

const model = JSON.parse(readFileSync(new URL("../web/ui/warden/model.json", import.meta.url), "utf8"));
const SIZE = 120; // of the canvas in a message
function unpack({ count, data }) {
  const bytes = Buffer.from(data, "base64");
  return Array.from({ length: count }, (_, i) => ({ x: bytes[i] - 64, y: bytes[i + count] - 64, z: bytes[i + 2 * count] - 64, tone: 0, open: 1 }));
}
/** The cubes of a thing as warden.js draws it: a suit with its trim, of the earrings only one. */
function cubesOf(slot, value) {
  const trim = slot === "suit" ? model.parts[`trim.${value}`] : null;
  const cubes = [...unpack(model.parts[`${slot}.${value}`]), ...(trim ? unpack(trim) : [])];
  return slot === "earrings" ? cubes.filter(({ x }) => x > 0) : cubes;
}
/** A canvas that only remembers how far the picture goes. */
function measuring() {
  const far = { low: Infinity, high: -Infinity };
  const lineTo = (x, y) => {
    far.low = Math.min(far.low, x, y);
    far.high = Math.max(far.high, x, y);
  };
  const context = { lineTo, clearRect() {}, beginPath() {}, fill() {} };
  return { far, canvas: { width: SIZE, height: SIZE, getContext: () => context } };
}

test("a thing that turns stays inside its picture from every side", () => {
  const palette = { shadow: [[0, 0, 0]], lit: [[1, 1, 1]] };
  const cut = [];
  for (const [slot, values] of Object.entries(SLOTS)) {
    for (const value of values) {
      const cubes = cubesOf(slot, value);
      const { far, canvas } = measuring();
      for (let degree = 0; degree < 360; degree += 10) paintIcon(canvas, cubes, palette, (degree * Math.PI) / 180);
      assert.ok(Number.isFinite(far.low), `${slot}.${value} is not painted`);
      if (far.low < -0.01 || far.high > SIZE + 0.01) cut.push(`${slot}.${value} ${far.low.toFixed(1)}…${far.high.toFixed(1)}`);
    }
  }
  assert.deepEqual(cut, []);
});
