import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { XLM } from "../src/payer.js";
import { leftToday } from "../src/terms.js";
import { CODES, FakeNetwork, TRIPWIRE } from "../testing/fake-network.js";
import { onPage } from "../testing/fake-page.js";
import { createLedgerLine } from "../web/ui/ledger-line.js";
import { createChip, registeredHere } from "../web/ui/wallet/chip.js";
import { Overview, today } from "../web/ui/wallet/overview.js";
import { Session } from "../web/ui/wallet/session.js";

const at = (n) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const soon = () => new Promise((resolve) => setTimeout(resolve, 20));

test("what is left of a day: no limit, a part, nothing, and nothing after the end", () => {
  assert.equal(leftToday(null, 0n), null);
  assert.equal(leftToday({ per_payment: 5n }, 0n), null);
  assert.equal(leftToday({ per_day: 10n }, 3n), 7n);
  assert.equal(leftToday({ per_day: 10n }, 10n), 0n);
  assert.equal(leftToday({ per_day: 10n }, 12n), 0n, "the limit was lowered after the payments");
  assert.equal(leftToday({ per_day: 10n, until: 100n }, 3n, 99), 7n);
  assert.equal(leftToday({ per_day: 10n, until: 100n }, 3n, 100), 0n);
  assert.equal(leftToday({ per_payment: 5n, until: 100n }, 0n, 100), 0n);
});

test("the sum of a day counts only contracts that can be paid", () => {
  const one = (status, perDay, left) => ({ status, perDay, left });
  assert.deepEqual(today([]), { left: 0n, all: 0n, free: 0 });
  assert.deepEqual(
    today([one("Unchanged", 10n, 4n), one("NextAccepted", 5n, 5n), one("Unchanged", null, null), one("Changed", 100n, 100n), one("Unknown", 100n, 100n)]),
    { left: 9n, all: 15n, free: 1 },
  );
  assert.deepEqual(today([one("Unchanged", null, 0n)]), { left: 0n, all: 0n, free: 0 }, "its end has passed: it is not without a limit");
});

/** localStorage in short. */
class Storage extends Map {
  getItem = (name) => this.get(name) ?? null;
  setItem = (name, value) => this.set(name, String(value));
  removeItem = (name) => this.delete(name);
}
const begin = (storage, testnet = new FakeNetwork()) => new Session({ storage, testnet, tripwire: TRIPWIRE });
const CARDS = "pixelwarden.wallet.cards";
const own = () => ({ address: Keypair.random().publicKey(), signTransaction: async () => "" });

test("a registered wallet keeps its name and limits until the next visit, and is forgotten with its key", async () => {
  const storage = new Storage();
  const first = begin(storage);
  assert.equal(first.card, null);
  await first.make();
  assert.equal(first.card, null, "made, but not registered");
  assert.equal(registeredHere(storage), null);
  first.register({ name: "Shop money", perPayment: 50_000_000n, perDay: null });

  const second = begin(storage);
  second.recall();
  assert.deepEqual(second.card, { name: "Shop money", perPayment: 50_000_000n, perDay: null });
  assert.deepEqual(registeredHere(storage), { address: first.payer.address });
  second.leave();
  assert.equal(second.card, null);
  assert.equal(registeredHere(storage), null);
  assert.deepEqual(JSON.parse(storage.get(CARDS)), {}, "nothing of it stays");
});

test("the wallet of the visitor is known again, but not shown on the main page", () => {
  const storage = new Storage();
  const signer = own();
  const session = begin(storage);
  session.use("varial", signer);
  session.register({ name: "Mine", perPayment: null, perDay: 7n });
  assert.equal(registeredHere(storage), null);
  session.leave();
  session.use("albedo", own());
  assert.equal(session.card, null, "another account is not registered");
  const later = begin(storage);
  later.use("varial", signer);
  assert.deepEqual(later.card, { name: "Mine", perPayment: null, perDay: 7n });
});

