import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { canReplaceItself, namedKeepers, readEvents, readHistory, readKeepers, signaturesNeeded } from "../src/history.js";
import { args, fromHex } from "../src/network.js";

const wasm = (name) => readFile(new URL(`../wasm/${name}.wasm`, import.meta.url));
const hash = (letter) => letter.repeat(64);
const code = (letter) => args.list(args.symbol("Wasm"), args.bytes(fromHex(hash(letter))));
const update = (before, after, at) => ({ topic: [args.symbol("executable_update"), code(before), code(after)], ledgerClosedAt: at, txHash: at });
const other = { topic: [args.symbol("something_else")], ledgerClosedAt: "x", txHash: "x" };

function serverWith(events, latestLedger = 25_000) {
  const asked = [];
  return {
    asked,
    getHealth: async () => ({ latestLedger, oldestLedger: 1_000, oldestLedgerCloseTime: "1000" }),
    getEvents: async ({ startLedger, endLedger }) => {
      asked.push([startLedger, endLedger]);
      return { events: events[(startLedger - 1_020) / 10_000] ?? [] };
    },
  };
}

test("the whole time the server remembers is asked for, without gaps", async () => {
  const server = serverWith([]);
  const { since, changes } = await readHistory(server, "C1");
  assert.equal(since, new Date(1_000_000).toISOString());
  assert.deepEqual(changes, []);
  assert.deepEqual(server.asked, [[21_020, 31_020], [11_020, 21_020], [1_020, 11_020]]);
});

/** A server with events of these ledgers that gives the oldest 10000 of what is asked for, as the real one does. */
function crowded(ledgers, { latestLedgerCloseTime = "145000" } = {}) {
  let asked = 0;
  const health = { latestLedger: 25_000, oldestLedger: 1_000, oldestLedgerCloseTime: "1000", latestLedgerCloseTime }; // 6 seconds each
  const getEvents = async ({ startLedger, endLedger, limit }) => {
    asked++;
    assert.ok(startLedger <= health.latestLedger, "the server refuses to look into the future");
    return { events: ledgers.filter((ledger) => ledger >= startLedger && ledger < endLedger).slice(0, limit).map((ledger) => ({ ledger })) };
  };
  return { server: { getHealth: async () => health, getEvents }, asked: () => asked };
}

test("a crowd of events hides none: what may be cut off is asked for again in halves", async () => {
  const ledgers = [2_000, ...Array.from({ length: 15_000 }, (_, i) => 12_000 + Math.floor(i / 10)), 20_999];
  const { server } = crowded(ledgers);
  const { since, events } = await readEvents(server, []);
  assert.deepEqual(events.map(({ ledger }) => ledger), ledgers, "each once, the oldest first");
  assert.equal(since, new Date(1_000_000).toISOString());
});

test("more events than anybody can read: it stops, and says from when on it has read everything", async () => {
  const flood = Array.from({ length: 400_000 }, (_, i) => 11_100 + Math.floor(i / 50));
  const { server, asked } = crowded([2_000, ...flood, 21_100]);
  const { since, events, older } = await readEvents(server, []);
  assert.ok(asked() <= 45, String(asked()));
  assert.equal(events.at(-1).ledger, 21_100);
  assert.equal(older[0].ledger, 2_000, "what lies before the gap is not lost, and kept apart");
  const from = 1_000 + (Date.parse(since) / 1000 - 1000) / 6;
  assert.ok(from > 1_020 && from < 21_100, String(from));
  assert.equal(events.length, flood.filter((ledger) => ledger >= from).length + 1, "nothing after that is missing, nothing before it is among them");
});

test("a crowd in the newest ledgers is read too, and one ledger with too many is told", async () => {
  const late = Array.from({ length: 12_000 }, (_, i) => 24_000 + Math.floor(i / 12));
  const { events, older, since } = await readEvents(crowded(late).server, []);
  assert.deepEqual([events.length, older.length, since], [12_000, 0, new Date(1_000_000).toISOString()]);

  const full = await readEvents(crowded([2_000, ...Array(10_001).fill(23_000), 23_001]).server, []);
  assert.deepEqual(full.events.map(({ ledger }) => ledger), [23_001]);
  assert.equal(Date.parse(full.since), (1000 + 22_001 * 6) * 1000);

  const end = await readEvents(crowded(Array.from({ length: 900_000 }, (_, i) => 24_990 + (i % 11))).server, []);
  assert.ok(Date.parse(end.since) <= 145_000_000, "not in the future");
  assert.deepEqual([end.events.length, end.older.length > 0], [0, true], "the newest ledger was cut off too");

  const unnamed = await readEvents(crowded([...Array(10_001).fill(23_000), 23_001], { latestLedgerCloseTime: null }).server, []);
  assert.ok(Date.parse(unnamed.since) > 1_000_000 && Date.parse(unnamed.since) < Date.now(), "a server that does not name the time of its last ledger");
});

