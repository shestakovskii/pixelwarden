import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import { readAllowed, readOpen } from "../src/found.js";
import { args } from "../src/network.js";
import { Payer, XLM } from "../src/payer.js";
import { CODES, FakeNetwork, TRIPWIRE } from "../testing/fake-network.js";

const network = { horizon: "https://horizon.example", patience: 1000 };
const keys = Keypair.random();
const me = keys.publicKey();
const at = (n) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const event = (contractId, name, ...rest) => ({ contractId: { toString: () => contractId }, topic: [args.symbol(name), args.address(me), ...rest] });
const call = (contractId, method, ...params) => ({
  type: "invoke_host_function",
  function: "HostFunctionTypeHostFunctionTypeInvokeContract",
  source_account: me,
  created_at: "2026-12-30T10:00:00Z",
  parameters: [args.address(contractId), args.symbol(method), ...params].map((value) => ({ value: value.toXDR("base64") })).map((one, i) => (i ? one : { type: "Address", ...one })),
});
const horizon = (records, status = 200) => async () => ({ ok: status === 200, status, json: async () => ({ _embedded: { records } }) });

/** A server that remembers these events, all in its last window. */
function remembering(events) {
  const asked = [];
  const server = {
    getHealth: async () => ({ oldestLedger: 1000, latestLedger: 21_500, oldestLedgerCloseTime: "1798058098" }),
    getEvents: async (question) => (asked.push(question), { events: question.startLedger > 20_000 ? events : [] }),
  };
  return { server, asked };
}

test("approvals and allowances are found in events and in operations, each once, the latest first", async () => {
  const { server, asked } = remembering([
    event(TRIPWIRE, "approved", args.address(at(1))),
    event(XLM, "approve", args.address(at(1)), nativeToScVal("native")),
    event(TRIPWIRE, "approved", args.address(at(2))),
  ]);
  const old = [
    call(TRIPWIRE, "approve", args.address(me), args.address(at(1)), args.bytes(new Uint8Array(32))),
    call(TRIPWIRE, "approve", args.address(me), args.address(at(3)), args.bytes(new Uint8Array(32))),
    call(XLM, "approve", args.address(me), args.address(at(4)), args.i128(1n), args.u32(5)),
    call(XLM, "transfer", args.address(me), args.address(at(5)), args.i128(1n)),
    call(XLM, "approve", args.address(at(9)), args.address(at(6)), args.i128(1n), args.u32(5)), // for somebody else
    call(at(7), "approve"),
  ];
  const found = await readAllowed({ server }, network, TRIPWIRE, me, { fetcher: horizon(old) });
  assert.deepEqual(found, {
    since: "2026-12-23T20:34:58.000Z",
    approved: [at(2), at(1), at(3)],
    pairs: [{ token: XLM, spender: at(1) }, { token: XLM, spender: at(4) }],
  });
  assert.equal(asked.length, 3);
  for (const { filters } of asked) {
    assert.deepEqual(filters.map(({ contractIds }) => contractIds), [undefined, [TRIPWIRE]], "any coin, but only our contract");
    for (const { topics } of filters) assert.equal(scValToNative(args.address(me)), me, topics[0][1]);
  }
});

test("a new account has no operations, a silent server is an error, and nobody waits for an old question", async () => {
  const { server } = remembering([]);
  const ask = (fetcher, isStale) => readAllowed({ server }, network, TRIPWIRE, me, { fetcher, isStale });
  assert.deepEqual((await ask(horizon([], 404))).pairs, []);
  await assert.rejects(ask(horizon([], 500)), /Horizon answered 500/);
  assert.equal(await ask(horizon([]), () => true), null);
});

test("only what is open is listed, and coins with code of their own cannot crowd it out", async () => {
  const net = new FakeNetwork();
  const payer = new Payer(net, TRIPWIRE, keys);
  await net.fund(me);
  net.server.getContractData = async () => ({ val: { value: { val: nativeToScVal({ amount: 7n, live_until_ledger: 99 }, { type: { live_until_ledger: ["symbol", "u32"] } }) } } });
  await payer.allow(XLM, at(1), 7n, 99);
  await payer.allow(XLM, at(2), 7n, 99);
  await payer.allow(XLM, at(2), 0n);
  net.code.set(at(50), CODES.a);
  const noise = Array.from({ length: 60 }, (_, i) => ({ token: at(50), spender: at(100 + i) }));
  const pairs = [...noise, { token: at(51), spender: at(1) }, { token: XLM, spender: at(1) }, { token: XLM, spender: at(2) }];
  const { open, foreign, more } = await readOpen(net, payer, pairs);
  assert.deepEqual(open, [{ token: XLM, symbol: "XLM", decimals: 7, spender: at(1), amount: 7n, until: 99 }]);
  assert.deepEqual([foreign, more], [2, 0]);
});

test("an end that cannot be read is not made up", async () => {
  const net = new FakeNetwork();
  const payer = new Payer(net, TRIPWIRE, keys);
  await payer.allow(XLM, at(1), 7n, 99);
  net.server.getContractData = async () => { throw new Error("Contract data not found"); };
  assert.equal((await readOpen(net, payer, [{ token: XLM, spender: at(1) }])).open[0].until, null);
});

test("a coin with code of its own gets no signature", async () => {
  const net = new FakeNetwork();
  net.code.set(at(50), CODES.a);
  let signed = 0;
  net.send = async () => signed++;
  await assert.rejects(new Payer(net, TRIPWIRE, keys).allow(at(50), at(1), 0n), /code of its own/);
  assert.equal(signed, 0);
});

test("an approval can be taken back", async () => {
  const net = new FakeNetwork();
  const payer = new Payer(net, TRIPWIRE, keys);
  net.code.set(at(1), CODES.a);
  await payer.approve(at(1), CODES.a);
  assert.equal((await payer.revoke(at(1))).ok, true);
  assert.equal((await payer.look(at(1))).status, "NotApproved");
  assert.deepEqual(await payer.revoke(at(1)), { ok: false, reason: "NotApproved", tx: null });
});