test("a card that somebody has broken is no card, or one without limits, and can be written anew", () => {
  const signer = own();
  const reading = (text) => {
    const storage = new Storage([[CARDS, text]]);
    const session = Object.assign(begin(storage), { storage });
    session.use("varial", signer);
    return session;
  };
  for (const text of ["", "{", "null", "5", '"text"', "[]", "{}", JSON.stringify({ [signer.address]: null }), JSON.stringify({ [signer.address]: { name: 5 } })]) {
    const session = reading(text);
    assert.equal(session.card, null, text);
    session.register({ name: "New", perPayment: null, perDay: null });
    const later = begin(session.storage);
    later.use("varial", signer);
    assert.equal(later.card?.name, "New", text);
  }
  for (const amount of ["-5", "0", "1.5", "1e9", "", "9".repeat(40), {}, true]) {
    const { card } = reading(JSON.stringify({ [signer.address]: { name: "Mine", perPayment: amount, perDay: "8" } }));
    assert.deepEqual(card, { name: "Mine", perPayment: null, perDay: 8n }, String(amount));
  }
});

test("the main page shows only an address, and does not stop without a storage", () => {
  const address = Keypair.random().publicKey();
  const stored = (text) => registeredHere(new Storage([["pixelwarden.wallet.address", text]]));
  assert.deepEqual(stored(address), { address });
  for (const text of ["", "null", `${address}A`, "<b>G</b>", at(1)]) assert.equal(stored(text), null, text);
  assert.equal(registeredHere(null), null);
  assert.equal(registeredHere({ getItem: () => { throw new Error("blocked"); } }), null);
});

test("the button in the header: Wallet, then whose it is and what it holds", () =>
  onPage(() => {
    const node = document.createElement();
    let wallet = null;
    const render = createChip(node, () => wallet);
    assert.equal(node.textContent, "Wallet");
    assert.equal(node.getAttribute("aria-label"), null);
    wallet = { address: `GABC${"D".repeat(48)}WXYZ`, balance: "9,995 XLM" };
    render();
    assert.equal(node.textContent, "GABC…WXYZ · 9,995 XLM");
    assert.equal(node.getAttribute("aria-label"), "Wallet GABC…WXYZ · 9,995 XLM");
    assert.ok(node.classes.has("is-mine"));
    wallet = null;
    render();
    assert.equal(node.textContent, "Wallet");
    assert.equal(node.getAttribute("aria-label"), null);
  }));

test("the ledger number goes only up, says when nobody answers, and asks nobody while it is not seen", (context) =>
  onPage(async (page) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const node = document.createElement();
    const answers = [1000, 999, null, 1002];
    let asked = 0;
    const settle = async () => { for (let i = 0; i < 10; i++) await null; };
    const turn = async () => { context.mock.timers.tick(5000); await settle(); };
    createLedgerLine(node, {
      getLatestLedger: async () => {
        const sequence = answers[asked++];
        if (!sequence) throw new Error("silent");
        return { sequence };
      },
    });
    await settle();
    assert.match(node.textContent, /1,000/);
    assert.equal(node.dataset.state, "live");
    await turn();
    assert.match(node.textContent, /1,000/, "a server that is behind");
    await turn();
    assert.equal(node.dataset.state, "off");
    assert.doesNotMatch(node.textContent, /1,000/);

    page.hidden = true;
    await turn();
    await turn();
    assert.equal(asked, 3);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    await settle();
    assert.equal(asked, 4, "at once, not at the next turn");
    assert.match(node.textContent, /1,002/);

    node.getBoundingClientRect = () => ({ width: 10, height: 10, left: 0, right: 10, top: 900, bottom: 910 });
    await turn();
    assert.equal(asked, 4);
  }));

