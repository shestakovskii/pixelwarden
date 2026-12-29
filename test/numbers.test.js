import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SCENES, THINGS } from "../web/ui/profile/things.js";

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), "utf8");

test("the numbers on the page are counted, not claimed", async () => {
  const page = await read("web/index.html");
  const shown = (key) => Number(page.match(new RegExp(`<b>(\\d+)</b> <span data-i18n="numbers.${key}"`))[1]);
  const contract = (await read("contracts/tripwire/src/lib.rs")).trimEnd().split("\n").length;
  assert.equal(shown("lines"), contract);
  assert.equal(shown("tests"), (await read("contracts/tripwire/src/test.rs")).match(/#\[test\]/g).length);
  const runs = await Promise.all(["web/recorded-run.json", "web/recorded-rules.json"].map(async (name) => JSON.parse(await read(name))));
  assert.equal(shown("transactions"), new Set(runs.flatMap(({ steps }) => steps.map(({ tx }) => tx).filter(Boolean))).size);
});

test("the README counts the things of the wardrobe right", async () => {
  const things = Object.values(THINGS).flatMap(Object.values);
  const readme = await read("README.md");
  const [, all, won] = readme.match(/There are (\d+) things in it; (\d+) of them/);
  const [, scenes, backgrounds] = readme.match(/(\d+) of the (\d+) backgrounds/);
  const kinds = Object.values(SCENES);
  assert.deepEqual([Number(backgrounds), Number(scenes)], [kinds.length, kinds.filter(({ deed }) => deed).length]);
  assert.deepEqual([Number(all), Number(won)], [things.length, things.filter(({ deed }) => deed).length]);
});

test("the English of the page is that of the language file", async () => {
  const en = JSON.parse(await read("web/ui/i18n/locales/en.json"));
  for (const [, key, text] of (await read("web/index.html")).matchAll(/data-i18n="([\w.]+)"[^<>]*>([^<>]*)</g)) assert.equal(text, en[key], key);
});
