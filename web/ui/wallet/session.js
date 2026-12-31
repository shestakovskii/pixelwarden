// What the parts of the page "Wallet" share: whose wallet it is, what it holds, and whether something is on its way.
import { Keypair } from "@stellar/stellar-sdk";
import { readAccount } from "../../../src/network.js";
import { Payer } from "../../../src/payer.js";

const KEY = "pixelwarden.wallet"; // the secret key of the practice wallet: testnet only, for play money
const PAST = "pixelwarden.wallet.history";
const CARDS = "pixelwarden.wallet.cards"; // by address: { name, perPayment, perDay }, amounts as texts of the smallest units
const SHOWN = "pixelwarden.wallet.address"; // of the practice wallet, for the button on the main page
const MOST = 30; // entries of the history

const units = (text) => (/^[1-9]\d{0,30}$/.test(text) ? BigInt(text) : null);

/** "change" tells about another wallet, another balance, a new entry of the history, or that something has begun or ended. */
export class Session extends EventTarget {
  payer = null;
  kind = null; // "practice", or the name of a wallet of the visitor
  balance = undefined; // null: the ledger does not know the account; undefined: not read yet
  busy = false;
  #storage;
  #reads = 0;
  #cards;
  #kept = []; // entries of the history that could not be stored

  constructor({ testnet, tripwire, storage }) {
    super();
    Object.assign(this, { testnet, tripwire });
    this.#storage = storage;
    this.#readCards();
  }

  #tell = () => this.dispatchEvent(new Event("change"));

  /** null: nothing is stored there, or nothing that can be read. */
  #read(name) {
    try {
      const value = JSON.parse(this.#storage?.getItem(name) ?? null);
      return typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  }

  /** Another window may have written some meanwhile. A list, if somebody has put one there, would not keep new ones. */
  #readCards() {
    this.#cards = { ...(this.#read(CARDS) ?? this.#cards) };
  }

  /** False: the storage is full or blocked, so it lasts until the page is closed. */
  #save(name, value) {
    try {
      if (value === null) this.#storage?.removeItem(name);
      else this.#storage?.setItem(name, value);
      return Boolean(this.#storage);
    } catch {
      return false;
    }
  }

  use(kind, signer) {
    this.#readCards();
    this.payer = new Payer(this.testnet, this.tripwire, signer);
    this.kind = kind;
    this.balance = undefined;
    this.#tell();
  }

  /** What the visitor wrote when registering this wallet: { name, perPayment, perDay }, or null: it is not registered. */
  get card() {
    const card = this.payer && Object.hasOwn(this.#cards, this.payer.address) ? this.#cards[this.payer.address] : null;
    return typeof card?.name === "string" ? { name: card.name, perPayment: units(card.perPayment), perDay: units(card.perDay) } : null;
  }

  /** Limits in the smallest units, or null. They are for the contracts this wallet will approve; the ledger keeps them for each one. */
  register({ name, perPayment, perDay }) {
    const { address } = this.payer;
    this.#readCards();
    this.#cards[address] = { name, perPayment: perPayment && String(perPayment), perDay: perDay && String(perDay) };
    this.#save(CARDS, JSON.stringify(this.#cards));
    if (this.kind === "practice") this.#save(SHOWN, address);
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
    if (this.kind === "practice") {
      this.#readCards();
      delete this.#cards[this.payer.address];
      for (const name of [KEY, SHOWN]) this.#save(name, null);
      this.#save(CARDS, JSON.stringify(this.#cards));
    }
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
    const past = this.#read(PAST);
    const isWhole = (entry) => ["did", "owner", "target"].every((name) => typeof entry?.[name] === "string");
    return [...this.#kept, ...(Array.isArray(past) ? past.filter(isWhole) : [])];
  }

  /** What this wallet did here, newest first: { time, did, target, tx, amount?, reason? } */
  get history() {
    return this.#past().filter(({ owner }) => owner === this.payer?.address);
  }

  note(entry) {
    const mine = { time: Date.now(), owner: this.payer.address, ...entry };
    const isStored = this.#save(PAST, JSON.stringify([mine, ...this.#past()].slice(0, MOST)));
    this.#kept = isStored ? [] : [mine, ...this.#kept].slice(0, MOST);
    this.#tell();
  }
}
