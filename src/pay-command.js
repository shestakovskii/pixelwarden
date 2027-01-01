// What `npm run pay` does, step by step. The approval names the whole hash, so nobody approves by accident.
import { readKeepers } from "./history.js";
import { XLM, changedLimits } from "./payer.js";
import { readPassport } from "./passport.js";
import { formatAmount, parseAmount } from "./terms.js";

const DECIMALS = 7;
export const xlm = (units) => `${formatAmount(units, DECIMALS)} XLM`;
export const PAID = 0;
export const WRONG = 1;
export const REFUSED = 2;

/** "5" as units. Not an amount above zero: throws. */
function unitsOf(text, what) {
  const units = parseAmount(text, DECIMALS);
  if (!units) throw new Error(`${what}: write an amount above zero, such as 5 or 1.5`);
  return units;
}

/** Everything is read before anything is sent, so a wrong amount does not leave half of the work done. */
export function readOptions({ contract, amount, approve, perPayment, perDay, noLimits = false }) {
  if (approve !== undefined && !/^[0-9a-f]{64}$/i.test(approve)) throw new Error("--approve: write the whole hash of the code, 64 characters");
  if (noLimits && (perPayment ?? perDay) !== undefined) throw new Error("--no-limits does not go together with a limit");
  const limits = (perPayment ?? perDay) === undefined ? null : {
    perPayment: perPayment === undefined ? null : unitsOf(perPayment, "--per-payment"),
    perDay: perDay === undefined ? null : unitsOf(perDay, "--per-day"),
  };
  return { contract, amount: amount === undefined ? null : unitsOf(amount, "Amount"), approve: approve?.toLowerCase() ?? null, limits, noLimits };
}

/**
 * payer: see payer.js. words: the English texts, for what a refusal means. say(line): prints. link(tx): where to see it.
 * Gives PAID when all that was asked for is done, or REFUSED.
 */
export async function runPay({ payer, words, say, link }, { contract, amount, approve, limits, noLimits }) {
  const { server } = payer.testnet;
  const passport = await readPassport(server, contract);
  say(`Contract  ${contract}`);
  if (!passport.wasmHash) return refuse("NotWasmContract", null);
  say(`Its code  ${passport.wasmHash}`);
  say(`Source    ${passport.repo ? `https://github.com/${passport.repo} (says the code itself)` : "not named in the code"}`);
  if (passport.kind === "wasm") {
    const { replaceable, keepers } = await readKeepers(server, contract, passport.wasm);
    const who = keepers.map(({ address }) => address).join(", ");
    say(`Replaced  ${!replaceable ? "by nobody: this code has no call for it" : who ? `probably by ${who}` : "by somebody: the code can do it, but does not say who"}`);
  } else say("Replaced  through another contract, which names the code");

  function refuse(reason, tx) {
    say(`\nREFUSED: ${reason}. ${words[`refusal.${reason}`]}`);
    say(words[`remedy.${reason}`]);
    if (tx) say(link(tx));
    return REFUSED;
  }
  /** False when it was refused, which has been said by then. */
  async function done(what, attempt) {
    const { ok, reason, tx } = await attempt;
    if (!ok) return refuse(reason, tx), false;
    say(`\n${what}\n${link(tx)}`);
    return true;
  }

  if (approve && approve !== passport.wasmHash) return refuse("UnexpectedCode", null); // before the limits are touched
  // Limits come before the approval: there is no moment in which the code is approved without them.
  if (limits) {
    const before = (await payer.terms(contract)).limits;
    // Limits for another coin are not ours to replace silently.
    if (before && before.token !== XLM) throw new Error("There are limits in another coin for this contract. Remove them first, with --no-limits");
    // Said before it is signed. With a payment in the same command it is refused: that money had come to an end on purpose.
    const mayDropEnd = () => amount === null && (say(`\n${words["pay.lostEnd"]}`), true);
    const next = changedLimits(before, limits);
    const told = [next.perPayment && `${xlm(next.perPayment)} in one payment`, next.perDay && `${xlm(next.perDay)} in one day`].filter(Boolean);
    if (!(await done(`Limits set: ${told.join(", ")}`, payer.changeLimits(contract, before, limits, mayDropEnd)))) return REFUSED;
  }
  if (approve && !(await done(`Approved: ${approve}`, payer.approve(contract, approve)))) return REFUSED;
  if (noLimits && !(await done("Limits removed", payer.setLimits(contract, null)))) return REFUSED;

  if (amount === null) return PAID;
  const outcome = await payer.pay(contract, amount);
  if (outcome.ok) {
    say(`\nPAID ${xlm(amount)}. The code was the one you approved.\n${link(outcome.tx)}`);
    return PAID;
  }
  refuse(outcome.reason, outcome.tx);
  // Nobody is led to approve code that was swapped: he has to look at it first.
  if (outcome.reason === "NotApproved") {
    say(`\nTo approve the code that runs there now:\nnpm run pay -- ${contract} ${formatAmount(amount, DECIMALS)} --approve ${passport.wasmHash}`);
  }
  return REFUSED;
}
