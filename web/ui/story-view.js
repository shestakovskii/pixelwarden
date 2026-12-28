// The story of one swap, and the payer's own rules. Both play on testnet in the visitor's browser.
import { playRules } from "../../src/rules.js";
import { playStory } from "../../src/story.js";
import recordedRules from "../recorded-rules.json";
import recordedStory from "../recorded-run.json";
import reviewedUrl from "../../wasm/demo_till.wasm?url";
import replacementUrl from "../../wasm/demo_till_swapped.wasm?url";
import nextUrl from "../../wasm/demo_vault_next.wasm?url";
import vaultUrl from "../../wasm/demo_vault.wasm?url";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createRun, fetchBytes } from "./run-view.js";

const WIRE = {
  approved: ["ok", "approved"],
  paid: ["ok", "approved"],
  swapped: ["tripped", "changed"],
  refused: ["tripped", "changed"],
  refusedEarly: ["tripped", "changed"],
  plain: ["tripped", "changed"],
  reapproved: ["ok", "reapproved"],
  paidAgain: ["ok", "reapproved"],
};
const LANES = ["before", "guarded", "plain"];

/** The code that the demo shop shows its customers. */
export const fetchShownWasm = () => fetchBytes(reviewedUrl);

/** What became of the same payment on one of three ways. Before that step: an empty place. */
function laneItem(lane, step) {
  const outcome = step && (step.reason ? "kept" : "gone");
  const item = element("li", "", { class: outcome ?? "" });
  const answer = element("b", step ? "5 XLM" : "...");
  if (step) answer.append(" ", element("span", t(`story.lane.${outcome}`)));
  item.append(answer, element("span", t(`story.lane.${lane}`)));
  return item;
}

export function createStory({ testnet, tripwire, onStep, onDone, onRun }) {
  createRun({
    nodes: { section: $("story"), button: $("play"), list: $("steps"), status: $("story-status"), note: $("story-note") },
    texts: "story.step",
    codes: true,
    recorded: recordedStory,
    async *play({ ask }) {
      const [reviewedWasm, replacementWasm] = await Promise.all([reviewedUrl, replacementUrl].map(fetchBytes));
      yield* playStory(testnet, { tripwire, reviewedWasm, replacementWasm, beforeSwap: () => ask("hero.lever", "story.yourTurn") });
    },
    onShow(steps) {
      // The recorded story stays at its point: the code was swapped, the payment refused.
      const last = steps === recordedStory.steps ? "refused" : steps.at(-1)?.id;
      const [wire, label] = WIRE[last] ?? ["idle", "idle"];
      $("wire").dataset.state = wire;
      $("wire-label").textContent = t(`story.wire.${label}`);
      $("lanes").replaceChildren(...LANES.map((lane) => laneItem(lane, steps.find((step) => step.lane === lane))));
    },
    onStep,
    onDone,
    onRun,
  });
}

export function createRules({ testnet, tripwire, onStep, onDone, onRun }) {
  createRun({
    nodes: { section: $("rules"), button: $("rules-play"), list: $("rules-steps"), status: $("rules-status"), note: $("rules-note") },
    texts: "rules.step",
    recorded: recordedRules,
    async *play() {
      const [vaultWasm, nextWasm] = await Promise.all([vaultUrl, nextUrl].map(fetchBytes));
      yield* playRules(testnet, { tripwire, vaultWasm, nextWasm });
    },
    onStep,
    onDone,
    onRun,
  });
}
