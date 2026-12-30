import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, UnsureError } from "../src/network.js";
import { WalletError, connect } from "../web/ui/wallet/own-wallet.js";
import { Session } from "../web/ui/wallet/session.js";
import { createSigning } from "../web/ui/wallet/signing.js";
import { tell, trouble } from "../web/ui/wallet/words.js";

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
  assert.equal(storage.get("pixelwarden.wallet"), undefined);
  assert.equal(begin(storage).recall(), false);
});

test("a wallet that got no money is not kept, and the key of an own wallet is never asked for", async () => {
  const storage = new Storage();
  await assert.rejects(begin(storage, async () => { throw new Error("the faucet is crowded"); }).make(), /crowded/);
  assert.equal(storage.size, 0);

  const session = begin(storage);
  await session.make();
  const key = storage.get("pixelwarden.wallet");
  session.use("albedo", { address: ADDRESS, signTransaction: async () => "" });
  assert.deepEqual(session.history, []);
  session.leave();
  assert.equal(storage.get("pixelwarden.wallet"), key, "letting an own wallet go does not touch the practice wallet");
});

test("a broken or blocked storage does not stop the page", async () => {
  const broken = begin(new Storage([["pixelwarden.wallet", "not a key"], ["pixelwarden.wallet.history", '[1, null, {"did": 5}]']]));
  assert.equal(broken.recall(), false);
  assert.deepEqual(broken.history, []);

  const blocked = new Storage();
  blocked.getItem = blocked.setItem = () => { throw new Error("blocked"); };
  const session = begin(blocked);
  assert.equal(session.recall(), false);
  await session.make();
  assert.equal(session.kind, "practice");
  const none = begin(null);
  assert.equal(none.recall(), false);
  await none.make();
  assert.equal(none.kind, "practice");
});

/** A signed transaction in short, and a server that gives these answers to sendTransaction, one after the other. */
const HASH = "ab".repeat(32);
const TX = { hash: () => new Uint8Array(32).fill(0xab) };
function sending(answers, pollTransaction = async () => ({ status: "SUCCESS" })) {
  const testnet = new Testnet();
  let count = 0;
  const polled = [];
  testnet.server = {
    async sendTransaction() {
      const answer = answers[Math.min(count++, answers.length - 1)];
      if (typeof answer === "string") return { status: answer, hash: HASH };
      throw answer;
    },
    pollTransaction: async (hash) => (polled.push(hash), pollTransaction()),
  };
  return { submit: () => testnet.submit(TX, 1), sent: () => count, polled };
}
const isUnsure = (error) => error instanceof UnsureError && error.tx === HASH;
const unknown = async () => ({ status: "NOT_FOUND" });

test("a payment without an answer is not called a failure", async () => {
  for (const poll of [unknown, async () => { throw new Error("Network Error"); }]) await assert.rejects(sending(["PENDING"], poll).submit(), isUnsure);
});

test("an answer that got lost says nothing: the ledger is asked before anybody pays twice", async () => {
  const lost = [
    new Error("Failed to fetch"),
    new Error("timeout of 20000 ms exceeded"),
    Object.assign(new Error("status code 502"), { response: { status: 502 } }),
    Object.assign(new Error("status code 503"), { response: { status: 503 } }),
    { code: -32603, message: "could not submit" },
  ];
  for (const error of lost) {
    const arrived = sending([error]);
    assert.equal((await arrived.submit()).status, "SUCCESS", error.message);
    assert.deepEqual(arrived.polled, [HASH]);
    await assert.rejects(sending([error], unknown).submit(), isUnsure, error.message);
  }
  // It went through the first time, so the second time its number is used up.
  assert.equal((await sending([lost[0], "ERROR"]).submit()).status, "SUCCESS");
});

