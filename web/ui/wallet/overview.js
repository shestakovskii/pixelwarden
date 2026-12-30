// What the ledger knows of the registered wallet: the contracts it approved, and who may still take its coins.
import { readAllowed, readOpen } from "../../../src/found.js";
import { TESTNET } from "../../../src/network.js";
import { XLM, isContract } from "../../../src/payer.js";
import { leftToday } from "../../../src/terms.js";

const LISTED = 8; // contracts
const LOOKED_AT = 24; // so many are asked for their state

const isSwapped = ({ status }) => status === "Changed";
const same = (one, other) => one.token === other.token && one.spender === other.spender;

/** "change": `data` or `state` is another one. */
export class Overview extends EventTarget {
  data = null; // { contracts, moreContracts, today, swapped, unread, open, foreign, morePairs, ledger, since }, null: not read yet
  state = null; // "reading", "failed", or null
  #session;
  #owner = null;
  #wasBusy = false;
  #found = null; // what the search has given: { since, approved, pairs }
  #known = []; // pairs that were opened on this page
  #question = 0;

  constructor(session) {
    super();
    this.#session = session;
    session.addEventListener("change", () => this.#follow());
    this.#follow();
  }

  #tell(state) {
    this.state = state;
    this.dispatchEvent(new Event("change"));
  }

  #follow() {
    const { payer, card, busy } = this.#session;
    const owner = card ? payer.address : null;
    const isDone = this.#wasBusy && !busy;
    this.#wasBusy = busy;
    if (owner !== this.#owner) {
      Object.assign(this, { data: null });
      this.#owner = owner;
      this.#found = null;
      this.#known = [];
      if (owner) this.read();
      else {
        this.#question++;
        this.#tell(null);
      }
    } else if (owner && isDone) this.read();
  }

  /** A right that was just given on this page: the search would find it a little later. */
  know(pair) {
    this.#known.push(pair);
  }

  /** A right that was just closed on this page: it is gone, even if the ledger cannot be read again now. */
  forget(pair) {
    if (this.data) this.data = { ...this.data, open: this.data.open.filter((one) => !same(one, pair)) };
  }

  /** again: also search the ledger once more, not only look at what is known. */
  async read({ again = false } = {}) {
    const { payer, testnet, tripwire } = this.#session;
    const mine = ++this.#question;
    const isStale = () => mine !== this.#question;
    this.#tell("reading");
    try {
      if (again || !this.#found) {
        const found = await readAllowed(testnet, TESTNET, tripwire, payer.address, { isStale });
        if (!found || isStale()) return;
        this.#found = found;
      }
      const targets = this.#session.history.map(({ target }) => target).filter(isContract);
      const approved = [...new Set([...targets, ...this.#found.approved])];
      const pairs = [...this.#known, ...this.#found.pairs];
      const [contracts, { open, foreign, more }, { sequence }] = await Promise.all([
        this.#contracts(approved),
        readOpen(testnet, payer, pairs.filter((pair, i) => pairs.findIndex((other) => same(pair, other)) === i)),
        testnet.server.getLatestLedger(),
      ]);
      const statuses = await Promise.all(open.map(({ spender }) => (isContract(spender) ? this.#status(spender) : "Account")));
      if (isStale()) return;
      this.data = {
        contracts: contracts.slice(0, LISTED),
        moreContracts: Math.max(0, contracts.length - LISTED) + Math.max(0, approved.length - LOOKED_AT),
        // These count what is not listed too.
        today: today(contracts),
        swapped: contracts.filter(isSwapped).length,
        unread: contracts.filter(({ status }) => status === "Unknown").length + Math.max(0, approved.length - LOOKED_AT),
        open: open.map((one, i) => ({ ...one, status: statuses[i] })),
        foreign,
        morePairs: more,
        ledger: sequence,
        since: this.#found.since,
      };
      this.#tell(null);
    } catch (error) {
      if (isStale()) return;
      console.warn(`The ledger was not read: ${error.message}`);
      this.#tell("failed");
    }
  }

  /** "Unknown": it could not be read, which says nothing about its code. */
  #look = (target) => this.#session.payer.look(target).catch(() => ({ status: "Unknown", wasmHash: null }));
  #status = async (target) => (await this.#look(target)).status;

  /** The approved ones, first those whose code is another now. */
  async #contracts(targets) {
    const { payer } = this.#session;
    const looked = await Promise.all(
      targets.slice(0, LOOKED_AT).map(async (target) => {
        const [{ status, wasmHash }, { limits, spent }] = await Promise.all([this.#look(target), payer.terms(target)]);
        const counts = limits?.token === XLM;
        return { target, status, wasmHash, limits, perDay: counts ? limits.per_day : null, left: counts ? leftToday(limits, spent) : null, otherCoin: Boolean(limits) && !counts };
      }),
    );
    const approved = looked.filter(({ status }) => status !== "NotApproved");
    return [...approved.filter(isSwapped), ...approved.filter((one) => !isSwapped(one))];
  }
}

/** How many XLM all shops together may still get today: { left, all, free }. free: how many have no limit for a day. Limits in another coin let no XLM through. */
export function today(contracts) {
  const payable = contracts.filter(({ status }) => status === "Unchanged" || status === "NextAccepted");
  const limited = payable.filter(({ left }) => left !== null);
  const sum = (name) => limited.reduce((total, one) => total + (one[name] ?? 0n), 0n);
  return { left: sum("left"), all: sum("perDay"), free: payable.filter(({ left, otherCoin }) => left === null && !otherCoin).length };
}
