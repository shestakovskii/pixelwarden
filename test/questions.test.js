import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { TRIPWIRE_ERRORS } from "../src/network.js";
import { ELSEWHERE, QUESTIONS, answers } from "../src/questions.js";
import { verdictOf } from "../web/ui/wallet/questions-view.js";
import { passportVerdict } from "../web/ui/verdict.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const words = JSON.parse(await read("web/ui/i18n/locales/en.json"));

test("the errors are those of the contract, each with its number", async () => {
  const [, body] = (await read("contracts/tripwire/src/lib.rs")).match(/pub enum Error \{([^}]*)\}/);
  const found = Object.fromEntries([...body.matchAll(/(\w+) = (\d+),/g)].map(([, name, number]) => [number, name]));
  assert.deepEqual(found, { ...TRIPWIRE_ERRORS });
});

test("every error is explained once: under a question or among the others", () => {
  const all = [...QUESTIONS.flatMap(({ stops }) => stops), ...ELSEWHERE];
  assert.deepEqual([...all].sort(), Object.values(TRIPWIRE_ERRORS).sort());
  for (const { id } of QUESTIONS) assert.ok(words[`decide.q.${id}`], id);
});

test("the README says about the errors what the page says", async () => {
  const readme = await read("README.md");
  for (const [number, name] of Object.entries(TRIPWIRE_ERRORS)) {
    const row = `| ${number} | \`${name}\` | ${words[`refusal.${name}`]} | ${words[`remedy.${name}`]} |`;
    assert.ok(readme.includes(row), `missing in the README: ${row}`);
  }
});

test("the first no ends it, and without limits nobody asks about them", () => {
  const [yes, no, unasked] = ["yes", "no", "unasked"];
  assert.deepEqual(answers({ reason: "CodeChanged", limited: true }), [yes, yes, no, unasked, unasked, unasked, unasked]);
  assert.deepEqual(answers({ reason: "NextTooEarly", limited: false }), [yes, yes, no, unasked, unasked, unasked, unasked]);
  assert.deepEqual(answers({ reason: "OverDayLimit", limited: true }), [yes, yes, yes, yes, yes, yes, no]);
  assert.deepEqual(answers({ reason: null, limited: true }), Array(7).fill(yes));
  assert.deepEqual(answers({ reason: "NotEnough", limited: false }), [yes, yes, yes, unasked, unasked, unasked, unasked]);
});

test("a payment past PixelWarden is neither passed nor refused", () => {
  assert.deepEqual(verdictOf({ id: "plain" }), { past: true });
  assert.deepEqual(verdictOf({ id: "swept" }), { past: true });
  assert.deepEqual(verdictOf({ id: "arrived" }), { reason: null, limited: true });
  assert.deepEqual(verdictOf({ id: "refused", reason: "CodeChanged" }), { reason: "CodeChanged", limited: true });
  assert.equal(verdictOf({ id: "swapped" }), null);
});

test("the passport gives bad news first", () => {
  assert.equal(passportVerdict("Unchanged", false), "otherFile", "approved, but not the file of the visitor");
  assert.equal(passportVerdict("NextAccepted", false), "otherFile");
  assert.equal(passportVerdict(undefined, false), "otherFile");
  assert.equal(passportVerdict("Changed", true), "Changed", "a file that fits does not hide a swap");
  assert.equal(passportVerdict("Changed", false), "Changed");
  assert.equal(passportVerdict("Unchanged", null), "Unchanged");
  assert.equal(passportVerdict("NotApproved", true), "NotApproved");
  assert.equal(passportVerdict(undefined, true), "sameFile");
  assert.equal(passportVerdict(undefined, null), "found");
});