test("changes are listed newest first, and one that was taken back is marked", async () => {
  const { changes } = await readHistory(serverWith([[update("a", "b", "t1"), other], [update("b", "a", "t2")], [update("a", "c", "t3")]]), "C1");
  assert.deepEqual(changes.map(({ at, before, after, undone }) => [at, before[0], after[0], undone]), [
    ["t3", "a", "c", false],
    ["t2", "b", "a", false],
    ["t1", "a", "b", true],
  ]);
});

test("code that cannot replace itself is recognised in real contracts", async () => {
  assert.equal(await canReplaceItself(await wasm("demo_till")), true);
  assert.equal(await canReplaceItself(await wasm("demo_till_swapped")), false);
  assert.equal(await canReplaceItself(await wasm("tripwire")), false);
  // The smallest code that imports one function: CAP-85 has another call for replacing, "l.j".
  const importing = (name) => Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 7, 1, 1, 108, 1, name.charCodeAt(0), 0, 0]);
  assert.deepEqual(await Promise.all(["6", "j", "7"].map((name) => canReplaceItself(importing(name)))), [true, true, false]);
});

test("the heaviest signers count first", () => {
  assert.equal(signaturesNeeded([1], 0), 1);
  assert.equal(signaturesNeeded([1, 1, 1], 2), 2);
  assert.equal(signaturesNeeded([0, 1, 5], 5), 1);
  assert.equal(signaturesNeeded([1, 1], 3), null);
  assert.equal(signaturesNeeded([0], 0), null);
});

test("keepers are addresses under a telling name, and a missing account is unknown, not an error", async () => {
  const [admin, buyer] = [Keypair.random().publicKey(), Keypair.random().publicKey()];
  const entry = (name, val) => ({ key: args.list(args.symbol(name)), val });
  const storage = [entry("Admin", args.address(admin)), entry("Buyer", args.address(buyer)), entry("Owner", nativeToScVal(5, { type: "u32" }))];
  assert.deepEqual(namedKeepers(storage), [{ name: "Admin", address: admin }]);
  assert.deepEqual(namedKeepers(undefined), []);

  const server = (account) => ({ getContractInstance: async () => ({ storage }), getLedgerEntry: async () => ({ val: { value: await account() } }) });
  const signers = [{ weight: 1 }, { weight: 1 }];
  const known = await readKeepers(server(async () => ({ thresholds: { value: Uint8Array.of(1, 0, 2, 3) }, signers })), "C1", await wasm("demo_till"));
  assert.deepEqual(known, { replaceable: true, keepers: [{ name: "Admin", address: admin, signatures: 2 }] });
  const gone = async () => { throw new Error("failed to find an entry for key G"); };
  assert.equal((await readKeepers(server(gone), "C1", await wasm("demo_till"))).keepers[0].signatures, null);
  const offline = async () => { throw new Error("Failed to fetch"); };
  await assert.rejects(readKeepers(server(offline), "C1", await wasm("demo_till")), /Failed to fetch/);
});

test("limits are written the way the contract reads them", () => {
  const token = "CCEESXFFYG3J3T44JGITAKMQ34E6MG26TMETP5CLXVGOQYD4K2TUVMRE";
  const parts = xdr.ScVal.fromXDR(args.limits({ token, perPayment: 5n }).toXDR()).map;
  assert.deepEqual((parts.value ?? parts).map(({ key }) => String(key.sym?.value ?? key.sym)), ["per_day", "per_payment", "token", "until"]);
});

test("a change to code without a hash of its own is told, but never as taken back", async () => {
  const reference = args.list(args.symbol("ExternalRef"));
  const change = (before, after, at) => ({ topic: [args.symbol("executable_update"), before, after], ledgerClosedAt: at, txHash: at });
  const { changes } = await readHistory(serverWith([[change(reference, code("a"), "t1"), change(code("a"), reference, "t2")]]), "C1");
  assert.deepEqual(changes.map(({ at, before, undone }) => [at, before?.[0] ?? null, undone]), [["t2", "a", false], ["t1", null, false]]);
});

test("nobody waits any more: it stops asking", async () => {
  const server = serverWith([]);
  assert.equal(await readHistory(server, "C1", () => true), null);
  assert.deepEqual(server.asked, []);
});
