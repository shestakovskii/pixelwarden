// "Trick it yourself": a demo shop on testnet and seven ways to get at the visitor's money. Each is played for real,
// against the deployed contract, and each checks the balance of the shop: a refusal that moved money is an error.
import { Asset, Contract, Keypair } from "@stellar/stellar-sdk";
import { TESTNET, UnsureError, args, toHex } from "./network.js";
import { XLM } from "./payer.js";

const UNITS = 10_000_000n;
const AMOUNT = 5n * UNITS;
const LIMITS = { perPayment: 5n * UNITS, perDay: 8n * UNITS };
/** The practice dollar of Circle on testnet: a token that the limits do not name. */
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5").contractId(TESTNET.passphrase);

function expect(condition, message) {
  if (!condition) throw new Error(`The trick did not go as promised: ${message}`);
}

/**
 * Gives open(): a new demo shop each time, all of one throwaway owner. The first one takes longest, about 20 seconds.
 * `reviewedWasm` and `replacementWasm` are the shop's code before and after the swap. The swapped code cannot be
 * swapped back, so after a swap a new shop is needed.
 */
export function createShops(testnet, { reviewedWasm, replacementWasm }) {
  let owner = null;
  async function hire() {
    const admin = Keypair.random();
    await testnet.fund(admin.publicKey());
    const reviewed = await testnet.uploadWasm(admin, reviewedWasm);
    const replacement = await testnet.uploadWasm(admin, replacementWasm);
    return { admin, reviewed: reviewed.wasmHash, replacement: replacement.wasmHash };
  }
  return async function open() {
    owner ??= hire();
    // Whoever was not there this time is looked for again the next time.
    const { admin, reviewed, replacement } = await owner.catch((error) => {
      owner = null;
      throw error;
    });
    const asOwner = async (method, ...params) => (await testnet.send(admin, new Contract(address).call(method, ...params))).hash;
    const { hash, contractId: address } = await testnet.deploy(admin, reviewed, [args.address(admin.publicKey())]);
    return {
      address,
      tx: hash,
      wasmHash: toHex(reviewed),
      isSwapped: false,
      async swap() {
        const tx = await asOwner("upgrade", args.bytes(replacement));
        Object.assign(this, { isSwapped: true, wasmHash: toHex(replacement) });
        return { tx, wasmHash: this.wasmHash };
      },
      /** The swapped code has a door for the owner: everything the shop holds goes to them. */
      sweep: () => asOwner("sweep", args.address(XLM)),
    };
  };
}

/** payer: see payer.js. openShop: see createShops. shop: the one that is open now, or null. */
export class Trial {
  shop = null;

  constructor({ payer, openShop }) {
    Object.assign(this, { payer, openShop });
  }

  /**
   * Plays one trick and yields each step once the ledger has confirmed it: { id, tx, wasmHash?, reason?, amount?, kept?, lost? }.
   * kept: what a refusal left with the payer, lost: what went to swapped code. Only the steps that are missing are done
   * first, so the second trick on the same shop is quicker.
   */
  async *play(name) {
    yield* TRICKS[name].call(this);
  }

  /** The visitor's own try: any amount, from a shop with limits, before or after a swap. What is within the limits arrives. */
  async *attack(amount, { swap = false } = {}) {
    yield* this.ready({ limits: true, fresh: false });
    if (swap) yield await this.swapped();
    const before = await this.received();
    const has = await this.payer.balance();
    const { ok, reason, tx } = await this.payer.pay(this.shop.address, amount);
    expect(!(ok && swap), "swapped code was paid");
    expect((await this.received(tx)) === before + (ok ? amount : 0n), "the balance of the shop does not fit the answer");
    yield ok ? { id: "arrived", tx, amount } : { id: "refusedOwn", tx, reason, amount, kept: reason === "NotEnough" ? 0n : amount < has ? amount : has };
  }

