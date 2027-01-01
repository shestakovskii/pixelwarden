import { Asset, Contract, StrKey, xdr } from "@stellar/stellar-sdk";
import { TESTNET, addressOf, args, failureReason, fromHex, refusalOf } from "./network.js";
import { readCode } from "./passport.js";

/** XLM as a token of the network. */
export const XLM = Asset.native().contractId(TESTNET.passphrase);
export const isContract = (address) => StrKey.isValidContract(address);

/** What the coin itself may answer to a payment: guarded_transfer has none of these errors. */
const OF_THE_COIN = ["TargetFailed", "InvalidLimits", "NoNext", "AllowanceGrew"];

const call = (contractId, method, ...params) => new Contract(contractId).call(method, ...params);

/** New limits over the ones the contract keeps, or null: what is not named (null) stays as it was. Only removing them all takes one away. */
export const changedLimits = (before, { perPayment, perDay }) => ({
  perPayment: perPayment ?? before?.per_payment ?? null,
  perDay: perDay ?? before?.per_day ?? null,
  until: before?.until ?? null,
});

/**
 * What one payer does through PixelWarden: look, approve, set limits, pay. The page, the command and the tool for agents use it.
 * signer: a Keypair, or a wallet, see network.js. Amounts are in the smallest unit, 1 XLM is 10000000n.
 * approve, setLimits and pay give { ok: true, tx } or { ok: false, reason, tx }. A refusal without a tx came before
 * anything was sent and cost no fee. Whatever is not an answer of the contract is thrown.
 */
export class Payer {
  constructor(testnet, tripwire, signer) {
    Object.assign(this, { testnet, tripwire, signer, address: addressOf(signer) });
  }

  #ours(method, ...params) {
    return call(this.tripwire, method, args.address(this.address), ...params);
  }

  /** What the ledger says now. status: "NotApproved", "Unchanged", "Changed" or "NextAccepted". */
  async look(target) {
    const code = await readCode(this.testnet.server, target);
    const { status } = await this.testnet.read(this.tripwire, "check", args.address(this.address), args.address(target));
    return { ...code, status: status[0] };
  }

  /** The limits as the contract keeps them, or null, and what counts against the limit of this day. */
  async terms(target) {
    const [limits, spent] = await this.testnet.read(this.tripwire, "terms", args.address(this.address), args.address(target));
    return { limits: limits ?? null, spent };
  }

  balance = (address = this.address, token = XLM) => this.testnet.read(token, "balance", args.address(address));

  approve(target, wasmHash) {
    return this.#attempt(this.#ours("approve", args.address(target), args.bytes(fromHex(wasmHash))));
  }

  /** The approval is gone, and with it the limits and the next version. The contract is paid no more until it is approved again. */
  revoke = (target) => this.#attempt(this.#ours("revoke", args.address(target)));

  /** What the spender may still take of this coin without asking. */
  allowance = (token, spender) => this.testnet.read(token, "allowance", args.address(this.address), args.address(spender));

  /**
   * Lets the spender take that much of a coin until that ledger; 0n takes the right back. Only for coins that are built into the
   * network: a coin with code of its own could do anything else with this signature. Gives the transaction, and throws unless it succeeds.
   */
  async allow(token, spender, amount, until = 0) {
    if ((await readCode(this.testnet.server, token)).kind !== "asset") throw new Error("This coin runs code of its own");
    const { hash } = await this.testnet.send(this.signer, call(token, "approve", args.address(this.address), args.address(spender), args.i128(amount), args.u32(until)));
    return hash;
  }

  /** limits: { perPayment, perDay, until } for XLM, see args.limits; null lifts them. */
  setLimits(target, limits) {
    const value = limits ? args.limits({ token: XLM, ...limits }) : xdr.ScVal.scvVoid();
    return this.#attempt(this.#ours("set_limits", args.address(target), value));
  }

  /**
   * Sets changedLimits. An end time that has passed would be refused, so then the new limits have none, and lostEnd is true.
   * The contract says whether it has passed: the clock of this computer may be wrong, and a limit would be lost by it.
   * mayDropEnd(): asked before that; false: nothing is signed, the refusal is Expired and endPassed is true.
   * A refusal that is on the ledger is given back: whoever signed it is told before anything else is signed.
   */
  async changeLimits(target, before, asked, mayDropEnd = () => true) {
    const limits = changedLimits(before, asked);
    const first = await this.setLimits(target, limits);
    if (first.ok || first.reason !== "InvalidLimits" || limits.until === null || first.tx) return first;
    if (!mayDropEnd()) return { ...first, reason: "Expired", endPassed: true };
    const second = await this.setLimits(target, { ...limits, until: null });
    return { ...second, lostEnd: second.ok };
  }

  #payment(target, amount, token) {
    return this.#ours("guarded_transfer", args.address(token), args.address(target), args.i128(amount));
  }

  async pay(target, amount, token = XLM) {
    return this.#explain(await this.#attempt(this.#payment(target, amount, token)), target, token);
  }

  /** The same payment, signed now and sent later, by send(). */
  signPayment = (target, amount) => this.testnet.sign(this.signer, this.#payment(target, amount, XLM));

  /** A payment as everybody makes it: nothing compares the code. */
  async payPlain(target, amount) {
    const outcome = await this.#attempt(call(XLM, "transfer", args.address(this.address), args.address(target), args.i128(amount)));
    return outcome.ok ? outcome : { ...outcome, reason: "NotEnough" }; // XLM refuses nothing else between two such addresses
  }

  async send(signed) {
    const { hash, status, result } = await this.testnet.submit(signed);
    if (status === "SUCCESS") return { ok: true, tx: hash };
    const reason = failureReason(result);
    if (!reason) throw new Error(`Transaction ${hash} ended with ${status}`);
    return { ok: false, reason, tx: hash };
  }

  async #attempt(operation) {
    const signing = this.testnet.sign(this.signer, operation);
    const reason = await refusalOf(signing);
    return reason ? { ok: false, reason, tx: null } : this.send(await signing);
  }

  /**
   * A coin numbers its errors itself. Those of the network say 10 for too little money, which looks like our OtherToken,
   * and 12 for more than there can be of a coin.
   */
  async #explain(outcome, target, token) {
    if (OF_THE_COIN.includes(outcome.reason)) return { ...outcome, reason: token === XLM ? "NotEnough" : "TargetFailed" };
    // 11 is ours before the agreed time. XLM never answers it, another coin does for a frozen balance.
    if (outcome.reason === "NextTooEarly" && token !== XLM && (await this.look(target)).status === "Unchanged") return { ...outcome, reason: "TargetFailed" };
    if (outcome.reason !== "OtherToken") return outcome;
    const { limits } = await this.terms(target);
    return limits && limits.token !== token ? outcome : { ...outcome, reason: "NotEnough" };
  }
}
