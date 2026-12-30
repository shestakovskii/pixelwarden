/**
 * What the passport says about the code. Bad news goes first.
 * approval: what the contract says about this payer, or undefined. same: is it the visitor's file? null: there is none to compare.
 */
export function passportVerdict(approval, same) {
  if (approval !== "Changed" && same === false) return "otherFile";
  if (approval) return approval;
  return same ? "sameFile" : "found";
}
