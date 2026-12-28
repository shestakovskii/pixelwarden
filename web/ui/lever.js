// The lever on the first page: the visitor swaps the shop's code himself and sees the payment bounce.
// Nothing is sent from here. It plays back the recorded transactions, says so and links every one of them.
import recorded from "../recorded-run.json";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { explorerLink } from "./run-view.js";
import { status } from "./status.js";

const BOUNCE = 1100; // ms from the swap to the payment that is refused
const READ = 3200; // ms to read one step when it plays by itself
const WHOLE = ["approved", "paid", "swapped", "refused", "plain"];

const day = recorded.recordedAt.slice(0, 10);
const step = (id) => recorded.steps.find((one) => one.id === id);
const code = (id) => step(id).wasmHash.slice(0, 8);

/** onStep(good): something was let through (true) or stopped (false). onSwap(lever): the lever went down. */
export function createLever({ onStep, onSwap }) {
  const lever = $("lever");
  const play = $("lever-play");
  let shown = null; // the step on the page; null: the lever waits for a hand
  let playing = false;
  let timer = 0;

  function render() {
    const swapped = lever.getAttribute("aria-checked") === "true";
    const chip = status(swapped ? "bad" : "ok", t("story.code", { hash: code(swapped ? "swapped" : "approved") }), t(swapped ? "status.changed" : "status.same"));
    $("lever-code").replaceChildren(chip);
    const soft = (text) => element("span", text, { class: "optional" });
    $("lever-text").replaceChildren(
      ...(shown
        ? [t(`story.step.${shown}`), " ", explorerLink(t("story.transaction"), `tx/${step(shown).tx}`), " ", soft(`${t("story.mode.recorded")} ${day}`)]
        : [t("hero.lever.hint"), " ", soft(t("hero.lever.replay", { day }))]),
    );
    $("lever-text").classList.toggle("error", shown === "refused" || shown === "plain");
    const caption = playing ? "hero.play.stop" : "hero.play";
    play.dataset.i18n = caption;
    play.textContent = t(caption);
  }

  function show(id) {
    shown = id;
    const down = Boolean(id) && WHOLE.indexOf(id) >= WHOLE.indexOf("swapped");
    if (down && lever.getAttribute("aria-checked") !== "true") onSwap(lever);
    lever.setAttribute("aria-checked", String(down));
    render();
    if (id === "paid") onStep(true);
    if (id === "refused") onStep(false);
  }

  function stop() {
    clearTimeout(timer);
    playing = false;
  }

  function playFrom(i) {
    show(WHOLE[i]);
    timer = setTimeout(() => {
      if (i + 1 < WHOLE.length) return playFrom(i + 1);
      stop();
      render(); // the last sentence stays
    }, READ);
  }

  lever.addEventListener("click", () => {
    stop();
    if (lever.getAttribute("aria-checked") === "true") return show(null);
    show("swapped");
    timer = setTimeout(() => show("refused"), BOUNCE);
  });
  play.addEventListener("click", () => {
    const now = playing;
    stop();
    if (now) return show(null);
    playing = true;
    playFrom(0);
  });
  window.addEventListener("pw:locale", render);
  render();
}
