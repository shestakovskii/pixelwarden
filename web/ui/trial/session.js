// What the parts of the page "Free trial" share: whose wallet it is, what it holds, and whether something is on its way.
import { Keypair } from "@stellar/stellar-sdk";
import { readAccount } from "../../../src/network.js";
import { Payer } from "../../../src/payer.js";

const KEY = "pixelwarden.trial"; // the secret key of the practice wallet: testnet only, for play money
const PAST = "pixelwarden.trial.history";
const MOST = 30; // entries of the history

/** "change" tells about another wallet, another balance, a new entry of the history, or that something has begun or ended. */
export class Session extends EventTarget {
  payer = null;
  kind = null; // "practice", or the name of a wallet of the visitor
  balance = undefined; // null: the ledger does not know the account; undefined: not read yet
  busy = false;
  #storage;
  #reads = 0;

  constructor({ testnet, tripwire, storage }) {
    super();
    Object.assign(this, { testnet, tripwire });
    this.#storage = storage;
  }

  #tell = () => this.dispatchEvent(new Event("change"));

  #save(name, value) {
    try {
      if (value === null) this.#storage?.removeItem(name);
      else this.#storage?.setItem(name, value);
    } catch {
      // The storage is full or blocked: it lasts until the page is closed.
    }
  }

  use(kind, signer) {
    this.payer = new Payer(this.testnet, this.tripwire, signer);
    this.kind = kind;
    this.balance = undefined;
    this.#tell();
  }

  /** The practice wallet of an earlier visit, if there is one. */
  recall() {
    try {
      const secret = this.#storage?.getItem(KEY);
      if (!secret) return false;
      this.use("practice", Keypair.fromSecret(secret));
      return true;
    } catch {
      return false; // the storage is blocked, or something else is stored there: a new wallet will replace it
    }
  }

  /** A new practice wallet. It is there for good only once the faucet has filled it. */
  async make() {
    const keys = Keypair.random();
    await this.testnet.fund(keys.publicKey());
    this.#save(KEY, keys.secret());
    this.use("practice", keys);
  }

  /** The practice wallet is gone with its key; a wallet of the visitor is only let go. */
  leave() {
    if (this.kind === "practice") this.#save(KEY, null);
    this.payer = this.kind = null;
    this.balance = undefined;
    this.#tell();
  }

  /** Reads the balance again. Without an answer the old one stays: it is only shown, nothing is decided by it. */
  async refresh() {
    const { payer } = this;
    if (!payer) return;
    const mine = ++this.#reads;
    const found = await readAccount(this.testnet.server, payer.address).then(
      ({ balance }) => balance,
      (error) => (/Account not found/.test(error.message) ? null : this.balance),
    );
    if (payer !== this.payer || mine !== this.#reads) return; // another wallet, or a later question: its answer counts
    this.balance = found;
    this.#tell();
  }

  /** One thing at a time: two payments of one account would take each other's turn. work(payer) */
  async run(work) {
    if (this.busy) throw new Error("Something else is still running");
    this.busy = true;
    this.#tell();
    try {
      return await work(this.payer);
    } finally {
      this.busy = false;
      this.#tell();
      this.refresh();
    }
  }

  #past() {
    try {
      const past = JSON.parse(this.#storage?.getItem(PAST));
      return Array.isArray(past) ? past.filter((entry) => typeof entry?.did === "string" && typeof entry.owner === "string") : [];
    } catch {
      return [];
    }
  }

  /** What this wallet did here, newest first: { time, did, target, tx, amount?, reason? } */
  get history() {
    return this.#past().filter(({ owner }) => owner === this.payer?.address);
  }

  note(entry) {
    this.#save(PAST, JSON.stringify([{ time: Date.now(), owner: this.payer.address, ...entry }, ...this.#past()].slice(0, MOST)));
    this.#tell();
  }
}
