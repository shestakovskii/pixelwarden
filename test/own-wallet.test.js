import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, UnsureError } from "../src/network.js";
import { WalletError, connect } from "../web/ui/trial/own-wallet.js";
import { Session } from "../web/ui/trial/session.js";

const ADDRESS = Keypair.random().publicKey();
const says = (key) => (error) => error instanceof WalletError && error.key === key;

/** Varial as its library answers: an error is a field of the answer, nothing is thrown. */
function varial(changes = {}) {
  const asked = [];
  const answers = {
    isConnected: { isConnected: true },
    requestAccess: { address: ADDRESS },
    getNetworkDetails: { networkPassphrase: TESTNET.passphrase },
    signTransaction: { signedTxXdr: "signed", signerAddress: ADDRESS },
    ...changes,
  };
  const library = Object.fromEntries(Object.keys(answers).map((name) => [name, async (...params) => (asked.push([name, ...params]), answers[name])]));
  return { asked, answers, connect: () => connect("varial", { libraries: { varial: async () => library } }) };
}
/** Albedo throws, and opens a window, so each signature waits for a press. */
function albedo(changes = {}) {
  const asked = [];
  const library = {
    publicKey: async (params) => (asked.push(["publicKey", params]), { pubkey: ADDRESS }),
    tx: async (params) => (asked.push(["tx", params]), { pubkey: ADDRESS, signed_envelope_xdr: "signed" }),
    ...changes,
  };
  const press = (open) => (asked.push(["press"]), open());
  return { asked, connect: () => connect("albedo", { press, libraries: { albedo: async () => library } }) };
}

test("Varial: connects, and signs for testnet with the account that was connected", async () => {
  const { asked, connect } = varial();
  const signer = await connect();
  assert.equal(signer.address, ADDRESS);
  assert.equal(await signer.signTransaction("xdr"), "signed");
  assert.deepEqual(asked.at(-1), ["signTransaction", "xdr", { networkPassphrase: TESTNET.passphrase, address: ADDRESS }]);
});

test("Varial: not there, said no, another network, a failure of its own", async () => {
  await assert.rejects(varial({ isConnected: { isConnected: false } }).connect(), says("wallet.missing"));
  await assert.rejects(varial({ requestAccess: { address: "", error: { code: -4, message: "no" } } }).connect(), says("wallet.declined"));
  await assert.rejects(varial({ getNetworkDetails: { networkPassphrase: "Public" } }).connect(), says("wallet.network"));
  await assert.rejects(varial({ requestAccess: { error: { code: -1, message: "locked" } } }).connect(), /locked/);
});

test("Varial: nothing is signed after a change of network, and no other account may sign", async () => {
  const switched = varial();
  const signer = await switched.connect();
  switched.answers.getNetworkDetails = { networkPassphrase: "Public" };
  await assert.rejects(signer.signTransaction("xdr"), says("wallet.network"));
  assert.ok(!switched.asked.some(([name]) => name === "signTransaction"));

  const other = await varial({ signTransaction: { signedTxXdr: "signed", signerAddress: Keypair.random().publicKey() } }).connect();
  await assert.rejects(other.signTransaction("xdr"), says("wallet.otherAccount"));
  const declined = await varial({ signTransaction: { error: { code: -4 } } }).connect();
  await assert.rejects(declined.signTransaction("xdr"), says("wallet.declined"));
});

test("Albedo: every signature waits for a press, is for testnet and is not sent by Albedo", async () => {
  const { asked, connect } = albedo();
  const signer = await connect();
  assert.equal(signer.address, ADDRESS);
  assert.equal(await signer.signTransaction("xdr"), "signed");
  assert.deepEqual(asked.map(([name]) => name), ["press", "publicKey", "press", "tx"]);
  assert.deepEqual(asked.slice(2), [["press"], ["tx", { xdr: "xdr", pubkey: ADDRESS, network: "testnet", submit: false }]]);
});

