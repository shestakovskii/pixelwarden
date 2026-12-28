// A list of real transactions: first a recorded run, then a live one on request. The story and the payer's rules use it.
import { TESTNET } from "../../src/network.js";
import { element } from "./dom.js";
import { failure } from "./failure.js";
import { t } from "./i18n/i18n.js";
import { status, statusRow } from "./status.js";

export const explorerLink = (text, path) =>
  element("a", text, { href: `${TESTNET.explorer}/${path}`, target: "_blank", rel: "noopener" });

export async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * nodes: { section, button, list, status, note }. texts: where the sentences of the steps are, such as "story.step".
 * codes: show the hash of the code under a step. play(): the live run, yields steps.
 * onShow(steps): the list has changed. onStep(step), onDone(), onRun(now): only of a live run.
 */
export function createRun({ nodes, texts, codes = false, recorded, play, onShow, onStep, onDone, onRun }) {
  const day = recorded.recordedAt.slice(0, 10);
  const record = { steps: recorded.steps, live: false };
  let state = { ...record, note: ["story.recorded", { day }], button: "story.run", running: false, failed: false };

  function stepItem(step) {
    const item = element("li");
    item.append(element("span", t(`${texts}.${step.id}`)));
    if (step.tx) item.append(explorerLink(t("story.transaction"), `tx/${step.tx}`));
    if (codes && step.wasmHash) item.append(element("code", t("story.code", { hash: step.wasmHash })));
    if (step.reason) {
      item.className = "refused";
      item.append(statusRow([status("bad", t("story.refused"), step.reason)]));
    }
    return item;
  }

  function render() {
    nodes.list.replaceChildren(...state.steps.map(stepItem));
    nodes.status.replaceChildren(
      status(state.running ? "live" : "info", t(state.live ? "story.mode.live" : "story.mode.recorded"), state.live ? "testnet" : day),
    );
    nodes.note.textContent = t(...state.note);
    nodes.note.classList.toggle("error", state.failed);
    nodes.note.classList.toggle("shimmer", state.running);
    // The label is a span inside the button: the metal rim lives next to it.
    const caption = nodes.button.querySelector("span");
    caption.dataset.i18n = state.button;
    caption.textContent = t(state.button);
    nodes.button.disabled = state.running;
    nodes.section.classList.toggle("is-running", state.running);
    onShow?.(state.steps);
  }

  const show = (changes) => {
    state = { ...state, ...changes };
    render();
  };

  async function run() {
    // The list keeps its height while it fills again, or the page would move under the reader.
    nodes.list.style.minHeight = `${nodes.list.offsetHeight}px`;
    show({ steps: [], note: ["story.preparing"], button: "story.running", running: true, failed: false, live: true });
    onRun(true);
    let cut = false; // it stopped on the way: the shorter list keeps the height, or the page would move now
    try {
      for await (const step of play()) {
        show({ steps: [...state.steps, step], note: ["story.live"] });
        onStep(step);
      }
      show({ note: ["story.done"] });
      onDone();
    } catch (error) {
      const note = failure("story.failed", error);
      cut = state.steps.length > 0;
      show({ note, failed: true, ...(!state.steps.length && record) }); // with nothing to show, the recorded run comes back
    } finally {
      if (!cut) nodes.list.style.minHeight = "";
      show({ button: "story.again", running: false });
      onRun(false);
    }
  }

  nodes.button.addEventListener("click", run);
  window.addEventListener("pw:locale", render);
  render();
}
