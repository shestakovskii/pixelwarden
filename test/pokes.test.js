import assert from "node:assert/strict";
import { test } from "node:test";
import { EFFECTS } from "../web/ui/warden/figure.js";
import { POKES, STORY, WAYS, createPokes } from "../web/ui/warden/pokes.js";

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
  const all = [...new Set(Object.values(WAYS).flat()), ...STORY];
  assert.deepEqual(all.sort(), Object.keys(POKES).sort());
});

/** Presses so far apart, ms, with a picture in between now and then. Gives back [press, name] of all that began. */
function presses(count, apart, way, random) {
  const began = [];
  let press = 0;
  const pokes = createPokes((signs) => began.push([press, Object.keys(POKES).find((name) => POKES[name].signs === signs)]), random);
  for (press = 1; press <= count; press++) {
    pokes.press(press, press * apart, way);
    for (let time = press * apart; time < (press + 1) * apart; time += 16) pokes.at(time);
  }
  return { began, pokes };
}

test("the sixth press sets something off, at the tenth his head turns, at the fifteenth he goes down", () => {
  const { began } = presses(15, 400, "blast");
  assert.deepEqual(began.map(([press]) => press), [6, 10, 15]);
  assert.ok(WAYS.blast.includes(began[0][1]));
  assert.deepEqual(began.slice(1).map(([, name]) => name), STORY);
});

test("however fast the presses come, every part is seen, in this order", () => {
  const { began } = presses(40, 90, "glitch");
  assert.deepEqual(began.slice(1, 3).map(([, name]) => name), STORY);
  assert.ok((began[1][0] - began[0][0]) * 90 >= 600);
  assert.ok((began[2][0] - began[1][0]) * 90 >= 1400);
});

test("after the story it begins anew, and a new row of presses too", () => {
  const { began, pokes } = presses(60, 400, "hop");
  assert.ok(began.length >= 6);
  assert.ok(WAYS.hop.includes(began[3][1]));
  assert.deepEqual(began.slice(4, 6).map(([, name]) => name), STORY);
  pokes.stop();
  for (let count = 1; count <= 5; count++) pokes.press(count, 1e6 + count, "hop");
  assert.equal(pokes.acting, false);
  pokes.press(6, 1e6 + 6, "hop");
  assert.equal(pokes.acting, true);
});

test("he is not always angry: all of a way come once before any comes again", () => {
  const seen = [];
  const pokes = createPokes((signs) => seen.push(signs));
  for (let round = 0; round < WAYS.glitch.length; round++) {
    for (let count = 1; count <= 6; count++) pokes.press(count, round * 1e5 + count, "glitch");
    pokes.at(round * 1e5 + 9e4);
  }
  assert.deepEqual(seen.sort(), WAYS.glitch.map((name) => POKES[name].signs).sort());
});

test("from one into the next there is no jump", () => {
  const pokes = createPokes();
  pokes.begin("dizzy", 0);
  const before = pokes.at(1500);
  pokes.begin("faint", 1500);
  const after = pokes.at(1500);
  for (const i of [0, 1, 2]) near(after.head[i], before.head[i], "head");
  near(after.effects.orbit, before.effects.orbit, "orbit");
});
