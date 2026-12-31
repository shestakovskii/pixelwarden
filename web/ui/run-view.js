// A list of real transactions: first a recorded run, then a live one on request. The story and the payer's rules use it.
import { TESTNET } from "../../src/network.js";
import { element } from "./dom.js";
import { failure } from "./failure.js";
import { t } from "./i18n/i18n.js";
import { status, statusRow } from "./status.js";

const TURN = 30; // seconds the visitor has for his turn

/** Red is only what does harm: the swap itself, and money that is lost. A refusal is the protection at work. */
export const isHarm = ({ id }) => ["swapped", "plain", "swept"].includes(id);
/** What the warden does about a step. */
export const reactionTo = (step) => (step.reason ? "held" : isHarm(step) ? "harm" : "ok");

export const explorerLink = (text, path, { explorer } = TESTNET) =>
  element("a", text, { href: `${explorer}/${path}`, target: "_blank", rel: "noopener" });

export async function fetchBytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TESTNET.patience) });
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * One step of a list. texts: where its sentence is, such as "story.step"; the step itself fills the {places} in it.
 * codes: show the hash of the code. waits: it has not come yet. It is there too, dimmed: the page is never empty, and
 * nothing moves when it comes.
 */
export function stepItem(texts, step, { codes = false, waits = false } = {}) {
  const item = element("li", "", codes ? { "data-metal": "" } : {});
  item.append(element("span", t(`${texts}.${step.id}`, step)));
  if (step.tx) item.append(explorerLink(t("story.transaction"), `tx/${step.tx}`));
  if (codes && step.wasmHash) item.append(element("code", t("story.code", { hash: step.wasmHash.slice(0, 8) }), { title: step.wasmHash }));
  if (step.reason) {
    if (!waits) item.className = "held";
    item.append(statusRow([status("held", t("story.refused"), step.reason)]));
  }
  if (isHarm(step) && !waits) item.className = "harm";
  item.classList.toggle("waiting", waits);
  if (waits) item.setAttribute("aria-hidden", "true"); // read aloud it would sound as if it had happened
  return item;
}

/**
 * nodes: { section, button, list, note } and, where nothing else says whether it is live, status. texts: where the sentences of the steps are, such as "story.step".
 * codes: show the hash of the code under a step. play({ ask }): the live run, yields steps. ask(button, note) hands the
 * button to the visitor and waits for a press, but not for ever.
 * onShow(steps, failed): the list has changed. onStep(step), onDone(), onRun(now): only of a live run.
 */
export function createRun({ nodes, texts, codes = false, recorded, play, onShow, onStep, onDone, onRun }) {
  const day = recorded.recordedAt.slice(0, 10);
  const record = { steps: recorded.steps, live: false };
  const aloud = element("p", "", { class: "sr-only", role: "status" });
  nodes.note.after(aloud);
  let answer = null; // set while it is the visitor's turn
  let state = { ...record, note: ["story.recorded", { day }], button: "story.run", running: false, failed: false };

  function render() {
    const { steps } = state;
    nodes.list.replaceChildren(...recorded.steps.map((known, i) => stepItem(texts, steps[i] ?? known, { codes, waits: i >= steps.length })));
    if (state.running) nodes.list.children[steps.length]?.classList.add("next");
    nodes.status?.replaceChildren(
      status(state.running ? "live" : "info", t(state.live ? "story.mode.live" : "story.mode.recorded"), state.live ? "testnet" : day),
    );
    nodes.note.textContent = t(...state.note);
    nodes.note.classList.toggle("error", state.failed);
    nodes.note.classList.toggle("shimmer", state.running);
    // The label is a span inside the button: the metal rim lives next to it.
    const caption = nodes.button.querySelector("span");
    caption.dataset.i18n = state.button;
    caption.textContent = t(state.button);
    nodes.button.disabled = state.running && !answer;
    nodes.section.classList.toggle("is-running", state.running);
    onShow?.(state.steps, state.failed);
  }

  const show = (changes) => {
    state = { ...state, ...changes };
    render();
  };

  /** The visitor's turn. Whoever does not press has watched long enough: it goes on by itself. */
  function ask(button, note) {
    return new Promise((resolve) => {
      let left = TURN;
      const timer = setInterval(() => (--left ? tell() : answer()), 1000);
      // Only the note changes: a new list every second would take the focus from whoever reads a link in it.
      const tell = () => {
        state.note = [note, { left }];
        nodes.note.textContent = t(...state.note);
      };
      answer = () => {
        clearInterval(timer);
        answer = null;
        aloud.textContent = "";
        show({ button: "story.running", note: ["story.live"] });
        resolve();
      };
      show({ button, note: [note, { left }] });
      aloud.textContent = t(note, { left }); // read aloud once, not every second
    });
  }

  async function run() {
    show({ steps: [], note: ["story.preparing"], button: "story.running", running: true, failed: false, live: true });
    onRun(true);
    try {
      for await (const step of play({ ask })) {
        show({ steps: [...state.steps, step], note: ["story.live"] });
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

  nodes.button.addEventListener("click", () => (answer ? answer() : run()));
  window.addEventListener("pw:locale", render);
  render();
}
