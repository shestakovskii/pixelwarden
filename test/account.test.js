import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { readCalled, readChangeable } from "../src/account.js";
import { args, fromHex } from "../src/network.js";
import { readCode } from "../src/passport.js";

const net = { horizon: "https://horizon.example", patience: 1000 };
const me = Keypair.random().publicKey();
const contractAt = (n) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const call = (n, day, from = me) => ({
  type: "invoke_host_function",
  function: "HostFunctionTypeHostFunctionTypeInvokeContract",
  source_account: from,
  created_at: `2026-12-${day}T10:00:00Z`,
  parameters: [{ type: "Address", value: args.address(contractAt(n)).toXDR("base64") }, { type: "Sym", value: "AAAADwAAAARwYWlk" }],
});
const answering = (records) => async () => ({ ok: true, status: 200, json: async () => ({ _embedded: { records } }) });

test("the contracts an account called are counted, the latest first", async () => {
  const asked = [];
  const records = [call(2, 30), { type: "payment", source_account: me }, call(1, 29), call(2, 28)];
  const answer = await readCalled(net, me, (url) => (asked.push(url), answering(records)()));
  assert.deepEqual(asked, [`https://horizon.example/accounts/${me}/operations?order=desc&limit=200`]);
  assert.deepEqual(answer, {
    contracts: [
      { contractId: contractAt(2), count: 2, last: "2026-12-30T10:00:00Z" },
      { contractId: contractAt(1), count: 1, last: "2026-12-29T10:00:00Z" },
    ],
    more: 0,
  });
});

test("what others did with this account is not its own call, and neither is a deployment", async () => {
  const stranger = call(1, 30, Keypair.random().publicKey());
  const deployment = { ...call(2, 30), function: "HostFunctionTypeHostFunctionTypeCreateContract" };
  assert.deepEqual(await readCalled(net, me, answering([stranger, deployment])), { contracts: [], more: 0 });
});

test("eight contracts are listed, and the rest is a number", async () => {
  const { contracts, more } = await readCalled(net, me, answering(Array.from({ length: 11 }, (_, n) => call(n, 30))));
  assert.deepEqual([contracts.length, more], [8, 3]);
});

test("no such account is an answer, and a failing server is an error", async () => {
  assert.equal(await readCalled(net, me, async () => ({ ok: false, status: 404 })), null);
  await assert.rejects(readCalled(net, me, async () => ({ ok: false, status: 500 })), /Horizon answered 500/);
});

test("whether the code behind a contract can change", async () => {
  const running = (name, type = "contractExecutableWasm") => ({
    getContractInstance: async () => ({ executable: { type, wasmHash: { value: fromHex("ab".repeat(32)) } } }),
    getContractWasmByHash: () => readFile(new URL(`../wasm/${name}.wasm`, import.meta.url)),
  });
  assert.equal(await readChangeable(running("demo_till"), "C1"), "yes");
  assert.equal(await readChangeable(running("tripwire"), "C1"), "no");
  assert.equal(await readChangeable(running("", "contractExecutableStellarAsset"), "C1"), "asset");
  // CAP-85: another contract names the code, so "no" would be wrong whatever that code is.
  const reference = { getContractInstance: async () => ({ executable: { type: "contractExecutableExternalRef", externalRef: "R" } }), getExternalRefWasmHash: async (ref) => (assert.equal(ref, "R"), fromHex("cd".repeat(32))) };
  assert.equal(await readChangeable(reference, "C1"), "reference");
  assert.deepEqual(await readCode(reference, "C1"), { kind: "reference", wasmHash: "cd".repeat(32) });
});
