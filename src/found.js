// What an account has allowed, found on the ledger: the contracts it approved in PixelWarden, and who may take its coins.
import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { readCalls } from "./account.js";
import { readEvents } from "./history.js";
import { args, retryBusy } from "./network.js";
import { readCode } from "./passport.js";
import { readToken } from "./terms.js";

const LISTED = 20; // coins that are looked at, and pairs of them

/** What a call of "approve" names after the owner, or null for any other call. Others may write nonsense there. */
function approvalIn(parameters, owner) {
  try {
    const [, method, from, whom] = parameters.map(({ value }) => scValToNative(xdr.ScVal.fromXDR(value, "base64")));
    return method === "approve" && from === owner && typeof whom === "string" ? whom : null;
  } catch {
    return null;
  }
}

/**
 * { since, approved: [contractId], pairs: [{ token, spender }] }, the latest first. Taken from the events of about a week, `since`
 * says from when on, and from the last 200 operations of the account. An older allowance that was given inside a call of another
 * contract is in neither. Null when isStale() says that nobody waits any more.
 */
export async function readAllowed(testnet, network, tripwire, owner, { isStale, fetcher } = {}) {
  const topic = (name) => [args.symbol(name).toXDR("base64"), args.address(owner).toXDR("base64"), "**"];
  const filters = [
    { type: "contract", topics: [topic("approve")] },
    { type: "contract", contractIds: [tripwire], topics: [topic("approved")] },
  ];
  const [seen, calls] = await Promise.all([readEvents(testnet.server, filters, isStale), readCalls(network, owner, fetcher)]);
  if (!seen) return null;
  const approved = new Set();
  const pairs = new Map();
  const add = (contract, whom) => {
    if (contract === tripwire) approved.add(whom);
    else pairs.set(`${contract} ${whom}`, { token: contract, spender: whom });
  };
  for (const { contractId, topic: names } of seen.events.toReversed()) {
    const whom = scValToNative(names[2]);
    if (typeof whom === "string") add(String(contractId), whom);
  }
  for (const { contractId, parameters } of calls ?? []) {
    const whom = approvalIn(parameters, owner);
    if (whom) add(contractId, whom);
  }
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

/** Something that only calls itself a coin may be gone by now, or never have been one. */
const isBuiltIn = ({ server }, token) =>
  readCode(server, token).then(
    ({ kind }) => kind === "asset",
    (error) => (/Could not obtain|not found/i.test(error.message) ? false : Promise.reject(error)),
  );

/**
 * Which of these pairs are still open: { open: [{ token, symbol, decimals, spender, amount, until }], foreign, more }.
 * foreign: coins with code of their own. Anybody can write one that claims anything, so they are only counted.
 * more: coins and pairs that were not looked at. until: a ledger, or null.
 */
export async function readOpen(testnet, payer, pairs) {
  const tokens = [...new Set(pairs.map(({ token }) => token))];
  const asked = tokens.slice(0, LISTED);
  const answers = await Promise.all(asked.map((token) => isBuiltIn(testnet, token)));
  const builtIn = new Set(asked.filter((_, i) => answers[i]));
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
