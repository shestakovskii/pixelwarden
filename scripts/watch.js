/**
 * Prints a line, and optionally calls a webhook, when a testnet contract changes its code.
 *
 *   npm run watch -- <contract id>... [--webhook https://...] [--every 10]
 */
import { parseArgs } from "node:util";
import { StrKey } from "@stellar/stellar-sdk";
import { Testnet } from "../src/network.js";
import { Watcher, postWebhook } from "../src/watcher.js";

const { values, positionals: contracts } = parseArgs({
  allowPositionals: true,
  options: { webhook: { type: "string" }, every: { type: "string", default: "10" } },
});
const seconds = Number(values.every);
if (!contracts.length || !contracts.every(StrKey.isValidContract) || !(seconds >= 1)) {
  console.error("Usage: npm run watch -- <contract id>... [--webhook <url>] [--every <seconds>]");
  process.exit(1);
}

const watcher = Watcher.forServer(new Testnet().server, {
  contracts,
  notify: async (change) => {
    const { contractId, before, after } = change;
    console.log(`${new Date().toISOString()} CODE CHANGED ${contractId}\n  ${before}\n  ${after}`);
    if (values.webhook) await postWebhook(values.webhook, change);
  },
});
console.log(`Watching ${contracts.length} contract(s) every ${seconds} s. Stop with Ctrl+C.`);
for (;;) {
  await watcher.round();
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}
