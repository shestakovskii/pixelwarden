import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, UnsureError, args } from "../src/network.js";
import { Payer, XLM } from "../src/payer.js";
import { parseAmount } from "../src/terms.js";
import { TRICK_NAMES, Trial, createShops } from "../src/trial.js";
import { FakeNetwork, TRIPWIRE } from "../testing/fake-network.js";

const UNITS = 10_000_000n;

async function begin() {
  const network = new FakeNetwork();
  const signer = Keypair.random();
  await network.fund(signer.publicKey());
  const payer = new Payer(network, TRIPWIRE, signer);
  return { network, payer, trial: new Trial({ payer, openShop: createShops(network, { reviewedWasm: "a", replacementWasm: "b" }) }) };
}
async function stepsOf(trial, name) {
  const steps = [];
  for await (const step of trial.play(name)) steps.push(step);
  return steps;
}

const PROMISED = {
  swap: ["swapped", "refused CodeChanged"],
  early: ["signed", "swapped", "refusedLate CodeChanged tx"],
  bait: ["looked", "swapped", "refusedApproval UnexpectedCode"],
  tooMuch: ["refusedLarge OverPaymentLimit"],
  drip: ["drop1", "drop2", "refusedDrop OverDayLimit"],
  otherToken: ["refusedToken OtherToken"],
  plain: ["swapped", "plain", "swept"],
};

test("every trick ends as promised, whatever was played before", async () => {
  assert.deepEqual(TRICK_NAMES.toSorted(), Object.keys(PROMISED).sort());
  const { trial, network } = await begin();
  const kept = [];
  for (const name of [...TRICK_NAMES, ...TRICK_NAMES.toReversed()]) {
    network.spent = 0n; // one shop at a time has limits here, a new one begins with nothing spent
    const steps = await stepsOf(trial, name);
    const told = steps.map(({ id, reason, tx }) => (reason ? `${id} ${reason}${tx ? " tx" : ""}` : id));
    assert.deepEqual(told.filter((id) => !["opened", "limited", "approved"].includes(id)), PROMISED[name], name);
    if (name === "plain") kept.push(await network.read(XLM, "balance", args.address(trial.shop.address)));
  }
  assert.deepEqual(kept, [0n, 0n]);
});

test("a second trick on the same shop needs no new shop and no new approval", async () => {
  const { trial } = await begin();
  await stepsOf(trial, "tooMuch");
  assert.deepEqual((await stepsOf(trial, "otherToken")).map(({ id }) => id), ["refusedToken"]);
});

test("the visitor's own attack: within the limits it arrives, over them or after a swap it does not", async () => {
  const { trial, network } = await begin();
  const last = async (amount, options) => {
    const steps = [];
    for await (const step of trial.attack(amount, options)) steps.push(step);
    return steps.at(-1);
  };
  const { id, amount } = await last(4n * UNITS);
  assert.deepEqual([id, amount], ["arrived", 4n * UNITS]);
  assert.deepEqual(await last(100n * UNITS), { id: "refusedOwn", tx: null, reason: "OverPaymentLimit", amount: 100n * UNITS, kept: 100n * UNITS });
  assert.equal((await last(5n * UNITS)).reason, "OverDayLimit");
  assert.equal((await last(UNITS, { swap: true })).reason, "CodeChanged");
  assert.equal(await network.read(XLM, "balance", args.address(trial.shop.address)), 4n * UNITS);
  assert.equal((await last(20_000n * UNITS)).kept, 9_996n * UNITS, "nobody keeps more than they have");
});

test("limits that were changed meanwhile do not turn a trick into a payment", async () => {
  const { trial, payer } = await begin();
  await stepsOf(trial, "tooMuch");
  await payer.setLimits(trial.shop.address, { perPayment: 100n * UNITS, perDay: null });
  assert.deepEqual((await stepsOf(trial, "tooMuch")).map(({ id }) => id), ["limited", "refusedLarge"]);
  await payer.setLimits(trial.shop.address, null);
  assert.deepEqual((await stepsOf(trial, "otherToken")).map(({ id }) => id), ["limited", "refusedToken"]);
});

