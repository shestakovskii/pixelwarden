import assert from "node:assert/strict";
import { test } from "node:test";
import { fromHex } from "../src/network.js";
import { formatAmount, readTerms } from "../src/terms.js";

const OWNER = "GCVX7EX3HPTJVYJVTNX6R5W7R4UYCXJLB2EFLYVSN4NCNR6GOOQ4FKZM";
const TARGET = "CB4CHK65QCVAJ3HRE4KLQQABAYMSYRU2RREAXTGLRASG6CA7UV5KW2BO";
const answering = (terms, token = { symbol: "native", decimals: 7 }) => ({
  read: async (_, method) => (method === "terms" ? terms : token[method]),
});

test("amounts keep every digit", () => {
  assert.equal(formatAmount(50_000_000n, 7), "5");
  assert.equal(formatAmount(12_345_678n, 7), "1.2345678");
  assert.equal(formatAmount(1n, 7), "0.0000001");
  assert.equal(formatAmount(0n, 7), "0");
  assert.equal(formatAmount(500n, 0), "500");
  assert.equal(formatAmount(-15n, 1), "-1.5");
});

test("limits become texts with the name of the token", async () => {
  const limits = { token: TARGET, per_payment: 50_000_000n, per_day: 80_000_000n, until: undefined };
  const seen = await readTerms(answering([limits, 60_000_000n, undefined]), TARGET, OWNER, TARGET);
  assert.deepEqual(seen, { limits: { token: "XLM", perPayment: "5 XLM", perDay: "8 XLM", spent: "6 XLM", until: null }, next: null });
});

test("a next version, an end beyond any calendar, and a payer who set nothing", async () => {
  const hash = "ab".repeat(32);
  const next = { wasm_hash: fromHex(hash), not_before: 1_798_761_600n };
  const limits = { token: TARGET, per_payment: undefined, per_day: undefined, until: 2n ** 64n - 1n };
  const seen = await readTerms(answering([limits, 0n, next], { symbol: "AVERYLONGTOKENNAME", decimals: 2 }), TARGET, OWNER, TARGET);
  assert.deepEqual(seen.next, { wasmHash: hash, from: "2027-01-01" });
  assert.equal(seen.limits.token, "AVERYLONGTOK");
  assert.equal(seen.limits.until, "275760-09-13");
  const midday = await readTerms(answering([{ ...limits, until: 1_798_761_600n - 34_200n }, 0n, undefined]), TARGET, OWNER, TARGET);
  assert.equal(midday.limits.until, "2026-12-31 14:30 UTC");
  const none = await readTerms(answering([undefined, 0n, { ...next, not_before: 0n }]), TARGET, OWNER, TARGET);
  assert.deepEqual(none, { limits: null, next: { wasmHash: hash, from: null } });
});
