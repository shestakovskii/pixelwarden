// The secret wardrobe: a strip of things that can be dragged onto the warden, or put on with a click.
import { element } from "../dom.js";
import { applyI18n } from "../i18n/i18n.js";
import { SLOTS } from "../profile/store.js";

const ICON = 44; // px
const DRAG = 6;

export function createShelf({ store, warden }) {
  const root = element("section", "", { id: "shelf", "data-i18n-attr": "aria-label:wardrobe.title" });
  root.hidden = true;
  const list = element("ul");
  const things = [];

  for (const [slot, values] of Object.entries(SLOTS)) {
    for (const value of values) {
      const key = `wardrobe.${slot}.${value}`;
      const button = element("button", "", {
        type: "button",
        "data-thing": `${slot}.${value}`,
        "data-i18n-attr": `aria-label:${key};title:${key}`,
      });
      const canvas = element("canvas", "", { "aria-hidden": "true" });
      button.append(canvas);
      const item = element("li");
      item.append(button);
      list.append(item);
      things.push({ slot, value, button, canvas });
      listenTo(button, slot, value);
    }
  }

  function listenTo(button, slot, value) {
    let pressed = null;
    let dragged = false;
    button.addEventListener("pointerdown", (event) => {
      dragged = false;
      if (event.button === 0) pressed = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    const onMove = (event) => {
      if (pressed?.id !== event.pointerId) return;
      const [dx, dy] = [event.clientX - pressed.x, event.clientY - pressed.y];
      if (Math.hypot(dx, dy) < DRAG) return;
      if (event.pointerType === "touch" && Math.abs(dx) > Math.abs(dy)) return; // a finger that scrolls the shelf
      pressed = null;
      dragged = warden.take(slot, value, event);
    };
    // A quick mouse may already be outside the button at its first move.
    window.addEventListener("pointermove", onMove);
    for (const name of ["pointerup", "pointercancel"]) window.addEventListener(name, () => (pressed = null));
    button.addEventListener("click", (event) => {
      // The click after a drag does not count; one from the keyboard (detail 0) always does.
      if (!dragged || event.detail === 0) store.wear(slot, store.data.outfit[slot] === value ? null : value);
      dragged = false;
    });
  }

  const action = (key, onClick) => {
    const button = element("button", "", { type: "button", class: "quiet", "data-i18n": key });
    button.addEventListener("click", onClick);
    return button;
  };
  const head = element("div", "", { class: "shelf-head" });
  head.append(
    element("p", "", { class: "note", "data-i18n": "wardrobe.hint" }),
    action("profile.reset", () => store.resetWarden()),
    action("profile.close", () => toggle(false)),
  );
  root.append(head, list);
  document.querySelector("main").before(root);

  function paint() {
    const size = Math.round(ICON * Math.min(devicePixelRatio || 1, 2));
    for (const { slot, value, canvas } of things) {
      canvas.width = canvas.height = size;
      warden.drawIcon(canvas, slot, value);
    }
  }
  function mark() {
    for (const { slot, value, button } of things) {
      button.setAttribute("aria-pressed", String(store.data.outfit[slot] === value));
    }
  }
  /** style.css gives the warden the room above the shelf. */
  function toggle(open) {
    root.hidden = !open;
    document.documentElement.classList.toggle("is-dressing", open);
  }

  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--shelf", `${root.offsetHeight}px`);
  }).observe(root);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !root.hidden && !document.querySelector("dialog[open]")) toggle(false);
  });
  store.addEventListener("change", mark);
  window.addEventListener("pw:theme", paint);
  applyI18n(root);
  mark();
  paint();

  return {
    open() {
      scrollTo({ top: 0 });
      toggle(true);
      // Lower on the page the shelf stays hidden until the scroll has brought the warden back.
      new IntersectionObserver(([entry], observer) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        things[0].button.focus({ preventScroll: true });
      }).observe(root);
    },
  };
}
