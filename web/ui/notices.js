// Messages in the corner of the page. An alarm stays until it is closed, the rest leave by themselves.
import { element, pixels } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { spin } from "./spin.js";
import { statusIcon } from "./status.js";

const STAY = 7000; // ms
const PICTURE = 120; // px
const MOST = 3; // on screen at once; alarms are never pushed out
const CROSS = "M1 1h2v1h1v1h1V2h1V1h2v2H7v1H6v1h1v1h1v2H6V7H5V6H4v1H3v1H1V6h1V5h1V4H2V3H1z";

const writers = new Set(); // an open message follows the language of the page
window.addEventListener("pw:locale", () => writers.forEach((write) => write()));

// It is on the page before the first message, or screen readers would miss that one.
const list = element("div", "", { id: "notices", "aria-live": "polite" });

/** A modal dialog makes the rest of the page dead, so the messages have to live inside the open one. */
export function settleNotices() {
  const host = document.querySelector("dialog[open]") ?? document.body;
  if (list.parentNode !== host) host.append(list);
}
settleNotices();

function startTimer(node, leave) {
  let left = STAY;
  let started = 0;
  let timer = 0;
  // Nobody should have to read or press against the clock.
  let held = 0; // by the pointer, by the focus, or by both
  const run = () => {
    started = performance.now();
    timer = setTimeout(leave, left);
    node.classList.remove("is-paused");
  };
  const hold = () => {
    if (held++) return;
    clearTimeout(timer);
    left = Math.max(left - (performance.now() - started), 1500);
    node.classList.add("is-paused");
  };
  const free = () => {
    if (!--held) run();
  };
  node.addEventListener("pointerenter", hold);
  node.addEventListener("pointerleave", free);
  node.addEventListener("focusin", hold);
  node.addEventListener("focusout", free);
  node.style.setProperty("--stay", `${STAY}ms`);
  run();
  return () => clearTimeout(timer);
}

/**
 * kind: "info", "ok" or "bad" (an alarm). text: the arguments of t(), or a function that gives the words.
 * action: { label, run } (label: a key of t()) adds a button that also closes the message.
 * thing: { rarity, turns, draw(canvas, turn) } shows what it is about, turning if it can. Gives back a function that takes the message away.
 */
export function notify(kind, text, action = null, thing = null) {
  settleNotices();
  const node = element("div", "", { class: `notice ${kind}`, ...(kind === "bad" && { role: "alert" }), ...(thing && { "data-rarity": thing.rarity }) });
  let stop = () => {};
  let turning = null;
  const leave = () => {
    stop();
    turning?.stop();
    writers.delete(write);
    node.remove();
  };
  const words = element("p");
  const act = action && element("button", "", { type: "button", class: "quiet" });
  act?.addEventListener("click", () => {
    action.run(); // first, so that a window it opens knows where the focus was
    leave();
  });
  const close = element("button", "", { type: "button", class: "close" });
  close.append(pixels(CROSS));
  close.addEventListener("click", leave);
  node.append(statusIcon(kind), words, ...(act ? [act] : []), close);
  if (thing) {
    const picture = element("canvas", "", { class: "notice-thing", "aria-hidden": "true", width: PICTURE, height: PICTURE });
    if (thing.turns) turning = spin((turn) => thing.draw(picture, turn));
    else thing.draw(picture);
    node.prepend(picture);
  }
  const write = () => {
    words.textContent = typeof text === "function" ? text() : t(...text);
    if (act) act.textContent = t(action.label);
    close.setAttribute("aria-label", t("notice.close"));
  };
  write();
  writers.add(write);

  const passing = list.querySelector(".notice:not(.bad)");
  if (list.childElementCount >= MOST) passing?.querySelector(".close").click();
  list.append(node);
  if (kind !== "bad") stop = startTimer(node, leave);
  return leave;
}
