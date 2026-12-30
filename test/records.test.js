import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRecord, checkRecords } from "../src/records.js";

const HASH = "33".repeat(32);
const refusal = (number) => ({ status: "FAILED", diagnosticEventsXdr: [{ event: { body: { v0: { topics: [{ type: "scvError", error: { type: "sceContract", contractCode: number } }] } } } }] });
/** A server that knows these transactions, and runs this code. */
const serverWith = (known, code = HASH) => ({
  getTransaction: async (hash) => known[hash] ?? { status: "NOT_FOUND" },
  getContractInstance: async () => ({ executable: { type: "contractExecutableWasm", wasmHash: { value: Buffer.from(code, "hex") } } }),
});
const horizon = (status, body = {}) => async () => ({ ok: status === 200, status, json: async () => body });
const nobody = async () => assert.fail("Horizon is asked only when the server has forgotten");

test("a record holds only when the ledger ended it the same way, for the same reason", async () => {
  const server = serverWith({ paid: { status: "SUCCESS" }, held: refusal(2), other: refusal(1) });
  const holds = async (step) => (await checkRecord(server, step, nobody)).holds;
  assert.equal(await holds({ tx: "paid" }), true);
  assert.equal(await holds({ tx: "held", reason: "CodeChanged" }), true);
  assert.equal(await holds({ tx: "paid", reason: "CodeChanged" }), false);
  assert.equal(await holds({ tx: "held" }), false);
  assert.deepEqual(await checkRecord(server, { tx: "other", reason: "CodeChanged" }, nobody), { holds: false, status: "FAILED", reason: "NotApproved", old: false });
});

test("what the server has forgotten is asked of Horizon, which does not know the reason", async () => {
  const server = serverWith({});
  assert.deepEqual(await checkRecord(server, { tx: "a", reason: "CodeChanged" }, horizon(200, { successful: false })), { holds: true, status: "FAILED", reason: null, old: true });
  assert.equal((await checkRecord(server, { tx: "a" }, horizon(200, { successful: true }))).old, false);
  assert.equal((await checkRecord(server, { tx: "a" }, horizon(200, { successful: false }))).holds, false);
  assert.deepEqual(await checkRecord(server, { tx: "a" }, horizon(404)), { holds: false, status: "GONE", reason: null, old: false });
  await assert.rejects(checkRecord(server, { tx: "a" }, horizon(503)), /503/);
  for (const body of [{}, { successful: "false" }]) {
    await assert.rejects(checkRecord(server, { tx: "a", reason: "CodeChanged" }, horizon(200, body)), /did not say/);
  }
});

test("all records are counted, a step without a transaction is not one of them", async () => {
  const known = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`t${i}`, { status: "SUCCESS" }]));
  const steps = [...Object.keys(known).map((tx) => ({ tx })), { reason: "CodeChanged" }];
  assert.deepEqual(await checkRecords(serverWith(known), { tripwire: "C", wasmHash: HASH, steps }, nobody), { count: 12, wrong: 0, old: false, sameCode: true });
  delete known.t7;
  assert.deepEqual(await checkRecords(serverWith(known, "44".repeat(32)), { tripwire: "C", wasmHash: HASH, steps }, horizon(404)), { count: 12, wrong: 1, old: false, sameCode: false });
});
