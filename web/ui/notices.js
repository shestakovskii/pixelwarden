// Messages in the corner of the page. An alarm stays until it is closed, the rest leave by themselves.
import { element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { statusIcon } from "./status.js";

const STAY = 7000; // ms
const MOST = 3; // on screen at once; alarms are never pushed out

let list = null;

/** A modal dialog makes the rest of the page dead, so the messages have to live inside the open one. */
function settle() {
  if (!list) {
    list = element("div", "", { id: "notices", "aria-live": "polite" });
    document.addEventListener("close", settle, true); // "close" of a dialog does not bubble
  }
  const host = document.querySelector("dialog[open]") ?? document.body;
  if (list.parentNode !== host) host.append(list);
}

function startTimer(node, leave) {
  let left = STAY;
  let started = 0;
  let timer = 0;
  const run = () => {
    clearTimeout(timer);
    started = performance.now();
    timer = setTimeout(leave, left);
    node.classList.remove("is-paused");
  };
  const pause = () => {
    clearTimeout(timer);
    left = Math.max(left - (performance.now() - started), 1500);
    node.classList.add("is-paused");
  };
  // Nobody should have to read or press against the clock.
  node.addEventListener("pointerenter", pause);
  node.addEventListener("pointerleave", run);
  node.addEventListener("focusin", pause);
  node.addEventListener("focusout", run);
  node.style.setProperty("--stay", `${STAY}ms`);
  run();
  return () => clearTimeout(timer);
}

/**
 * kind: "info", "ok" or "bad" (an alarm). text: already translated.
 * action: { label, run } adds a button that also closes the message.
 */
export function notify(kind, text, action = null) {
  settle();
  const node = element("div", "", { class: `notice ${kind}`, ...(kind === "bad" && { role: "alert" }) });
  let stop = () => {};
  const leave = () => {
    stop();
    node.remove();
  };
  const body = element("p", text);
  node.append(statusIcon(kind), body);
  if (action) {
    const button = element("button", action.label, { type: "button", class: "quiet" });
    button.addEventListener("click", () => {
      leave();
      action.run();
    });
    node.append(button);
  }
  const close = element("button", "", { type: "button", class: "close", "aria-label": t("notice.close") });
  close.addEventListener("click", leave);
  node.append(close);

  const passing = [...list.querySelectorAll(".notice:not(.bad)")];
  if (list.childElementCount >= MOST) passing[0]?.querySelector(".close").click();
  list.append(node);
  if (kind !== "bad") stop = startTimer(node, leave);
}
