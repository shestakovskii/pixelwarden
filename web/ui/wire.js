// The line between the payer and the shop on the page: what state it is in after a step, and the money on it.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createMoney } from "./money.js";

const STATES = {
  ready: ["idle", "idle"],
  approved: ["ok", "approved"],
  paid: ["ok", "approved"],
  swapped: ["tripped", "changed"],
  refused: ["tripped", "changed"],
  refusedEarly: ["tripped", "changed"],
  plain: ["open", "open"], // nobody stands in the way
  reapproved: ["ok", "reapproved"],
  paidAgain: ["ok", "reapproved"],
};
const MONEY = { paid: "paid", paidAgain: "paid", refused: "refused", refusedEarly: "refused", plain: "gone" };

/** show(id): the line as it is after this step. move(id): the money of this step runs once. */
export function createWire() {
  const money = createMoney();
  return {
    show(id) {
      const [state, label] = STATES[id] ?? STATES.ready;
      $("wire").dataset.state = state;
      $("wire-label").textContent = t(`story.wire.${label}`);
    },
    move(id) {
      if (id in MONEY) money.play(MONEY[id]);
      else money.stop();
    },
    /** The rest of the page: what became of the money, and how to see it live. */
    tell: () => $("story").classList.add("is-told"),
  };
}
