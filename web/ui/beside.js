// A window next to the warden. The page behind it rests; he and the header do not: he can be touched and dressed meanwhile.
import { $ } from "./dom.js";

const openers = new WeakMap(); // window -> what had the focus before
const forPage = new WeakSet(); // windows somebody has left for a page: the focus goes there, not back
const openOne = () => document.querySelector("dialog[open]");
/** A menu of the header lies over the window: Escape or a press next to it closes the menu, not the window. */
const menuOpen = () => Boolean(document.querySelector(".opener[aria-expanded='true'], #menu:popover-open"));
const rest = (resting) => {
  for (const part of document.querySelectorAll("main, footer, #rail")) part.inert = resting;
};

function prepare(dialog) {
  dialog.tabIndex = -1;
  dialog.addEventListener("close", () => {
    const isLeft = forPage.delete(dialog);
    if (openOne()) return; // another has taken its place
    rest(false);
    if (isLeft) return;
    const now = document.activeElement;
    if (now && now !== document.body && !dialog.contains(now)) return; // he has gone on already
    const opener = openers.get(dialog);
    opener?.focus({ preventScroll: true });
    // What has opened it may be gone, or shut away in a menu.
    if (opener !== document.body && document.activeElement !== opener) $("profile-open").focus({ preventScroll: true });
  });
}

export function showBeside(dialog) {
  if (dialog.open) return;
  if (!openers.has(dialog)) prepare(dialog);
  const before = document.activeElement;
  openers.set(dialog, openers.get(before?.closest("dialog")) ?? before ?? document.body);
  dialog.show();
  dialog.focus({ preventScroll: true }); // before the page rests, or the focus would be lost with it
  // One at a time, or the newer one could open behind the other.
  for (const other of document.querySelectorAll("dialog[open]")) if (other !== dialog) other.close();
  rest(true);
}

/** For whoever goes on to a page: that page is awake at once, not only when the window has told that it is closed. */
export function leaveBeside(dialog) {
  const hadFocus = dialog.contains(document.activeElement);
  forPage.add(dialog);
  dialog.close();
  if (hadFocus) document.activeElement.blur(); // the browser puts it back on what had opened the window
  if (!openOne()) rest(false);
}

document.addEventListener("keydown", (event) => {
  const dialog = openOne();
  if (event.key !== "Escape" || !dialog || event.defaultPrevented) return;
  if (menuOpen()) return;
  event.preventDefault();
  dialog.close();
});

// Whoever goes to a page of the header leaves the window. Not when the link has opened one itself.
document.addEventListener("click", (event) => {
  const dialog = openOne();
  if (dialog && !event.defaultPrevented && event.target.closest?.(".top a[href^='#']")) leaveBeside(dialog);
});

let press = null; // where the hand came down
document.addEventListener("pointerdown", ({ target, clientX, clientY }) => {
  press = { spent: Boolean(target.closest?.("dialog")) || menuOpen(), x: clientX, y: clientY };
}, { capture: true, passive: true });

/**
 * A press next to the window closes it, but not one on him or near him: whoever wants to touch him may miss.
 * Whoever drags a thing or selects words and lets go there has not pressed there.
 */
document.addEventListener("click", ({ target, clientX, clientY }) => {
  if (press && (press.spent || Math.hypot(clientX - press.x, clientY - press.y) > 6)) return;
  const dialog = openOne();
  if (!dialog || !target.closest?.("#stage, #backdrop, html") || target.closest("dialog, .top, #notices, .metal, button, a")) return;
  const { left, right, top } = $("warden").getBoundingClientRect();
  if (clientX < left || clientX > right || clientY < top - 90) dialog.close();
});
