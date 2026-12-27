import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LOCALES, getLocale, setLocale, t } from "../web/ui/i18n/i18n.js";

const folder = new URL("../web/ui/i18n/locales/", import.meta.url);
const read = async (code) => JSON.parse(await readFile(new URL(`${code}.json`, folder), "utf8"));
const holders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
const en = await read("en");

test("every locale has a file and a flag", async () => {
  const files = (await readdir(folder)).map((name) => name.replace(/\.json$/, "")).sort();
  assert.deepEqual(files, LOCALES.map((l) => l.code).sort());
  for (const locale of LOCALES) assert.ok(existsSync(fileURLToPath(locale.flag)), locale.code);
});

for (const { code } of LOCALES) {
  test(`${code}: keys, placeholders and values`, async () => {
    const dict = await read(code);
    if (code !== "de-AT") assert.deepEqual(Object.keys(dict).sort(), Object.keys(en).sort());
    for (const [key, value] of Object.entries(dict)) {
      assert.ok(Object.hasOwn(en, key), `unknown key ${key}`);
      assert.ok(typeof value === "string" && value.trim(), `empty ${key}`);
      assert.ok(!value.includes("\u2014"), `em dash in ${key}`);
      assert.deepEqual(holders(value), holders(en[key]), `placeholders in ${key}`);
    }
  });
}

test("lazy loading, parameters and fallbacks", async () => {
  assert.equal(getLocale(), "en");
  assert.equal(t("story.code", { hash: "ab12" }), "code ab12");
  assert.equal(t("no.such.key"), "no.such.key");
  await setLocale("de-AT");
  assert.equal(t("wardrobe.hat.beanie"), "Haube");
  assert.equal(t("nav.about"), (await read("de"))["nav.about"]);
  await Promise.all([setLocale("fr"), setLocale("pl")]);
  assert.equal(getLocale(), "pl");
  await assert.rejects(setLocale("xx"));
  await setLocale("en");
});
