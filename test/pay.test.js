import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { PAID, REFUSED, readOptions, runPay } from "../src/pay-command.js";
import { Payer, XLM, changedLimits } from "../src/payer.js";
import { createShops } from "../src/trial.js";
import { makeWallet, readWallet } from "../src/wallet-file.js";
import { FakeNetwork, TRIPWIRE } from "../testing/fake-network.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url));
const words = JSON.parse(await read("web/ui/i18n/locales/en.json"));
const UNITS = 10_000_000n;

async function begin() {
  const network = new FakeNetwork({ wasm: await read("wasm/demo_till.wasm") });
  const signer = Keypair.random();
  await network.fund(signer.publicKey());
  const payer = new Payer(network, TRIPWIRE, signer);
  const shop = await createShops(network, { reviewedWasm: "a", replacementWasm: "b" })();
  const said = [];
  const pay = (options) => {
    said.length = 0;
    return runPay({ payer, words, say: (line) => said.push(line), link: (tx) => `link ${tx}` }, readOptions({ contract: shop.address, ...options }));
  };
  return { network, payer, shop, pay, said, received: () => payer.balance(shop.address) };
}

test("nothing is paid before the whole hash was approved, and again after a swap", async () => {
  const { shop, pay, said, received } = await begin();
  assert.equal(await pay({ amount: "5" }), REFUSED);
  assert.match(said.join("\n"), new RegExp(`REFUSED: NotApproved[^]*npm run pay -- ${shop.address} 5 --approve ${"aa".repeat(32)}`));
  assert.equal(await pay({ amount: "5", approve: "bb".repeat(32) }), REFUSED);
  assert.match(said.join("\n"), /UnexpectedCode/);
  assert.equal(await received(), 0n);
  assert.equal(await pay({ amount: "5", approve: "AA".repeat(32) }), PAID);
  assert.equal(await received(), 5n * UNITS);

  await shop.swap();
  assert.equal(await pay({ amount: "5" }), REFUSED);
  assert.match(said.join("\n"), /REFUSED: CodeChanged/);
  assert.doesNotMatch(said.join("\n"), /--approve/); // no ready command for code that was swapped
  assert.equal(await received(), 5n * UNITS);
});

test("limits: one can be changed without losing the other, and removed", async () => {
  const { payer, shop, pay, said } = await begin();
  await pay({ approve: "aa".repeat(32), perPayment: "5", perDay: "8" });
  await pay({ perDay: "20" });
  assert.match(said.join("\n"), /Limits set: 5 XLM in one payment, 20 XLM in one day/);
  assert.equal(await pay({ amount: "6" }), REFUSED);
  assert.match(said.join("\n"), /OverPaymentLimit/);
  await pay({ noLimits: true });
  assert.equal((await payer.terms(shop.address)).limits, null);
  assert.equal(await pay({ amount: "6" }), PAID);
});

test("a wrong option is told before anything is done", () => {
  for (const wrong of [{ amount: "0" }, { amount: "five" }, { approve: "aa" }, { perDay: "-1" }, { perDay: "5", noLimits: true }]) {
    assert.throws(() => readOptions({ contract: "C", ...wrong }), undefined, JSON.stringify(wrong));
  }
});

test("the key lies in .env, beside what was there, and an error does not repeat it", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "pixelwarden-")), ".env");
  assert.equal(await readWallet(path), null);
  await writeFile(path, "OTHER=1");
  await assert.rejects(makeWallet({ fund: async () => { throw new Error("crowded"); } }, path), /crowded/);
  assert.equal(await readWallet(path), null);
  const made = await makeWallet({ fund: async () => {} }, path);
  assert.equal((await readWallet(path)).publicKey(), made.publicKey());
  assert.match(await readFile(path, "utf8"), /^OTHER=1$/m);
  await writeFile(path, "PIXELWARDEN_TEST_KEY=SNOTAKEY");
  await assert.rejects(readWallet(path), (error) => !error.message.includes("SNOTAKEY"));
});

test("limits come before the approval, and limits in another coin are not replaced", async () => {
  const { network, payer, shop, pay, said } = await begin();
  await pay({ approve: "aa".repeat(32), perDay: "8" });
  const [limits, approved] = ["Limits set", "Approved"].map((what) => said.findIndex((line) => line.includes(what)));
  assert.ok(limits >= 0 && limits < approved);

  const other = await createShops(network, { reviewedWasm: "a", replacementWasm: "b" })();
  network.limits.set(other.address, { token: shop.address, per_day: 1n });
  await assert.rejects(pay({ contract: other.address, approve: "aa".repeat(32), perDay: "8" }), /another coin/);
  assert.equal((await payer.look(other.address)).status, "NotApproved", "nothing was approved without the limits");
  assert.equal(network.limits.get(other.address).token, shop.address);

  assert.equal(await pay({ approve: "bb".repeat(32), perDay: "100" }), REFUSED);
  assert.equal((await payer.terms(shop.address)).limits.per_day, 8n * UNITS, "a wrong hash does not change the limits");
});

