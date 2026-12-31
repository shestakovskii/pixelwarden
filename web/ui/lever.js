// The lever between the payer and the shop: the visitor swaps the shop's code himself and sees the payment bounce.
// Nothing is sent from here. It plays back the recorded transactions, says so and links every one of them.
// While the story runs live, the lever only shows where the live run is; a press goes to the button of that run.
import recorded from "../recorded-run.json";
import { choices } from "./choices.js";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { LEVERS } from "./levers.js";
import { explorerLink, isHarm } from "./run-view.js";
import { status } from "./status.js";

const BOUNCE = 1100; // ms from the swap to the payment that is refused
const READ = 3600; // ms to read one step when it plays by itself
const WHOLE = ["approved", "paid", "swapped", "refused", "plain"];
const SWAPPED = ["swapped", "refused", "refusedEarly", "plain"]; // the shop has code nobody approved
const AGREED = ["reapproved", "paidAgain"]; // ...until the payer approves that code too

const day = recorded.recordedAt.slice(0, 10);
const step = (id) => recorded.steps.find((one) => one.id === id);
const code = (id) => step(id).wasmHash.slice(0, 8);

/** wire: see wire.js. onStep(step): money was let through or stopped. onSwap(lever): the lever went down. */
export function createLever({ wire, onStep, onSwap }) {
  const lever = $("lever");
  const play = $("lever-play");
  const caption = play.querySelector("[data-i18n]");
  let shown = null; // the recorded step on the page; null: the lever waits for a hand
  let playing = false;
  let timer = 0;
  let live = null; // the last step of a live run; "" before the first
  let held = false; // a live run is under way
  const paint = () => (lever.querySelector("svg").innerHTML = LEVERS[choices.lever]);
  choices.addEventListener("change", paint);
  paint();

  const isDown = () => lever.getAttribute("aria-checked") === "true";

  function render() {
    const down = isDown();
    const agreed = AGREED.includes(live?.id);
    const state = agreed ? "status.approved" : down ? "status.changed" : "status.same";
    $("lever-code").replaceChildren(status(down && !agreed ? "bad" : "ok", t("story.code", { hash: code(down ? "swapped" : "approved") }), t(state)));
    const soft = (text) => element("span", text, { class: "optional" });
    // That the money stayed is said large over the lever, see wire.js; here is why.
    const sentence = ({ id, tx, reason }, mode) => [t(reason ? `refusal.${reason}` : `story.step.${id}`), " ", ...(tx ? [explorerLink(t("story.transaction"), `tx/${tx}`), " "] : []), soft(mode)];
    const now = live === null ? shown : live.id;
    $("lever-text").replaceChildren(
      ...(live === null
        ? shown
          ? sentence(step(shown), `${t("story.mode.recorded")} ${day}`)
          : [t("hero.lever.hint"), " ", soft(t("hero.lever.replay", { day }))]
        : live
          ? sentence(live, t("story.mode.live"))
          : [t("story.preparing")]),
    );
    $("lever-text").classList.toggle("error", now === "plain");
    caption.dataset.i18n = playing ? "hero.play.stop" : "hero.play";
    caption.textContent = t(caption.dataset.i18n);
    play.classList.toggle("is-playing", playing);
    const word = down ? "hero.lever.back" : "hero.lever";
    $("lever-word").dataset.i18n = word;
    $("lever-word").textContent = t(word);
    play.disabled = held;
    if (live === null) wire.show(shown ?? "approved");
  }

  function pull(down) {
    if (down && !isDown()) onSwap(lever);
    lever.setAttribute("aria-checked", String(down));
  }

  function show(id) {
    live = null;
    shown = id;
    pull(SWAPPED.includes(id));
    render();
    wire.move(id);
    if (["paid", "refused", "plain"].includes(id)) onStep(step(id));
    // Nobody reads the rest while the five steps are still playing.
    if (id === "plain" || (id === "refused" && !playing)) wire.tell();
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
    if (held) return $("play").click();
    stop();
    if (isDown()) return show(null);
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

  return {
    /** A live run begins (true) or is over (false). */
    hold(now) {
      held = now;
      if (now) {
        stop();
        live = "";
        shown = null;
        pull(false);
        wire.move(null);
        wire.tell();
      } else if (!live) live = null; // it stopped before the first step
      render();
    },
    /** A step of the live run. */
    follow(next) {
      live = next;
      pull([...SWAPPED, ...AGREED].includes(next.id));
      wire.move(next.id);
      render();
    },
  };
}
