// What a payer has set for one contract besides its code: limits, and the next version accepted in advance.
import { args, toHex } from "./network.js";

/** 12345678n with 7 decimals is "1.2345678". Nothing is rounded. */
export function formatAmount(units, decimals) {
  const digits = String(units < 0n ? -units : units).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const rest = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return `${units < 0n ? "-" : ""}${whole}${rest && `.${rest}`}`;
}

/** Has the end time of these limits passed? now: in seconds. */
export const hasEnded = (limits, now = Date.now() / 1000) => limits?.until != null && Number(limits.until) <= now;

/**
 * What the contract still lets through today, by limits as it keeps them. Null: there is no limit for a day.
 * now: in seconds. An end that has passed lets nothing through.
 */
export function leftToday(limits, spent, now = Date.now() / 1000) {
  if (hasEnded(limits, now)) return 0n;
  if (limits?.per_day == null) return null;
  return spent < limits.per_day ? limits.per_day - spent : 0n;
}

/** The contract keeps seconds, and any number of them. Later than a calendar can say: the last day it knows. */
export function toMoment(seconds) {
  const [day, time] = new Date(Math.min(Number(seconds) * 1000, 8.64e15)).toISOString().replace(/^\+0*/, "").split("T");
  return time.startsWith("00:00") ? day : `${day} ${time.slice(0, 5)} UTC`;
}

/** The name comes from the token itself, so it is kept short. The native token of Stellar calls itself "native". */
export async function readToken(testnet, token) {
  const [symbol, decimals] = await Promise.all([testnet.read(token, "symbol"), testnet.read(token, "decimals")]);
  return { symbol: symbol === "native" ? "XLM" : String(symbol).slice(0, 12), decimals: Number(decimals) };
}

/** { limits: { token, perPayment, perDay, spent, until } or null, next: { wasmHash, from } or null }. Amounts are texts such as "5 XLM". */
export async function readTerms(testnet, tripwire, owner, target) {
  const [limits, spent, next] = await testnet.read(tripwire, "terms", args.address(owner), args.address(target));
  const seen = { limits: null, next: null };
  if (next) seen.next = { wasmHash: toHex(next.wasm_hash), from: next.not_before > 0n ? toMoment(next.not_before) : null };
  if (limits) {
    const { symbol, decimals } = await readToken(testnet, limits.token);
    const amount = (units) => (units == null ? null : `${formatAmount(units, decimals)} ${symbol}`);
    seen.limits = {
      token: symbol,
      perPayment: amount(limits.per_payment),
      perDay: amount(limits.per_day),
      spent: amount(spent),
      until: limits.until == null ? null : toMoment(limits.until),
    };
  }
  return seen;
}

/**
 * "1.5" and "1,5" with 7 decimals are 15000000n. null: not an amount, or finer than the token can be divided.
 * "1,000" is a thousand for some and one for others, so it is no amount at all.
 */
export function parseAmount(text, decimals) {
  if (/^[1-9]\d{0,2},\d{3}$/.test(text.trim())) return null;
  const match = /^(\d{1,15})(?:[.,](\d+))?$/.exec(text.trim());
  if (!match || (match[2]?.length ?? 0) > decimals) return null;
  return BigInt(match[1] + (match[2] ?? "").padEnd(decimals, "0"));
}
