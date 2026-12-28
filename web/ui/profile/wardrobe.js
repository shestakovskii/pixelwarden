// The warden's clothes as buttons in the profile: the way to dress him without a mouse.
import { $, element } from "../dom.js";
import { applyI18n } from "../i18n/i18n.js";
import { SLOTS } from "./store.js";

const ICON = 44; // px

/** portrait: the canvas of the profile's head, painted together with the round button. */
export function createWardrobe({ store, warden, portrait: big }) {
  const root = $("wardrobe");
  const things = Object.entries(SLOTS).flatMap(([slot, values]) =>
    values.map((value) => {
      const key = `wardrobe.${slot}.${value}`;
      const button = element("button", "", {
        type: "button",
        "data-thing": `${slot}.${value}`,
        "data-i18n-attr": `aria-label:${key};title:${key}`,
      });
      const canvas = element("canvas", "", { "aria-hidden": "true" });
      button.append(canvas);
      button.addEventListener("click", () => store.wear(slot, store.data.outfit[slot] === value ? null : value));
      return { slot, value, button, canvas };
    }),
  );
  root.querySelector("ul").replaceChildren(
    ...things.map(({ button }) => {
      const item = element("li");
      item.append(button);
      return item;
    }),
  );
  root.hidden = false;

  // The round button in the header is his portrait.
  const portrait = element("canvas", "", { "aria-hidden": "true", width: 84, height: 84 });
  $("profile-open").replaceChildren(portrait);

  function drawPortraits() {
    warden.drawPortrait(portrait);
    warden.drawPortrait(big);
  }
  function paint() {
    const size = Math.round(ICON * Math.min(devicePixelRatio || 1, 2));
    for (const { slot, value, canvas } of things) {
      canvas.width = canvas.height = size;
      warden.drawIcon(canvas, slot, value);
    }
    drawPortraits();
  }
  function mark() {
    for (const { slot, value, button } of things) {
      button.setAttribute("aria-pressed", String(store.data.outfit[slot] === value));
    }
    drawPortraits();
  }
  store.addEventListener("change", mark);
  window.addEventListener("pw:theme", paint);
  applyI18n(root);
  mark();
  paint();
}