test("a refusal that moved money is an error, not a success", async () => {
  const { trial, network } = await begin();
  network.leaks = true;
  await assert.rejects(stepsOf(trial, "early"), /money moved/);
});

test("too little money is not mistaken for another token", async () => {
  const { payer, trial } = await begin();
  await stepsOf(trial, "swap");
  const { address, wasmHash } = await trial.openShop();
  assert.equal((await payer.pay(address, UNITS)).reason, "NotApproved");
  assert.equal((await payer.approve(address, wasmHash)).ok, true);
  assert.equal((await payer.pay(address, 20_000n * UNITS)).reason, "NotEnough");
  await payer.setLimits(address, { perPayment: 30_000n * UNITS, perDay: null });
  assert.equal((await payer.pay(address, 20_000n * UNITS)).reason, "NotEnough", "with limits in the same coin too");
  assert.equal((await payer.pay(address, UNITS)).ok, true);
});

test("a payment that is on the ledger is not called failed when the balance cannot be read after it", async () => {
  const { trial, payer } = await begin();
  await stepsOf(trial, "tooMuch");
  const { pay, balance } = payer;
  payer.pay = async (...params) => {
    const outcome = await pay.apply(payer, params);
    payer.balance = async () => { throw new Error("Failed to fetch"); };
    return outcome;
  };
  const last = async () => { for await (const step of trial.attack(UNITS)) step; };
  await assert.rejects(last(), (error) => error instanceof UnsureError && /^tx/.test(error.tx));
  payer.balance = async () => { throw new Error("Failed to fetch"); };
  await assert.rejects(last(), /Failed to fetch/, "before anything was sent it is a plain failure");
  payer.balance = balance;
});

test("a shop owner who could not be made is made anew", async () => {
  const network = new FakeNetwork();
  const { fund } = network;
  network.fund = async () => {
    network.fund = fund;
    throw new Error("the faucet is crowded");
  };
  const open = createShops(network, { reviewedWasm: "a", replacementWasm: "b" });
  await assert.rejects(open(), /crowded/);
  assert.equal((await open()).isSwapped, false);
});

test("an amount is read exactly or not at all", () => {
  assert.equal(parseAmount("5", 7), 5n * UNITS);
  assert.equal(parseAmount(" 0.0000001 ", 7), 1n);
  assert.equal(parseAmount("1,5", 7), 15_000_000n);
  assert.equal(parseAmount("0,125", 7), 1_250_000n);
  assert.equal(parseAmount("0", 7), 0n);
  for (const bad of ["", ".5", "-1", "1e3", "1.", "0.00000001", "5 XLM", "1 000", "1,000", "10,000"]) assert.equal(parseAmount(bad, 7), null, bad);
});

test("what a wallet gives back is sent only if it is the same transaction, signed", async () => {
  const [mine, other] = [Keypair.random(), Keypair.random()];
  const testnet = new Testnet();
  testnet.server = {
    getLedgerEntry: async () => ({ val: { value: { seqNum: 1n } } }),
    prepareTransaction: async (tx) => tx,
  };
  const payment = (to) => Operation.payment({ destination: to, asset: Asset.native(), amount: "1" });
  const read = (xdr) => TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
  const wallet = (change) => ({
    address: mine.publicKey(),
    async signTransaction(xdr) {
      const tx = change(read(xdr));
      return tx.toXDR();
    },
  });
  const sign = (change) => testnet.sign(wallet(change), payment(other.publicKey()));
  const signed = (tx) => (tx.sign(mine), tx);

  assert.equal((await sign(signed)).signatures.length, 1);
  await assert.rejects(sign((tx) => tx), /no signature/);
  await assert.rejects(
    sign(() => {
      const account = new Account(mine.publicKey(), "1");
      const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: TESTNET.passphrase }).addOperation(payment(mine.publicKey())).setTimeout(60).build();
      return signed(tx);
    }),
    /another transaction/,
  );
});
