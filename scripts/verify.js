/**
 * Asks the ledger whether what the README and the page say is true: npm run verify
 * No keys, no account, nothing is sent. Ends with code 1 when anything differs.
 * --offline-page leaves out the published page.
 */
import { createHash } from "node:crypto";
import { Asset } from "@stellar/stellar-sdk";
import { canReplaceItself, namedKeepers } from "../src/history.js";
import { TESTNET, args, failureReason, retryBusy } from "../src/network.js";
import { readCode } from "../src/passport.js";
import { read, readJson, testnet, tripwire } from "./play.js";

const PAGE = "https://shestakovskii.github.io/pixelwarden/";
const HORIZON = "https://horizon-testnet.stellar.org";
const patient = () => ({ signal: AbortSignal.timeout(TESTNET.patience) });

let failed = 0;
async function claim(text, check) {
  let answer;
  try {
    answer = await check();
  } catch (error) {
    answer = `could not be checked: ${error.message}`;
  }
  // true: it holds; { note }: it holds, with a remark; a text: what is wrong
  const good = answer === true || Boolean(answer?.note);
  if (!good) failed++;
  console.log(`${good ? "ok  " : "FAIL"} ${text}${answer === true ? "" : `\n     ${answer.note ?? answer}`}`);
}
const same = (seen, wanted) => seen === wanted || `expected ${wanted}, found ${seen}`;

/** What happened to a transaction. The RPC server knows the reason but forgets after a week, Horizon only the result. */
async function outcome(hash) {
  const result = await retryBusy(() => testnet.server.getTransaction(hash));
  if (result.status !== "NOT_FOUND") return { status: result.status, reason: result.status === "FAILED" ? failureReason(result) : null };
  const response = await fetch(`${HORIZON}/transactions/${hash}`, patient());
  if (!response.ok) throw new Error(`nobody knows this transaction any more (${response.status}); testnet is wiped now and then`);
  return { status: (await response.json()).successful ? "SUCCESS" : "FAILED", old: true };
}

const wasm = await read("wasm/tripwire.wasm");
const { wasmHash } = await readJson("deployments.json");
const readme = String(await read("README.md"));
const story = await readJson("web/recorded-run.json");
const rules = await readJson("web/recorded-rules.json");
const examples = await readJson("web/examples.json");

console.log(`PixelWarden contract ${tripwire}\n`);
await claim("wasm/tripwire.wasm is the code named in deployments.json", async () =>
  same(createHash("sha256").update(wasm).digest("hex"), wasmHash));
await claim("the contract on testnet runs exactly this code", async () =>
  same((await readCode(testnet.server, tripwire)).wasmHash, wasmHash));
await claim("this code has no call that could replace it", async () => same(await canReplaceItself(wasm), false));
await claim("the contract keeps no admin or owner", async () => {
  const { storage } = await retryBusy(() => testnet.server.getContractInstance(tripwire));
  return same(namedKeepers(storage).length, 0);
});
await claim("the contract holds no XLM", async () =>
  same(await testnet.read(Asset.native().contractId(TESTNET.passphrase), "balance", args.address(tripwire)), 0n));

for (const [name, { steps }] of Object.entries({ story, rules })) {
  for (const { id, tx, reason } of steps.filter(({ tx }) => tx)) {
    await claim(`${name}, ${id}: ${reason ? `refused with ${reason}` : "went through"} (${tx.slice(0, 8)})`, async () => {
      const seen = await outcome(tx);
      if (seen.status !== (reason ? "FAILED" : "SUCCESS")) return `it ended with ${seen.status}`;
      if (!reason) return true;
      return seen.old ? { note: "refused; the reason is older than a week and no longer kept by the server" } : same(seen.reason, reason);
    });
  }
}
for (const [name, status] of [["swapped", "Changed"], ["reapproved", "Unchanged"], ["limits", "Unchanged"]]) {
  await claim(`the example "${name}" of the page is ${status}`, async () => {
    const { owner, contractId } = examples[name];
    return same((await testnet.read(tripwire, "check", args.address(owner), args.address(contractId))).status[0], status);
  });
}

await claim("the README and both recorded runs name this contract", async () => {
  const others = [story, rules].filter((run) => run.tripwire !== tripwire).length;
  return (readme.includes(tripwire) && readme.includes(wasmHash) && !others) || "one of them names another contract or code";
});
await claim("every transaction in the README belongs to a recorded run", async () => {
  const known = new Set([story, rules].flatMap(({ steps }) => steps.map(({ tx }) => tx)));
  const strangers = [...readme.matchAll(/\/tx\/([0-9a-f]{64})/g)].map(([, hash]) => hash).filter((hash) => !known.has(hash));
  return !strangers.length || `unknown: ${strangers.join(", ")}`;
});
if (!process.argv.includes("--offline-page")) {
  await claim(`the published page works with this contract (${PAGE})`, async () => {
    const text = async (url) => {
      const response = await fetch(url, patient());
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return response.text();
    };
    const html = await text(PAGE);
    const scripts = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map(([, path]) => new URL(path, PAGE));
    const found = (await Promise.all(scripts.map(text))).some((code) => code.includes(tripwire));
    return found || "its scripts do not name this contract";
  });
}
console.log(failed ? `\n${failed} claims do not hold.` : "\nEverything holds.");
process.exitCode = failed ? 1 : 0;
