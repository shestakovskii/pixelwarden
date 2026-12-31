// His wardrobe in the profile: the fitting room, and below it everything there is with the way to get it.
// Also the way to dress him without a mouse. The other two ways to show it are in choices.js.
import { choices } from "../choices.js";
import { $, button as labelledButton, element, labelled, pixels } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { paintWhenSeen } from "../seen.js";
import { createTabs } from "../tabs.js";
import { createFitting } from "./fitting.js";
import { drawSign } from "./scenery.js";
import { COLOURS, LOOKS, SCENES, SLOTS, THINGS, isOpen, keyOfLook, nameOf, openThings, sameLook, whole } from "./things.js";

const ICON = 64; // px
const TABS = { hats: ["hat"], face: ["glasses", "nose", "earrings"], neck: ["scarf"], suits: ["suit"], backdrops: ["backdrop"], colours: [], looks: [] };
const LOCK = "M2 4h1V2h1V1h1v1h1v2h1v4H1V4z";
const OUTLINE = "M0 0h3v1H1v2H0zM5 0h3v3H7V1H5zM0 5h1v2h2v1H0zM7 5h1v3H5V7h2zM3 3h2v2H3z";

/** A pressable card: a picture, a name, one line below. */
function card(key, attributes) {
  const node = element("button", "", { type: "button", class: "thing", ...attributes });
  const canvas = element("canvas", "", { "aria-hidden": "true" });
  const line = element("span", "", { class: "thing-line" });
  const bar = element("span", "", { class: "thing-bar", "aria-hidden": "true" });
  node.append(canvas, labelled(key, { class: "thing-name" }), line, bar);
  /** done of need: how far he is; without it the thing is his. */
  const progress = (done, need, locked) => {
    const missing = done < need;
    node.classList.toggle("is-missing", missing);
    node.setAttribute("aria-disabled", String(missing || locked));
    bar.hidden = !missing;
    bar.style.setProperty("--done", done / need);
  };
  return { node, canvas, line, progress };
}

/**
 * headings: the keys of those that can wear something. portrait: the canvas of the profile's head, painted together
 * with the round button. entrance: the tab of the profile that leads here; it is hidden until there is something to show.
 */