test("Albedo: said no, and another account", async () => {
  await assert.rejects(albedo({ publicKey: () => Promise.reject({ code: -4, message: "no" }) }).connect(), says("wallet.declined"));
  await assert.rejects(albedo({ publicKey: () => Promise.reject({ error: { code: -4, message: "no" } }) }).connect(), says("wallet.declined"));
  await assert.rejects(albedo({ publicKey: () => Promise.reject({ error: { code: -1, message: "broken" } }) }).connect(), /broken/);
  const signer = await albedo({ tx: async () => ({ pubkey: Keypair.random().publicKey(), signed_envelope_xdr: "signed" }) }).connect();
  await assert.rejects(signer.signTransaction("xdr"), says("wallet.otherAccount"));
});

/** localStorage in short. */
class Storage extends Map {
  getItem = (name) => this.get(name) ?? null;
  setItem = (name, value) => this.set(name, String(value));
  removeItem = (name) => this.delete(name);
}
const begin = (storage, fund = async () => {}) =>
  new Session({ storage, tripwire: "CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE", testnet: { fund, server: {} } });

test("a practice wallet is there again on the next visit, until it is forgotten", async () => {
  const storage = new Storage();
  const first = begin(storage);
  assert.equal(first.recall(), false);
  await first.make();
  first.note({ did: "paid", target: "C", tx: "1" });

  const second = begin(storage);
  assert.equal(second.recall(), true);
  assert.equal(second.payer.address, first.payer.address);
  assert.deepEqual(second.history.map(({ did, tx }) => [did, tx]), [["paid", "1"]]);
  second.leave();
  assert.equal(second.payer, null);
  assert.equal(storage.get("pixelwarden.trial"), undefined);
  assert.equal(begin(storage).recall(), false);
});

test("a wallet that got no money is not kept, and the key of an own wallet is never asked for", async () => {
  const storage = new Storage();
  await assert.rejects(begin(storage, async () => { throw new Error("the faucet is crowded"); }).make(), /crowded/);
  assert.equal(storage.size, 0);

  const session = begin(storage);
  await session.make();
  const key = storage.get("pixelwarden.trial");
  session.use("albedo", { address: ADDRESS, signTransaction: async () => "" });
  assert.deepEqual(session.history, []);
  session.leave();
  assert.equal(storage.get("pixelwarden.trial"), key, "letting an own wallet go does not touch the practice wallet");
});

test("a broken or blocked storage does not stop the page", async () => {
  const broken = begin(new Storage([["pixelwarden.trial", "not a key"], ["pixelwarden.trial.history", '[1, null, {"did": 5}]']]));
  assert.equal(broken.recall(), false);
  assert.deepEqual(broken.history, []);

  const blocked = new Storage();
  blocked.setItem = () => { throw new Error("full"); };
  const session = begin(blocked);
  await session.make();
  assert.equal(session.kind, "practice");
  const none = begin(null);
  assert.equal(none.recall(), false);
  await none.make();
  assert.equal(none.kind, "practice");
});

test("a payment without an answer is not called a failure", async () => {
  const testnet = new Testnet();
  for (const pollTransaction of [async () => ({ status: "NOT_FOUND" }), async () => { throw new Error("Network Error"); }]) {
    testnet.server = { sendTransaction: async () => ({ status: "PENDING", hash: "ab12" }), pollTransaction };
    await assert.rejects(testnet.submit({}), (error) => error instanceof UnsureError && error.tx === "ab12");
  }
});

test("one thing at a time, and the next one may begin after a failure", async () => {
  const session = begin(new Storage());
  await session.make();
  session.refresh = async () => {};
  const running = session.run(() => new Promise((resolve, reject) => setTimeout(reject, 5, new Error("lost"))));
  await assert.rejects(session.run(async () => {}), /still running/);
  await assert.rejects(running, /lost/);
  assert.equal(await session.run(async (payer) => payer.address), session.payer.address);
});