/** A session with a registered wallet, on a network that remembers no events. */
async function registered({ targets = [] } = {}) {
  const net = new FakeNetwork();
  let searches = 0;
  Object.assign(net.server, {
    getHealth: async () => (searches++, { oldestLedger: 1000, latestLedger: 2000, oldestLedgerCloseTime: "1798058098" }),
    getEvents: async () => ({ events: [] }),
    getLatestLedger: async () => ({ sequence: 2000 }),
    getLedgerEntry: async () => ({ val: { value: { balance: 5n } } }),
    getContractData: async () => { throw new Error("Contract data not found"); },
  });
  const session = begin(new Storage(), net);
  const overview = new Overview(session);
  await session.make();
  for (const n of targets) {
    net.code.set(at(n), CODES.a);
    await session.payer.approve(at(n), CODES.a);
    session.note({ did: "approved", target: at(n), tx: `tx${n}` });
  }
  return { net, session, overview, searches: () => searches };
}
const card = { name: "Mine", perPayment: null, perDay: null };

test("the dashboard: nothing before registering, then the contracts, the changed one first", async (context) => {
  context.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 404 }));
  const { net, session, overview, searches } = await registered({ targets: [1, 2, 3] });
  await soon();
  assert.equal(overview.data, null);
  assert.equal(searches(), 0, "an unregistered wallet is not looked at");

  await session.payer.setLimits(at(3), { perPayment: null, perDay: 30n, until: null });
  net.code.set(at(1), CODES.b);
  session.note({ did: "approved", target: at(4), tx: "tx" }); // was never approved, or no more
  net.code.set(at(4), CODES.a);
  session.register(card);
  await soon();
  assert.equal(overview.state, null);
  assert.deepEqual(overview.data.contracts.map(({ target, status, perDay, left }) => [target, status, perDay, left]), [
    [at(1), "Changed", null, null],
    [at(3), "Unchanged", 30n, 30n],
    [at(2), "Unchanged", null, null],
  ]);
  assert.equal(overview.data.ledger, 2000);

  await session.run((payer) => payer.revoke(at(2)));
  await soon();
  assert.deepEqual(overview.data.contracts.map(({ target }) => target), [at(1), at(3)], "read again after every action");
  assert.equal(searches(), 1, "but the week is searched once");
  await overview.read({ again: true });
  assert.equal(searches(), 2);

  session.leave();
  assert.equal(overview.data, null, "nothing of one wallet is shown for another");
  assert.equal(overview.state, null);
});

test("a right that was given a moment ago is listed once, with the state of its contract, until it is closed", async (context) => {
  context.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 404 }));
  const { net, session, overview } = await registered({ targets: [1] });
  session.register(card);
  await soon();
  assert.deepEqual(overview.data.open, []);
  net.code.set(at(1), CODES.b);
  await session.run(async (payer) => {
    await payer.allow(XLM, at(1), 40n, 9000);
    for (const _ of [1, 2]) overview.know({ token: XLM, spender: at(1) });
  });
  await soon();
  assert.deepEqual(overview.data.open.map(({ spender, amount, status }) => [spender, amount, status]), [[at(1), 40n, "Changed"]]);
  await session.run((payer) => payer.allow(XLM, at(1), 0n));
  await soon();
  assert.deepEqual(overview.data.open, []);
});

test("a contract that cannot be read is said to be unknown, a silent network is said to have failed", async (context) => {
  const horizon = context.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 404 }));
  context.mock.method(console, "warn", () => {});
  const { net, session, overview } = await registered({ targets: [1, 2] });
  net.failure = { at: at(1), message: "broken" };
  session.register(card);
  await soon();
  assert.deepEqual(overview.data.contracts.map(({ status }) => status).sort(), ["Unchanged", "Unknown"]);
  const before = overview.data;
  horizon.mock.mockImplementation(async () => ({ ok: false, status: 500 }));
  await overview.read({ again: true });
  assert.equal(overview.state, "failed");
  assert.equal(overview.data, before, "what was read earlier stays");
});

test("more contracts than are listed are counted", async (context) => {
  context.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 404 }));
  const { session, overview } = await registered({ targets: Array.from({ length: 27 }, (_, i) => i + 1) });
  session.register(card);
  await soon();
  assert.equal(overview.data.contracts.length, 8);
  assert.equal(overview.data.moreContracts, 19);
});
