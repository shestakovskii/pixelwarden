// Whether the recorded transactions are on the ledger as the README and the page say. `npm run verify` and the page ask it.
import { TESTNET, failureReason, retryBusy } from "./network.js";
import { readCode } from "./passport.js";

const PATIENT = 5; // questions at a time: the public server is there for others too

/** The RPC server knows why a transaction failed, but forgets after a week. Horizon keeps only the result, until testnet is wiped. */
async function outcomeOf(server, hash, ask) {
  const result = await retryBusy(() => server.getTransaction(hash));
  if (result.status !== "NOT_FOUND") return { status: result.status, reason: result.status === "FAILED" ? failureReason(result) : null, old: false };
  const response = await ask(`${TESTNET.horizon}/transactions/${hash}`, { signal: AbortSignal.timeout(TESTNET.patience) });
  if (response.status === 404) return { status: "GONE", reason: null, old: true };
  if (!response.ok) throw new Error(`Horizon answered with status code ${response.status}`);
  const { successful } = await response.json();
  if (typeof successful !== "boolean") throw new Error("Horizon did not say how the transaction ended");
  return { status: successful ? "SUCCESS" : "FAILED", reason: null, old: true };
}

/**
 * One recorded step: did it end as it says?
 * Gives { holds, status, reason, old }. old: a refusal that holds, but nobody keeps the reason any more.
 */
export async function checkRecord(server, step, ask = fetch) {
  const wanted = step.reason ? "FAILED" : "SUCCESS";
  const { status, reason, old } = await outcomeOf(server, step.tx, ask);
  const holds = status === wanted && (!step.reason || old || reason === step.reason);
  return { holds, status, reason, old: holds && old && Boolean(step.reason) };
}

/** All of them, and the code of our own contract. Gives { count, wrong, old, sameCode }. An answer that does not come throws. */
export async function checkRecords(server, { tripwire, wasmHash, steps }, ask = fetch) {
  const sent = steps.filter(({ tx }) => tx);
  const sameCode = (await readCode(server, tripwire)).wasmHash === wasmHash;
  const seen = [];
  for (let i = 0; i < sent.length; i += PATIENT) {
    seen.push(...(await Promise.all(sent.slice(i, i + PATIENT).map((step) => checkRecord(server, step, ask)))));
  }
  return { count: sent.length, wrong: seen.filter(({ holds }) => !holds).length, old: seen.some(({ old }) => old), sameCode };
}
