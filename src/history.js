// When the code of a contract was replaced, and who can replace it, as far as the ledger tells.
import { scValToNative } from "@stellar/stellar-sdk";
import { readAccount, retryBusy, toHex } from "./network.js";

const WINDOW = 10_000; // ledgers: the server looks through that many for one question
const AT_ONCE = 5;

/** ["Wasm", hash] of an "executable_update" event. Other kinds have no hash of their own. */
function codeIn(topic) {
  const [kind, value] = scValToNative(topic) ?? [];
  return kind === "Wasm" && value ? toHex(value) : null;
}

function toChange({ topic, ledgerClosedAt, txHash }) {
  if (topic[0]?.type !== "scvSymbol" || scValToNative(topic[0]) !== "executable_update") return null;
  return { before: codeIn(topic[1]), after: codeIn(topic[2]), at: ledgerClosedAt, tx: txHash };
}

/**
 * Every event that fits the filters and that the public server still remembers, the oldest first: { since, events }.
 * It keeps about a week, `since` says from when on. isStale(): nobody waits for the answer any more. Then it stops asking and gives null.
 */
export async function readEvents(server, filters, isStale = () => false) {
  const { latestLedger, oldestLedger, oldestLedgerCloseTime } = await retryBusy(() => server.getHealth());
  const starts = [];
  // The oldest ledgers may be dropped while we ask, so those few are left out.
  for (let from = oldestLedger + 20; from <= latestLedger; from += WINDOW) starts.push(from);
  const found = [];
  while (starts.length) {
    if (isStale()) return null;
    const answers = await Promise.all(
      starts.splice(0, AT_ONCE).map((startLedger) =>
        retryBusy(() =>
          server.getEvents({
            startLedger,
            endLedger: startLedger + WINDOW,
            filters,
            limit: 10_000, // the most it gives: nobody hides a change behind a hundred others
          }),
        ),
      ),
    );
    found.push(...answers.flatMap(({ events }) => events));
  }
  return { since: new Date(Number(oldestLedgerCloseTime) * 1000).toISOString(), events: found };
}

/**
 * Every change of the code that the server remembers, newest first: { since, changes }, see readEvents.
 * `undone`: a later change brought the code before it back.
 */
export async function readHistory(server, contractId, isStale) {
  const found = await readEvents(server, [{ type: "system", contractIds: [contractId] }], isStale);
  if (!found) return null;
  const changes = found.events.map(toChange).filter(Boolean);
  changes.forEach((change, i) => {
    change.undone = changes.slice(i + 1).some(({ after }) => after && after === change.before);
  });
  return { since: found.since, changes: changes.reverse() };
}

// The two functions of the network that replace the code of the contract that calls them, see env.json of soroban-env.
const REPLACES = new Set(["l.6", "l.j"]);
const KEEPER = /admin|owner|govern|upgrad/i;

/** Can this code replace itself at all? Code without such a call stays as it is, whoever asks. */
export async function canReplaceItself(wasm) {
  const module = await WebAssembly.compile(wasm);
  return WebAssembly.Module.imports(module).some(({ module: from, name }) => REPLACES.has(`${from}.${name}`));
}

/** How many of the signers are enough, taking the heaviest first, or null when all together are not. */
export function signaturesNeeded(weights, threshold) {
  let sum = 0;
  const heaviest = weights.filter((weight) => weight > 0).sort((a, b) => b - a);
  for (let i = 0; i < heaviest.length; i++) {
    sum += heaviest[i];
    if (sum >= Math.max(threshold, 1)) return i + 1;
  }
  return null;
}

/** Addresses that the contract keeps under a name like "Admin" or "owner". A hint: only the code says what they may do. */
export function namedKeepers(storage) {
  return (storage ?? []).flatMap(({ key, val }) => {
    if (val.type !== "scvAddress") return [];
    const name = [scValToNative(key)].flat().filter((part) => typeof part === "string").join(" ");
    return KEEPER.test(name) ? [{ name, address: scValToNative(val) }] : [];
  });
}

/**
 * Who can replace the code. `replaceable`: false when the code has no way to do it.
 * `keepers`: [{ name, address, signatures }]; signatures: how many are needed at least, null for a contract or when unknown.
 */
export async function readKeepers(server, contractId, wasm) {
  const [replaceable, { storage }] = await Promise.all([
    canReplaceItself(wasm),
    retryBusy(() => server.getContractInstance(contractId)),
  ]);
  const keepers = await Promise.all(
    namedKeepers(storage).map(async (keeper) => {
      if (!keeper.address.startsWith("G")) return { ...keeper, signatures: null };
      try {
        const { thresholds, signers } = await retryBusy(() => readAccount(server, keeper.address));
        const [own, , medium] = thresholds.value; // master weight, low, medium, high
        return { ...keeper, signatures: signaturesNeeded([own, ...signers.map(({ weight }) => weight)], medium) };
      } catch (error) {
        if (!/not found/i.test(error.message)) throw error;
        return { ...keeper, signatures: null }; // no such account now
      }
    }),
  );
  return { replaceable, keepers };
}