test("a limit that is not named stays, and so does the last day", () => {
  const before = { token: "T", per_payment: 5n, per_day: 8n, until: 9n };
  assert.deepEqual(changedLimits(before, { perPayment: 3n, perDay: null }), { perPayment: 3n, perDay: 8n, until: 9n });
  assert.deepEqual(changedLimits(before, { perPayment: null, perDay: 20n }), { perPayment: 5n, perDay: 20n, until: 9n });
  assert.deepEqual(changedLimits(null, { perPayment: 3n, perDay: null }), { perPayment: 3n, perDay: null, until: null });
});

test("an end time that has passed does not stand in the way of new limits, and that is said", async () => {
  const over = { token: XLM, per_payment: 5n * UNITS, per_day: 8n * UNITS, until: 9n };
  const { network, payer, shop, pay, said } = await begin();
  network.limits.set(shop.address, over);
  assert.equal(await pay({ perPayment: "3" }), PAID);
  const { per_payment, per_day, until } = network.limits.get(shop.address);
  assert.deepEqual([per_payment, per_day, until ?? null], [3n * UNITS, 8n * UNITS, null]);
  assert.match(said.join("\n"), /end time had passed/);

  const ahead = BigInt(Math.floor(Date.now() / 1000)) + 3600n;
  network.limits.set(shop.address, { ...over, until: ahead });
  assert.equal((await payer.changeLimits(shop.address, network.limits.get(shop.address), { perPayment: 3n, perDay: null })).lostEnd, undefined);
  await pay({ perPayment: "3" });
  assert.equal(network.limits.get(shop.address).until, ahead);
  assert.doesNotMatch(said.join("\n"), /end time/);
});

test("new limits and a payment in one command do not open limits that have come to an end", async () => {
  const over = { token: XLM, per_payment: 5n * UNITS, per_day: 8n * UNITS, until: 9n };
  const { network, shop, pay, said, received } = await begin();
  await pay({ approve: "aa".repeat(32) });
  network.limits.set(shop.address, over);
  assert.equal(await pay({ amount: "1", perDay: "20" }), REFUSED);
  assert.match(said.join("\n"), /REFUSED: Expired/);
  assert.deepEqual(network.limits.get(shop.address), over);
  assert.equal(await received(), 0n);
});

test("whoever does not agree to lose the end time signs nothing", async () => {
  const over = { token: XLM, per_payment: 5n * UNITS, per_day: 8n * UNITS, until: 9n };
  const { network, payer, shop } = await begin();
  network.limits.set(shop.address, over);
  const { ok, reason, tx, endPassed } = await payer.changeLimits(shop.address, over, { perPayment: 3n, perDay: null }, () => false);
  assert.deepEqual([ok, reason, tx, endPassed], [false, "Expired", null, true]);
  assert.deepEqual(network.limits.get(shop.address), over);
});

test("an error of the coin is not told as a refusal of the contract", async () => {
  const { payer, shop } = await begin();
  const answers = (code) => {
    payer.testnet.sign = async () => {
      throw new Error(`HostError: Error(Contract, #${code})`);
    };
  };
  answers(12);
  assert.equal((await payer.pay(shop.address, 1n)).reason, "NotEnough");
  assert.equal((await payer.pay(shop.address, 1n, shop.address)).reason, "TargetFailed");
  assert.equal((await payer.payPlain(shop.address, 1n)).reason, "NotEnough");
  answers(10);
  assert.equal((await payer.payPlain(shop.address, 1n)).reason, "NotEnough");
  answers(2);
  assert.equal((await payer.pay(shop.address, 1n)).reason, "CodeChanged");
  answers(11);
  assert.equal((await payer.pay(shop.address, 1n)).reason, "NextTooEarly");
});

test("limits refused on the ledger are not sent a second time without a word", async () => {
  const { payer, shop } = await begin();
  const sent = [];
  const refused = { ok: false, reason: "InvalidLimits", tx: "aa".repeat(32) };
  payer.setLimits = async (target, limits) => (sent.push(limits), refused);
  const outcome = await payer.changeLimits(shop.address, { until: 9n }, { perPayment: 3n, perDay: null });
  assert.deepEqual(outcome, refused);
  assert.equal(sent.length, 1);
});

test("a coin of the network is refused before anything is sent", async () => {
  const { network, pay, said, received } = await begin();
  const { getContractInstance } = network.server;
  network.server.getContractInstance = async () => ({ executable: { type: "contractExecutableStellarAsset" } });
  assert.equal(await pay({ amount: "5", approve: "aa".repeat(32) }), REFUSED);
  network.server.getContractInstance = getContractInstance;
  assert.match(said.join("\n"), /REFUSED: NotWasmContract/);
  assert.equal(network.approvals.size, 0);
  assert.equal(await received(), 0n);
});

test("a wallet that was made meanwhile in another window is taken, not replaced", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "pixelwarden-")), ".env");
  const other = Keypair.random();
  const made = await makeWallet({ fund: () => writeFile(path, `PIXELWARDEN_TEST_KEY=${other.secret()}`) }, path);
  assert.equal(made.publicKey(), other.publicKey());
  assert.equal((await readWallet(path)).publicKey(), other.publicKey());
});