export function createWardrobe({ store, warden, portrait: big, entrance, headings }) {
  const root = $("wardrobe");
  const wears = (slot, value) => store.data.outfit[slot] === value;

  /** A card for each of them; press(value) runs only when it is his. */
  const cardsOf = (slot, kinds, press) =>
    Object.entries(kinds).map(([value, kind]) => {
      const thing = { slot, value, ...kind, ...card(`wardrobe.${slot}.${value}`, { "data-thing": nameOf(slot, value) }) };
      thing.node.dataset.rarity = thing.rarity;
      thing.node.addEventListener("click", () => {
        if (isOpen(store.data.deeds, slot, value)) press(value);
      });
      return thing;
    });
  const things = Object.entries(THINGS).flatMap(([slot, kinds]) => cardsOf(slot, kinds, (value) => store.wear(slot, wears(slot, value) ? null : value)));
  const scenes = cardsOf("backdrop", SCENES, (backdrop) => store.update({ backdrop }));
  const colours = Object.keys(COLOURS).map((name) => {
    const colour = { name, ...card(`wardrobe.colour.${name}`, { "data-colour": name }) };
    colour.node.addEventListener("click", () => store.dress(store.data.outfit, name));
    return colour;
  });
  const looks = Object.entries(LOOKS).map(([name, look]) => {
    const entry = { look, parts: Object.entries(look), ...card(keyOfLook(name), { "data-whole": name }) };
    entry.node.addEventListener("click", () => {
      if (entry.parts.every(([slot, value]) => isOpen(store.data.deeds, slot, value))) {
        store.dress(sameLook(store.data.outfit, look) ? whole() : whole(look));
      }
    });
    return entry;
  });

  // --- The tabs ---
  const panelOf = (name, slots) => {
    const all = element("ul");
    const inside = name === "colours" ? colours : name === "looks" ? looks : [...things, ...scenes].filter(({ slot }) => slots.includes(slot));
    all.append(...inside.map(({ node }) => {
      const item = element("li");
      item.append(node);
      return item;
    }));
    const panel = element("div");
    panel.append(labelled(`wardrobe.tab.${name}`, { class: "shelf-title", "aria-hidden": "true" }, "p"), all);
    return panel;
  };
  const panels = Object.entries(TABS).map(([name, slots]) => [name, { panel: panelOf(name, slots), key: `wardrobe.tab.${name}` }]);
  const { list, tabs } = createTabs(Object.fromEntries(panels), { label: "wardrobe.title" });

  // --- The fitting room, and all things below it ---
  const fitting = createFitting({ store, warden });
  const summary = element("summary");
  const everything = element("details", "", { class: "all-things" });
  everything.append(summary, list, ...panels.map(([, { panel }]) => panel));
  const arrange = () => {
    everything.open = choices.wardrobe !== "fitting";
    fitting.node.hidden = everything.open;
  };
  choices.addEventListener("change", arrange);
  arrange();

  // --- The lock and his usual look ---
  const locked = element("input", "", { type: "checkbox", name: "locked", "aria-describedby": "lock-note" });
  locked.addEventListener("change", () => store.update({ locked: locked.checked }));
  const lock = element("label", "", { class: "switch" });
  lock.append(locked, pixels(LOCK, 8), labelled("wardrobe.lock"));
  const outlined = element("input", "", { type: "checkbox", name: "outline", "aria-describedby": "outline-note" });
  outlined.addEventListener("change", () => store.update({ outline: outlined.checked }));
  const outline = element("label", "", { class: "switch" });
  outline.append(outlined, pixels(OUTLINE, 8), labelled("wardrobe.outline"));
  const keep = labelledButton("wardrobe.keep", () => store.keepLook(), { class: "quiet" });
  const back = labelledButton("wardrobe.back", () => store.backToLook(), { class: "quiet" });
  const reset = labelledButton("profile.reset", () => store.resetWarden(), { class: "quiet" });
  /** Hats for all of them, or everything off: the way without a mouse. */
  const words = labelledButton("words.dress", () => {
    const hats = SLOTS.hat.filter((value) => isOpen(store.data.deeds, "hat", value));
    const hatFor = (key, i) => [key, nameOf("hat", hats[i % hats.length])];
    store.update({ words: Object.keys(store.data.words).length ? {} : Object.fromEntries(headings.map(hatFor)) });
  }, { class: "quiet" });
  words.hidden = !headings.length;
  const foot = element("div", "", { class: "wardrobe-foot" });
  foot.append(keep, back, words, reset);
  root.replaceChildren(
    fitting.node,
    everything,
    lock,
    labelled("wardrobe.lockNote", { class: "note", id: "lock-note" }, "p"),
    outline,
    labelled("wardrobe.outlineNote", { class: "note", id: "outline-note" }, "p"),
    foot,
  );
  entrance.hidden = false;

  // The round button in the header is his portrait.
  const portrait = element("canvas", "", { "aria-hidden": "true", width: 84, height: 84 });
  $("profile-open").replaceChildren(portrait);

  function drawPortraits() {
    for (const canvas of [portrait, big]) paintWhenSeen(canvas, () => warden.drawPortrait(canvas, store.data.outfit, store.data.colour));
  }
  function paint() {
    const size = Math.round(ICON * Math.min(devicePixelRatio || 1, 2));
    const later = (canvas, wide, draw) => paintWhenSeen(canvas, () => {
      canvas.width = canvas.height = wide;
      draw(canvas);
    });
    for (const { slot, value, canvas } of things) later(canvas, size, () => warden.drawIcon(canvas, slot, value));
    for (const { value, canvas } of scenes) later(canvas, size, () => drawSign(canvas, value));
    for (const { canvas, look } of looks) later(canvas, 84, () => warden.drawPortrait(canvas, look));
    for (const { canvas, name } of colours) later(canvas, 84, () => warden.drawPortrait(canvas, {}, name));
    drawPortraits();
  }
  function write() {
    const { deeds, outfit, colour, backdrop, fresh, own, locked: fixed } = store.data;
    for (const { slot, value, rarity, deed, need, node, line, progress } of [...things, ...scenes]) {
      const behind = slot === "backdrop"; // not on him, so the lock does not hold it
      const open = isOpen(deeds, slot, value);
      const isNew = fresh.includes(nameOf(slot, value));
      node.setAttribute("aria-pressed", String(behind ? backdrop === value : wears(slot, value)));
      node.classList.toggle("is-new", isNew);
      progress(open ? 1 : deeds[deed], open ? 1 : need, fixed && !behind);
      line.textContent = open
        ? [isNew && t("wardrobe.new"), t(`wardrobe.rarity.${rarity}`)].filter(Boolean).join(", ")
        : `${t(`wardrobe.how.${deed}`)}${need > 1 ? ` (${deeds[deed]}/${need})` : ""}`;
    }
    for (const { name, node, progress } of colours) {
      node.setAttribute("aria-pressed", String(colour === name));
      progress(1, 1, fixed);
    }
    for (const { look, parts, node, line, progress } of looks) {
      const done = parts.filter(([slot, value]) => isOpen(deeds, slot, value)).length;
      node.setAttribute("aria-pressed", String(sameLook(outfit, look)));
      progress(done, parts.length, fixed);
      line.textContent = t("wardrobe.parts", { done, of: parts.length });
    }
    for (const [name, slots] of Object.entries(TABS)) {
      tabs[name].classList.toggle("is-new", fresh.some((thing) => slots.includes(thing.split(".")[0])));
    }
    entrance.classList.toggle("is-new", fresh.length > 0);
    summary.textContent = t("wardrobe.all", { done: openThings(deeds).length, of: things.length });
    fitting.write();
    locked.checked = fixed;
    outlined.checked = store.data.outline;
    root.classList.toggle("is-locked", fixed);
    // Not `disabled`: the button that was just pressed would lose the focus.
    const kept = Boolean(own && sameLook(own.outfit, outfit) && own.colour === colour);
    words.dataset.i18n = Object.keys(store.data.words).length ? "words.undress" : "words.dress";
    words.textContent = t(words.dataset.i18n);
    keep.setAttribute("aria-disabled", String(kept));
    back.setAttribute("aria-disabled", String(!own || kept || fixed));
  }
  let drawn = "";
  function change() {
    write();
    // A new colour is on every picture; otherwise only he looks different.
    if (drawn !== store.data.colour) paint();
    else drawPortraits();
    drawn = store.data.colour;
  }
  store.addEventListener("change", change);
  window.addEventListener("pw:locale", write);
  window.addEventListener("pw:theme", () => {
    paint();
    fitting.repaint();
  });
  applyI18n(root);
  change();
}