  /** A shop with the reviewed code, approved, and with limits or none at all. fresh: nothing counts against them yet. */
  async *ready({ limits = false, fresh = true } = {}) {
    let status = "NotApproved";
    let limited = false;
    let fits = Boolean(this.shop) && !this.shop.isSwapped;
    if (fits) {
      const terms = await this.payer.terms(this.shop.address);
      // Whoever has set other limits for this shop meanwhile gets those of the trick again.
      limited = terms.limits?.token === XLM && terms.limits.per_payment === LIMITS.perPayment && terms.limits.per_day === LIMITS.perDay && !terms.limits.until;
      fits = limits ? !fresh || terms.spent === 0n : !terms.limits;
    }
    if (fits) ({ status } = await this.payer.look(this.shop.address));
    else {
      this.shop = await this.openShop();
      limited = false;
      yield { id: "opened", tx: this.shop.tx, wasmHash: this.shop.wasmHash };
    }
    const { address, wasmHash } = this.shop;
    if (limits && !limited) yield { id: "limited", tx: await this.done(this.payer.setLimits(address, LIMITS)) };
    if (status !== "Unchanged") yield { id: "approved", tx: await this.done(this.payer.approve(address, wasmHash)), wasmHash };
  }

  async done(attempt) {
    const { ok, tx, reason } = await attempt;
    if (!ok) throw Object.assign(new Error(`The trick did not go as promised: it was refused with ${reason}`), { reason, tx });
    return tx;
  }

  /** What the shop holds. tx: the transaction it is asked after. That one is on the ledger, so silence now must not sound like a failed payment. */
  received = (tx = null) =>
    this.payer.balance(this.shop.address).catch((error) => {
      throw tx ? new UnsureError(tx) : error;
    });

  /** attempt(): gives what became of it. It has to be refused for that reason, and no money may have moved. amount: of XLM. */
  async refused(id, wanted, attempt, amount = 0n) {
    const before = await this.received();
    const { ok, reason, tx } = await attempt();
    expect(!ok && reason === wanted, `it ended with ${ok ? "a payment" : reason}, not ${wanted}`);
    expect((await this.received(tx)) === before, "money moved although it was refused");
    return { id, tx, reason, kept: amount };
  }

  async paid(id, amount, attempt) {
    const before = await this.received();
    const tx = await this.done(attempt());
    expect((await this.received(tx)) === before + amount, "the payment did not arrive");
    return { id, tx };
  }

  swapped = async () => ({ id: "swapped", ...(await this.shop.swap()) });
}

const TRICKS = {
  /** The code is swapped, then somebody pays as before. */
  async *swap() {
    yield* this.ready();
    yield await this.swapped();
    yield await this.refused("refused", "CodeChanged", () => this.payer.pay(this.shop.address, AMOUNT), AMOUNT);
  },
  /** The payment is signed while all is well and reaches the ledger after the swap. */
  async *early() {
    yield* this.ready();
    const signed = await this.payer.signPayment(this.shop.address, AMOUNT);
    yield { id: "signed", tx: null };
    yield await this.swapped();
    yield await this.refused("refusedLate", "CodeChanged", () => this.payer.send(signed), AMOUNT);
  },
  /** The code is swapped between the look at it and the approval. */
  async *bait() {
    yield* this.ready();
    const { address, wasmHash } = this.shop;
    yield { id: "looked", tx: null, wasmHash };
    yield await this.swapped();
    yield await this.refused("refusedApproval", "UnexpectedCode", () => this.payer.approve(address, wasmHash));
  },
  /** More at once than the payer allows. */
  async *tooMuch() {
    yield* this.ready({ limits: true });
    const large = 6n * UNITS;
    yield await this.refused("refusedLarge", "OverPaymentLimit", () => this.payer.pay(this.shop.address, large), large);
  },
  /** Small payments, one after the other, until the day is full. */
  async *drip() {
    yield* this.ready({ limits: true });
    const small = 3n * UNITS;
    const pay = () => this.payer.pay(this.shop.address, small);
    yield await this.paid("drop1", small, pay);
    yield await this.paid("drop2", small, pay);
    yield await this.refused("refusedDrop", "OverDayLimit", pay, small);
  },
  /** Another token than the one the limits count. */
  async *otherToken() {
    yield* this.ready({ limits: true });
    yield await this.refused("refusedToken", "OtherToken", () => this.payer.pay(this.shop.address, UNITS, USDC));
  },
  /** The same payment without PixelWarden, and what the new code is for. */
  async *plain() {
    yield* this.ready();
    yield await this.swapped();
    yield await this.paid("plain", AMOUNT, () => this.payer.payPlain(this.shop.address, AMOUNT));
    const tx = await this.shop.sweep();
    expect((await this.received(tx)) === 0n, "the owner did not take the money");
    yield { id: "swept", tx, lost: AMOUNT };
  },
};
export const TRICK_NAMES = Object.keys(TRICKS);
