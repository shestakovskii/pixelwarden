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

const LANES = ["before", "guarded", "plain"];
/** Every step of both recorded runs. */
export const RECORDED = [...recordedStory.steps, ...recordedRules.steps];

/** The code that the demo shop shows its customers. */
export const fetchShownWasm = () => fetchBytes(reviewedUrl);

/** The same payment on one of three ways: what stands in its way is known, what became of it comes with that step. */
function laneItem(lane, step) {
  const outcome = step && (step.reason ? "kept" : "gone");
  const item = element("li", "", { class: outcome ?? "", "data-metal": "" });
  const answer = element("b", "5 XLM");
  if (step) answer.append(" ", element("span", t(`story.lane.${outcome}`)));
  item.append(answer, element("span", t(`story.lane.${lane}`)), element("small", t(`story.how.${lane}`)));
  return item;
}

/** wire: see wire.js. The recorded run is played on it by the lever, the live one from here. */
export function createStory({ testnet, tripwire, wire, onStep, onDone, onRun }) {
  createRun({
    nodes: { section: $("story"), button: $("play"), list: $("steps"), note: $("story-note") },
    texts: "story.step",
    codes: true,
    recorded: recordedStory,
    async *play({ ask }) {
      const [reviewedWasm, replacementWasm] = await Promise.all([reviewedUrl, replacementUrl].map(fetchBytes));
      yield* playStory(testnet, { tripwire, reviewedWasm, replacementWasm, beforeSwap: () => ask("hero.lever", "story.yourTurn") });
    },
    onShow(steps, failed) {
      if (steps !== recordedStory.steps) wire.show(steps.at(-1)?.id);
      // Until a live run has begun the lever says it all. Why one has stopped is said nowhere else.
      $("story-note").hidden = !failed && (!steps.length || steps === recordedStory.steps);
      $("lever").setAttribute("aria-disabled", String($("play").disabled)); // it presses that button, see lever.js
      $("lanes").replaceChildren(...LANES.map((lane) => laneItem(lane, steps.find((step) => step.lane === lane))));
    },
    onStep,
    onDone,
    onRun,
  });
}

export function createRules({ testnet, tripwire, onStep, onDone, onRun }) {
  createRun({
    nodes: { section: $("rules-run"), button: $("rules-play"), list: $("rules-steps"), status: $("rules-status"), note: $("rules-note") },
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
