import assert from "node:assert/strict";
import { test } from "node:test";
import { EFFECTS } from "../web/ui/warden/figure.js";
import { POKES, WAYS, createPokes } from "../web/ui/warden/pokes.js";

const near = (value, wanted, name) => assert.ok(Math.abs(value - wanted) < 1e-6, `${name}: ${value}`);

test("whatever happens to him leaves him as he was", () => {
  for (const [name, { act }] of Object.entries(POKES)) {
    for (const share of [0, 1]) {
      const { head = [0, 0, 0], body = [0, 0, 0], lift = 0, danger = 0, wave = 0, effects = {} } = act(share);
      for (const turns of [head, body]) near(Math.sin(turns[0] / 2), 0, `${name} looks ahead`);
      near(head[0], body[0] || 0, `${name} has no twist in the neck`);
      for (const value of [...head.slice(1), ...body.slice(1), lift, danger, wave, ...Object.values(effects)]) near(value, 0, `${name} at ${share}`);
    }
    for (let share = 0; share <= 1; share += 0.01) {
      for (const [effect, value] of Object.entries(act(share).effects ?? {})) {
        assert.ok(EFFECTS.includes(effect), effect);
        assert.ok(value >= 0 && value <= 1, `${name}, ${effect}: ${value}`);
      }
    }
  }
});

test("every way of pressing has its own part of what can happen, and nothing is left out", () => {
  assert.deepEqual(Object.values(WAYS).flat().sort(), Object.keys(POKES).sort());
});

test("something happens at the presses 6, 10, 15, 20, and all of a way once before anything comes again", () => {
  const seen = [];
  const pokes = createPokes((signs) => seen.push(signs));
  const at = [];
  let time = 0;
  for (let count = 1; seen.length < WAYS.hop.length; count++) {
    const before = seen.length;
    pokes.press(count, (time += 5000), "hop");
    if (seen.length > before) at.push(count);
    assert.equal(pokes.at(time + 4000), null);
  }
  assert.deepEqual(at.slice(0, 4), [6, 10, 15, 20]);
  assert.deepEqual([...seen].sort(), WAYS.hop.map((name) => POKES[name].signs).sort());
});

test("one thing at a time, and a new row begins from the start", () => {
  const seen = [];
  const pokes = createPokes((signs) => seen.push(signs));
  for (let count = 1; count <= 12; count++) pokes.press(count, count, "blast");
  assert.equal(seen.length, 1);
  pokes.stop();
  for (let count = 1; count <= 5; count++) pokes.press(count, 100, "blast");
  assert.equal(seen.length, 1);
  pokes.press(6, 100, "blast");
  assert.equal(seen.length, 2);
});
