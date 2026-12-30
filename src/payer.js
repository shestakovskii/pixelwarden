import { Asset, Contract, StrKey, xdr } from "@stellar/stellar-sdk";
import { TESTNET, addressOf, args, failureReason, fromHex, refusalOf } from "./network.js";
import { readCode } from "./passport.js";

/** XLM as a token of the network. */
export const XLM = Asset.native().contractId(TESTNET.passphrase);
export const isContract = (address) => StrKey.isValidContract(address);

const call = (contractId, method, ...params) => new Contract(contractId).call(method, ...params);

/** New limits over the ones the contract keeps, or null: what is not named (null) stays as it was. Only removing them all takes one away.
 * An end time that has passed is not sent again: the contract refuses it. The new limits then have no end. now: seconds. */
export const changedLimits = (before, { perPayment, perDay }, now = Date.now() / 1000) => ({
  perPayment: perPayment ?? before?.per_payment ?? null,
  perDay: perDay ?? before?.per_day ?? null,
  until: before?.until > now ? before.until : null,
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

  /** limits: { perPayment, perDay, until } for XLM, see args.limits; null lifts them. */
  setLimits(target, limits) {
    const value = limits ? args.limits({ token: XLM, ...limits }) : xdr.ScVal.scvVoid();
    return this.#attempt(this.#ours("set_limits", args.address(target), value));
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
  payPlain(target, amount) {
    return this.#attempt(call(XLM, "transfer", args.address(this.address), args.address(target), args.i128(amount)));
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

  /** The token of the network numbers its errors itself, and its 10, too little money, looks like our OtherToken. */
  async #explain(outcome, target, token) {
    if (outcome.reason !== "OtherToken") return outcome;
    const { limits } = await this.terms(target);
    return limits && limits.token !== token ? outcome : { ...outcome, reason: "NotEnough" };
  }
}
