// What the contract asks before it moves money, in the order of guarded_transfer in contracts/tripwire/src/lib.rs.
// The first "no" stops the payment. The page, the README and their tests all take the errors from here.
import { TRIPWIRE_ERRORS } from "./network.js";

/** stops: the errors that a "no" ends with. limits: asked only when the payer has set limits. */
export const QUESTIONS = [
  { id: "amount", stops: ["InvalidAmount"] },
  { id: "approved", stops: ["NotApproved"] },
  { id: "code", stops: ["CodeChanged", "NextTooEarly"] },
  { id: "open", stops: ["Expired"], limits: true },
  { id: "coin", stops: ["OtherToken"], limits: true },
  { id: "payment", stops: ["OverPaymentLimit"], limits: true },
  { id: "day", stops: ["OverDayLimit"], limits: true },
];

const asked = new Set(QUESTIONS.flatMap(({ stops }) => stops));
/** The errors of the other functions: approving, setting limits, guarded calls. */
export const ELSEWHERE = Object.values(TRIPWIRE_ERRORS).filter((name) => !asked.has(name));

/**
 * How far a payment came: "yes", "no" or "unasked" for each question. reason: what it was refused with, or null.
 * A reason that is none of these (the wallet holds too little) comes after all of them.
 */
export function answers({ reason = null, limited }) {
  const end = QUESTIONS.findIndex(({ stops }) => stops.includes(reason));
  return QUESTIONS.map(({ limits }, i) => {
    if (i === end) return "no";
    return (end >= 0 && i > end) || (limits && !limited && end < 0) ? "unasked" : "yes";
  });
}
