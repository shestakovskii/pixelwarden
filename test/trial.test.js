import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Address, Asset, Keypair, Operation, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, args, fromHex, toHex } from "../src/network.js";
import { Payer, XLM } from "../src/payer.js";
import { parseAmount } from "../src/terms.js";
import { TRICK_NAMES, Trial, createShops } from "../src/trial.js";

const TRIPWIRE = "CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE";
const UNITS = 10_000_000n;
const CODES = { a: "aa".repeat(32), b: "bb".repeat(32) };

/** What a call names and carries, read back from the operation as the network would. */
function parse(operation) {
  const { contractAddress, functionName, args: params } = operation.body.value.hostFunction.value;
  return { contract: Address.fromScAddress(contractAddress).toString(), method: functionName.toString(), params: params.map(scValToNative) };
}

/** The deployed contract in short, with the order of its checks from contracts/tripwire/src/lib.rs, and a few shops. */
class FakeNetwork {
  code = new Map();
  balances = new Map();
  approvals = new Map();
  limits = new Map();
  spent = 0n;
  leaks = false; // a network where a refused payment moves money all the same
  #count = 0;

  server = { getContractInstance: async (id) => ({ executable: { type: "contractExecutableWasm", wasmHash: { value: fromHex(this.code.get(id)) } } }) };
  fund = async (address) => this.balances.set(address, 10_000n * UNITS);
  uploadWasm = async (_, wasm) => ({ wasmHash: fromHex(CODES[wasm]) });
  async deploy(_, wasmHash) {
    const contractId = Address.contract(new Uint8Array(32).fill(++this.#count)).toString();
    this.code.set(contractId, toHex(wasmHash));
    return { hash: `deploy${this.#count}`, contractId };
  }

  #move(from, to, amount) {
    if ((this.balances.get(from) ?? 0n) < amount) return "OtherToken"; // the token's own error 10
    this.balances.set(from, this.balances.get(from) - amount);
    this.balances.set(to, (this.balances.get(to) ?? 0n) + amount);
    return null;
  }

  /** The name of the error, or null; without write nothing changes. */
  #run({ contract, method, params }, write) {
    if (contract === XLM) return write ? this.#move(...params) : null;
    if (method === "upgrade") return write && this.code.set(contract, toHex(params[0])), null;
    if (method === "sweep") return write && this.balances.set(contract, 0n), null;
    const [, first, second, amount] = params;
    if (method === "approve") {
      if (this.code.get(first) !== toHex(second)) return "UnexpectedCode";
      if (write) this.approvals.set(first, toHex(second));
      return null;
    }
    if (method === "set_limits") return write && this.limits.set(first, second), null;
    assert.equal(method, "guarded_transfer");
    const limits = this.limits.get(second);
    if (!this.approvals.has(second)) return "NotApproved";
    if (this.approvals.get(second) !== this.code.get(second)) return this.leaks && this.#move(params[0], second, amount), "CodeChanged";
    if (limits && limits.token !== first) return "OtherToken";
    if (limits?.per_payment && amount > limits.per_payment) return "OverPaymentLimit";
    if (limits?.per_day && this.spent + amount > limits.per_day) return "OverDayLimit";
    if (!write) return (this.balances.get(params[0]) ?? 0n) < amount ? "OtherToken" : null;
    if (limits) this.spent += amount;
    return this.#move(params[0], second, amount);
  }

  async sign(_, operation) {
    const call = parse(operation);
    const error = this.#run(call, false);
    if (error) throw new Error(`HostError: Error(Contract, #${NUMBERS[error]})`);
    return call;
  }
  async submit(call) {
    const error = this.#run(call, true);
    const topics = [{ type: "scvError", error: { type: "sceContract", contractCode: NUMBERS[error] } }];
    const result = error ? { diagnosticEventsXdr: [{ event: { body: { v0: { topics } } } }] } : {};
    return { hash: `tx${++this.#count}`, status: error ? "FAILED" : "SUCCESS", result };
  }
  send = async (signer, operation) => this.submit(await this.sign(signer, operation));

  async read(contract, method, ...params) {
    const [first, second] = params.map(scValToNative);
    if (method === "balance") return this.balances.get(first) ?? 0n;
    if (method === "terms") return [this.limits.get(second), this.limits.has(second) ? this.spent : 0n, undefined];
    const approved = this.approvals.get(second);
    return { status: [!approved ? "NotApproved" : approved === this.code.get(second) ? "Unchanged" : "Changed"] };
  }
}
const NUMBERS = { NotApproved: 1, CodeChanged: 2, UnexpectedCode: 4, OverPaymentLimit: 8, OverDayLimit: 9, OtherToken: 10 };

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
  assert.equal((await payer.pay(address, UNITS)).ok, true);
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
  assert.equal(parseAmount("0", 7), 0n);
  for (const bad of ["", ".5", "-1", "1e3", "1.", "0.00000001", "5 XLM", "1 000"]) assert.equal(parseAmount(bad, 7), null, bad);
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
