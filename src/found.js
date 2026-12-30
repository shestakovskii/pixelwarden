// What an account has allowed, found on the ledger: the contracts it approved in PixelWarden, and who may take its coins.
import { Contract, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { readCalls } from "./account.js";
import { readEvents } from "./history.js";
import { args, retryBusy } from "./network.js";
import { XLM } from "./payer.js";
import { readToken } from "./terms.js";

const LISTED = 20; // pairs that are looked at
const AT_ONCE = 200; // entries of the ledger: the most the server gives for one question
const COINS = 5 * AT_ONCE;

/** Anybody can write an event that names this account, with any nonsense in it. */
const addressIn = (value) => (value?.type === "scvAddress" ? scValToNative(value) : null);

/** What a call of "approve" names after the owner, or null for any other call. Others may write nonsense there. */
function approvalIn(parameters, owner) {
  try {
    const [, method, from, whom] = parameters.map(({ value }) => xdr.ScVal.fromXDR(value, "base64"));
    return scValToNative(method) === "approve" && addressIn(from) === owner ? addressIn(whom) : null;
  } catch {
    return null;
  }
}

/**
 * { since, approved: [contractId], pairs: [{ token, spender }] }. Taken from the events of about a week, `since` says from when on,
 * and from the last 200 operations of the account. What is older than both is missing. Null when isStale() says that nobody waits
 * any more. The pairs that the account itself wrote come first: anybody can put others into the events.
 */
export async function readAllowed(testnet, network, tripwire, owner, { isStale, fetcher } = {}) {
  const topic = (name) => [args.symbol(name).toXDR("base64"), args.address(owner).toXDR("base64"), "**"];
  const filters = [
    { type: "contract", topics: [topic("approve")] },
    { type: "contract", contractIds: [tripwire], topics: [topic("approved")] },
  ];
  const [seen, calls] = await Promise.all([readEvents(testnet.server, filters, isStale), readCalls(network, owner, fetcher)]);
  if (!seen) return null;
  const told = [...seen.older, ...seen.events].toReversed().map(({ contractId, topic: names }) => ({ token: String(contractId), spender: addressIn(names[2]) }));
  const written = (calls ?? []).map(({ contractId, parameters }) => ({ token: contractId, spender: approvalIn(parameters, owner) }));
  const isOurs = ({ token }) => token === tripwire;
  const pairs = new Map();
  for (const pair of [...written, ...told]) if (pair.spender && !isOurs(pair)) pairs.set(`${pair.token} ${pair.spender}`, pair);
  const approved = new Set([...told, ...written].filter((pair) => pair.spender && isOurs(pair)).map(({ spender }) => spender));
  return { since: seen.since, approved: [...approved], pairs: [...pairs.values()] };
}

/** Until which ledger an allowance lasts, or null when the coin does not keep it where the coins of the network do. */
async function readEnd({ server }, token, from, spender) {
  const key = args.list(args.symbol("Allowance"), args.map({ from: args.address(from), spender: args.address(spender) }));
  try {
    const { val } = await retryBusy(() => server.getContractData(token, key, rpc.Durability.Temporary));
    return scValToNative(val.value.val).live_until_ledger ?? null;
  } catch {
    return null; // it is only shown
  }
}

/** Those of these coins that are built into the network. One question for 200 of them, so that a crowd of others hides none. */
async function builtInOf({ server }, tokens) {
  const keys = new Map(tokens.map((token) => [new Contract(token).getFootprint().toXDR("base64"), token]));
  const parts = [];
  for (let i = 0; i < tokens.length; i += AT_ONCE) parts.push([...keys.keys()].slice(i, i + AT_ONCE));
  const answers = await Promise.all(parts.map((part) => retryBusy(() => server.getLedgerEntries(...part.map((key) => xdr.LedgerKey.fromXDR(key, "base64"))))));
  const isAsset = ({ val }) => val.value.val.value.executable.type === "contractExecutableStellarAsset";
  return new Set(answers.flatMap(({ entries }) => entries).filter(isAsset).map(({ key }) => keys.get(key.toXDR("base64"))));
}

/**
 * Which of these pairs are still open: { open: [{ token, symbol, decimals, spender, amount, until }], foreign, more }.
 * foreign: coins with code of their own. Anybody can write one that claims anything, so they are only counted.
 * more: coins and pairs that were not looked at. until: a ledger, or null.
 */
export async function readOpen(testnet, payer, pairs) {
  const tokens = [...new Set(pairs.map(({ token }) => token))].sort((a, b) => (b === XLM) - (a === XLM));
  const asked = tokens.slice(0, COINS);
  const builtIn = await builtInOf(testnet, asked);
  // Only the account itself can have put these here, so nobody else can crowd one out.
  const own = pairs.filter(({ token }) => builtIn.has(token));
  const looked = await Promise.all(
    own.slice(0, LISTED).map(async ({ token, spender }) => {
      const amount = await payer.allowance(token, spender);
      if (!amount) return null;
      const [{ symbol, decimals }, until] = await Promise.all([readToken(testnet, token), readEnd(testnet, token, payer.address, spender)]);
      return { token, symbol, decimals, spender, amount, until };
    }),
  );
  return {
    open: looked.filter(Boolean),
    foreign: asked.length - builtIn.size,
    more: tokens.length - asked.length + Math.max(0, own.length - LISTED),
  };
}
