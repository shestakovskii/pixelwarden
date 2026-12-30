// Which contracts an account has called, and whether the code behind them can change.
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { canReplaceItself } from "./history.js";
import { retryBusy } from "./network.js";
import { readCode } from "./passport.js";

const LOOKED_AT = 200; // operations: the most Horizon gives for one question
const LISTED = 8;
const CALL = "HostFunctionTypeHostFunctionTypeInvokeContract";

/** The address of the contract that an operation called, or null when it did something else. */
function calledIn({ type, function: what, parameters }) {
  if (type !== "invoke_host_function" || what !== CALL || parameters?.[0]?.type !== "Address") return null;
  return scValToNative(xdr.ScVal.fromXDR(parameters[0].value, "base64"));
}

/** The calls that this account made itself in its last 200 operations, the latest first: [{ contractId, parameters, at }]. Null: no such account. */
export async function readCalls({ horizon, patience }, address, fetcher = fetch) {
  const { _embedded } = await retryBusy(async () => {
    const response = await fetcher(`${horizon}/accounts/${address}/operations?order=desc&limit=${LOOKED_AT}`, { signal: AbortSignal.timeout(patience) });
    if (response.status === 404) return {};
    if (!response.ok) throw Object.assign(new Error(`Horizon answered ${response.status}`), { response });
    return response.json();
  });
  if (!_embedded) return null;
  return _embedded.records.flatMap((operation) => {
    // Horizon also lists what others did when it moved money of this account.
    const contractId = operation.source_account === address && calledIn(operation);
    return contractId ? [{ contractId, parameters: operation.parameters, at: operation.created_at }] : [];
  });
}

/**
 * The contracts that this account called itself in its last 200 operations: [{ contractId, count, last }], the latest first.
 * `more`: how many were left out. Gives null when there is no such account.
 */
export async function readCalled(network, address, fetcher) {
  const calls = await readCalls(network, address, fetcher);
  if (!calls) return null;
  const called = new Map();
  for (const { contractId, at } of calls) {
    const known = called.get(contractId);
    if (known) known.count++;
    else called.set(contractId, { contractId, count: 1, last: at });
  }
  const contracts = [...called.values()];
  return { contracts: contracts.slice(0, LISTED), more: Math.max(0, contracts.length - LISTED) };
}

/** Can the code at this address change? "yes", "no", "reference" (another contract decides) or "asset" (built into the network). */
export async function readChangeable(server, contractId) {
  const { kind, wasmHash } = await readCode(server, contractId);
  if (kind !== "wasm") return kind;
  return (await canReplaceItself(await retryBusy(() => server.getContractWasmByHash(wasmHash, "hex")))) ? "yes" : "no";
}
