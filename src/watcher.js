import { readCode } from "./passport.js";

/**
 * Compares the code of each contract with the last code seen and calls
 * `notify(change)` when it differs. The new code is remembered only after
 * `notify` succeeds, so a failed delivery is tried again on the next round.
 */
export class Watcher {
  #known = new Map();

  constructor({ contracts, notify, read, log = console.error }) {
    this.contracts = contracts;
    this.notify = notify;
    this.read = read;
    this.log = log;
  }

  static forServer(server, options) {
    return new Watcher({ ...options, read: (id) => readCode(server, id) });
  }

  async round() {
    await Promise.all(this.contracts.map((id) => this.#check(id)));
  }

  async #check(contractId) {
    try {
      const { wasmHash } = await this.read(contractId);
      const before = this.#known.get(contractId);
      if (before === wasmHash) return;
      if (before !== undefined) await this.notify({ contractId, before, after: wasmHash });
      this.#known.set(contractId, wasmHash);
    } catch (error) {
      this.log(`${contractId}: ${error.message}. Trying again next round.`);
    }
  }
}

/** Posts JSON. The `text` field makes it work with Slack-style webhooks as is. */
export async function postWebhook(url, { contractId, before, after }, fetcher = fetch) {
  const response = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: `Code changed in Stellar contract ${contractId}: ${before} -> ${after}`,
      contractId,
      before,
      after,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`the webhook answered ${response.status}`);
}
