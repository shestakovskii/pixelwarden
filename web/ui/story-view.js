import { TESTNET } from "../../src/network.js";
import { playStory } from "../../src/story.js";
import recorded from "../recorded-run.json";
import reviewedUrl from "../../wasm/demo_till.wasm?url";
import replacementUrl from "../../wasm/demo_till_swapped.wasm?url";
import { $, element } from "./dom.js";
import { failure } from "./failure.js";
import { t } from "./i18n/i18n.js";
import { status, statusRow } from "./status.js";

const WIRE = {
  approved: ["ok", "approved"],
  paid: ["ok", "approved"],
  swapped: ["tripped", "changed"],
  refused: ["tripped", "changed"],
  refusedEarly: ["tripped", "changed"],
  reapproved: ["ok", "reapproved"],
  paidAgain: ["ok", "reapproved"],
};

export const explorerLink = (text, path) =>
  element("a", text, { href: `${TESTNET.explorer}/${path}`, target: "_blank", rel: "noopener" });

async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** The code that the demo shop shows its customers. */
export const fetchShownWasm = () => fetchBytes(reviewedUrl);

function stepItem(step) {
  const item = element("li");
  item.append(element("span", t(`story.step.${step.id}`)));
  if (step.tx) item.append(explorerLink(t("story.transaction"), `tx/${step.tx}`));
  if (step.wasmHash) item.append(element("code", t("story.code", { hash: step.wasmHash })));
  if (step.reason) {
    item.className = "refused";
    item.append(statusRow([status("bad", t("story.refused"), step.reason)]));
  }
  return item;
}

/** The story of one swap: first a recorded run, then a live one on request. */
export function createStory({ testnet, tripwire, onStep, onDone, onRun }) {
  const day = recorded.recordedAt.slice(0, 10);
  const record = { steps: recorded.steps, wire: "refused", live: false };
  let state = { ...record, note: ["story.recorded", { day }], button: "story.run", running: false, failed: false };

  function render() {
    const [wire, label] = WIRE[state.wire] ?? ["idle", "idle"];
    $("wire").dataset.state = wire;
    $("wire-label").textContent = t(`story.wire.${label}`);
    $("steps").replaceChildren(...state.steps.map(stepItem));
    $("story-status").replaceChildren(
      status(state.running ? "live" : "info", t(state.live ? "story.mode.live" : "story.mode.recorded"), state.live ? "testnet" : day),
    );
    $("story-note").textContent = t(...state.note);
    $("story-note").classList.toggle("error", state.failed);
    // The label is a span inside the button: the metal rim lives next to it.
    const caption = $("play").querySelector("span");
    caption.dataset.i18n = state.button;
    caption.textContent = t(state.button);
    $("play").disabled = state.running;
    $("story").classList.toggle("is-running", state.running);
    $("story-note").classList.toggle("shimmer", state.running);
  }

  const show = (changes) => {
    state = { ...state, ...changes };
    render();
  };

  async function run() {
    show({
      steps: [],
      wire: null,
      note: ["story.preparing"],
      button: "story.running",
      running: true,
      failed: false,
      live: true,
    });
    onRun(true);
    try {
      const [reviewedWasm, replacementWasm] = await Promise.all(
        [reviewedUrl, replacementUrl].map(fetchBytes),
      );
      for await (const step of playStory(testnet, { tripwire, reviewedWasm, replacementWasm })) {
        show({ steps: [...state.steps, step], wire: step.id, note: ["story.live"] });
        onStep(step);
      }
      show({ note: ["story.done"] });
      onDone();
    } catch (error) {
      const note = failure("story.failed", error);
      show({ note, failed: true, ...(!state.steps.length && record) }); // with nothing to show, the recorded run comes back
    } finally {
      show({ button: "story.again", running: false });
      onRun(false);
    }
  }

  $("play").addEventListener("click", run);
  window.addEventListener("pw:locale", render);
  render();
}
