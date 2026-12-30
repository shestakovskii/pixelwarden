// A testnet without a network, for the tests: the deployed contract in short, a token and a few shops.
import assert from "node:assert/strict";
import { Address, scValToNative } from "@stellar/stellar-sdk";
import { fromHex, toHex } from "../src/network.js";
import { XLM } from "../src/payer.js";

const UNITS = 10_000_000n;
/** Where the contract lies here. A guarded call to any other address is a mistake of ours. */
export const TRIPWIRE = "CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE";
export const CODES = { a: "aa".repeat(32), b: "bb".repeat(32) };

/** What a call names and carries, read back from the operation as the network would. */
function parse(operation) {
  const { contractAddress, functionName, args: params } = operation.body.value.hostFunction.value;
  return { contract: Address.fromScAddress(contractAddress).toString(), method: functionName.toString(), params: params.map(scValToNative) };
}

/** The deployed contract in short, with the order of its checks from contracts/tripwire/src/lib.rs, and a few shops. */
export class FakeNetwork {
  code = new Map();
  balances = new Map();
  approvals = new Map();
  limits = new Map();
  allowances = new Map(); // by spender, of XLM
  spent = 0n;
  failure = null; // { at, message }: what the server says about one contract instead of an answer
  assets = new Set(); // coins built into the network, besides XLM
  leaks = false; // a network where a refused payment moves money all the same
  #count = 0;

  /** wasm: the file every code hash stands for; only whoever looks into the code needs it. */
  constructor({ wasm = null } = {}) {
    this.server = {
      getContractInstance: async (id) => {
        if (this.failure?.at === id) throw new Error(this.failure.message);
        if (id === XLM || this.assets.has(id)) return { executable: { type: "contractExecutableStellarAsset" }, storage: [] };
        if (!this.code.has(id)) throw new Error("Could not obtain contract instance from server");
        return { executable: { type: "contractExecutableWasm", wasmHash: { value: fromHex(this.code.get(id)) } }, storage: [] };
      },
      getContractWasmByHash: async () => wasm,
      getLedgerEntries: async (...keys) => {
        assert.ok(keys.length <= 200, "the server takes no more keys");
        const known = keys.map((key) => ({ key, id: Address.fromScAddress(key.value.contract).toString() })).filter(({ id }) => id === XLM || this.assets.has(id) || this.code.has(id));
        const type = (id) => (this.code.has(id) ? "contractExecutableWasm" : "contractExecutableStellarAsset");
        return { entries: known.map(({ key, id }) => ({ key, val: { value: { val: { value: { executable: { type: type(id) } } } } } })) };
      },
    };
  }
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
    if (contract === XLM && method === "approve") return write && this.allowances.set(params[1], params[2]), null;
    if (contract === XLM) return write ? this.#move(...params) : null;
    if (method === "upgrade") return write && this.code.set(contract, toHex(params[0])), null;
    if (method === "sweep") return write && this.balances.set(contract, 0n), null;
    assert.equal(contract, TRIPWIRE, method);
    const [, first, second, amount] = params;
    if (method === "approve") {
      if (this.code.get(first) !== toHex(second)) return "UnexpectedCode";
      if (write) this.approvals.set(first, toHex(second));
      return null;
    }
    if (method === "revoke") return this.approvals.has(first) ? (write && this.approvals.delete(first), null) : "NotApproved";
    if (method === "set_limits" && second?.until != null && second.until <= BigInt(Math.floor(Date.now() / 1000))) return "InvalidLimits";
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
    if (method === "allowance") return this.allowances.get(second) ?? 0n;
    if (method === "symbol") return "native";
    if (method === "decimals") return 7;
    assert.equal(contract, TRIPWIRE, method);
    if (method === "terms") return [this.limits.get(second), this.limits.has(second) ? this.spent : 0n, undefined];
    const approved = this.approvals.get(second);
    return { status: [!approved ? "NotApproved" : approved === this.code.get(second) ? "Unchanged" : "Changed"] };
  }
}
const NUMBERS = { NotApproved: 1, CodeChanged: 2, UnexpectedCode: 4, OverPaymentLimit: 8, OverDayLimit: 9, OtherToken: 10, InvalidLimits: 12 };