test("a server that is busy or says no has not taken the payment", async () => {
  const again = sending(["TRY_AGAIN_LATER", "TRY_AGAIN_LATER", "PENDING"]);
  assert.equal((await again.submit()).status, "SUCCESS");
  assert.equal(again.sent(), 3);
  assert.equal((await sending(["DUPLICATE"]).submit()).status, "SUCCESS");
  for (const [answer, words] of [["ERROR", /not accepted: ERROR/], ["TRY_AGAIN_LATER", /not accepted/], [{ code: -32004, message: "busy" }, /busy/], [{ code: -32602, message: "invalid" }, /invalid/]]) {
    const refused = sending([answer]);
    await assert.rejects(refused.submit(), (error) => words.test(error.message) && !(error instanceof UnsureError));
    assert.deepEqual(refused.polled, []);
  }
});

test("the page tells whoever got no answer to look first, and links the transaction", () => {
  assert.deepEqual(trouble(new UnsureError(HASH)), ["wallet.unsure"]);
  assert.deepEqual(trouble(new WalletError("wallet.declined")), ["wallet.declined"]);
  assert.deepEqual(trouble(new Error("Failed to fetch")), ["error.network"]);
  Object.assign(globalThis, fakePage());
  try {
    const note = document.createElement();
    tell(note, ["wallet.unsure"], HASH);
    assert.equal(note.children.at(-1).getAttribute("href"), `https://stellar.expert/explorer/testnet/tx/${HASH}`);
  } finally {
    delete globalThis.document;
    delete globalThis.window;
  }
});

test("what is not the address of an account is not taken from a wallet", async () => {
  for (const address of ["", undefined, "../../public/asset/x", "CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE"]) {
    await assert.rejects(varial({ requestAccess: { address } }).connect(), /no address/);
    await assert.rejects(albedo({ publicKey: async () => ({ pubkey: address }) }).connect(), /no address/);
  }
});

test("one lost answer while waiting does not hide what became of the payment", async () => {
  let asked = 0;
  const failed = sending(["PENDING"], async () => { if (!asked++) throw new Error("Failed to fetch"); return { status: "FAILED" }; });
  assert.equal((await failed.submit()).status, "FAILED");
});

test("an older question about the balance does not overwrite a later one", async () => {
  const session = begin(new Storage());
  await session.make();
  const open = [];
  session.testnet.server = { getLedgerEntry: () => new Promise((resolve) => open.push((balance) => resolve({ val: { value: { balance } } }))) };
  const both = [session.refresh(), session.refresh()];
  open[1](5n);
  open[0](10n);
  await Promise.all(both);
  assert.equal(session.balance, 5n);
});

/** As much of a page as the bar for signatures needs. */
function fakePage() {
  class Node extends EventTarget {
    children = [];
    hidden = false;
    textContent = "";
    #attributes = {};
    setAttribute = (name, value) => (this.#attributes[name] = value);
    getAttribute = (name) => this.#attributes[name] ?? null;
    append = (...nodes) => this.children.push(...nodes);
    replaceChildren = (...nodes) => (this.children = nodes);
    contains = () => false;
    querySelectorAll = () => [];
    focus() {}
    click = () => this.dispatchEvent(new Event("click"));
  }
  const body = new Node();
  return { document: { body, createElement: () => new Node() }, window: new EventTarget() };
}

test("a signature that comes after Cancel is not used, and a new question ends the old one", async () => {
  Object.assign(globalThis, fakePage());
  try {
    const press = createSigning();
    const bar = () => document.body.children[0].children;
    let sign;
    const signature = press(() => new Promise((resolve) => (sign = resolve)), { isPressed: true });
    bar()[2].click(); // "Cancel"
    const first = press(async () => "one");
    sign("signed");
    await assert.rejects(signature, says("wallet.cancelled"));
    assert.equal(document.body.children[0].hidden, false, "the late signature does not close the next question");

    const second = press(async () => "two");
    await assert.rejects(first, says("wallet.cancelled"));
    bar()[1].click(); // "Open the wallet"
    assert.equal(await second, "two");
  } finally {
    delete globalThis.document;
    delete globalThis.window;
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
