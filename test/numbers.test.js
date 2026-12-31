import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { SCENES, THINGS } from "../web/ui/profile/things.js";

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), "utf8");

test("the numbers on the page are counted, not claimed", async () => {
  const drawing = await read("web/ui/graphics/about.html");
  const shown = (key) => Number(drawing.match(new RegExp(`data-i18n="g.about.${key}Num">(\\d+)<`))[1]);
  const contract = (await read("contracts/tripwire/src/lib.rs")).trimEnd().split("\n").length;
  assert.equal(shown("lines"), contract);
  assert.equal(shown("tests"), (await read("contracts/tripwire/src/test.rs")).match(/#\[test\]/g).length);
  const runs = await Promise.all(["web/recorded-run.json", "web/recorded-rules.json"].map(async (name) => JSON.parse(await read(name))));
  assert.equal(shown("txs"), new Set(runs.flatMap(({ steps }) => steps.map(({ tx }) => tx).filter(Boolean))).size);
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
  const drawings = (await readdir(new URL("../web/ui/graphics/", import.meta.url))).filter((name) => name.endsWith(".html"));
  const pages = await Promise.all(["web/index.html", "web/wallet.html", ...drawings.map((name) => `web/ui/graphics/${name}`)].map(read));
  for (const [, key, text] of pages.join("\n").matchAll(/data-i18n="([\w.]+)"[^<>]*>([^<>]*)</g)) if (text) assert.equal(text, en[key], key);
  for (const [, text, key] of pages.join("\n").matchAll(/(?:content|aria-label)="([^"]*)"[^<>]* data-i18n-attr="(?:content|aria-label):([\w.]+)"/g)) assert.equal(text, en[key], key);
});
