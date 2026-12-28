// A window next to the warden. The page behind it rests, he does not: he can be touched and dressed meanwhile.
import { $ } from "./dom.js";

const openers = new WeakMap(); // window -> what had the focus before
const openOne = () => document.querySelector("dialog[open]");
const rest = (resting) => {
  for (const part of document.querySelectorAll(".top, main, footer, #rail")) part.inert = resting;
};

function prepare(dialog) {
  dialog.addEventListener("close", () => {
    if (openOne()) return; // another has taken its place
    rest(false);
    openers.get(dialog)?.focus({ preventScroll: true });
  });
}

export function showBeside(dialog) {
  if (dialog.open) return;
  if (!openers.has(dialog)) prepare(dialog);
  const before = document.activeElement;
  openers.set(dialog, openers.get(before?.closest("dialog")) ?? before ?? document.body);
  dialog.show();
  rest(true);
}

document.addEventListener("keydown", (event) => {
  const dialog = openOne();
  if (event.key !== "Escape" || !dialog || event.defaultPrevented) return;
  event.preventDefault();
  dialog.close();
});

/** A press next to the window closes it, but not one on him or near him: whoever wants to touch him may miss. */
document.addEventListener("click", ({ target, clientX, clientY }) => {
  const dialog = openOne();
  if (!dialog || !target.closest?.("#stage, #backdrop, html") || target.closest("dialog, #notices, #studio, .metal, button, a")) return;
  const { left, right, top } = $("warden").getBoundingClientRect();
  if (clientX < left || clientX > right || clientY < top - 90) dialog.close();
});
