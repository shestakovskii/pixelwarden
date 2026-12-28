// His wardrobe in the profile: things by kind, his colour and whole looks. Also the way to dress him without a mouse.
import { $, button as labelledButton, element, labelled, pixels } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { COLOURS, LOOKS, SLOTS, THINGS, isOpen, nameOf, sameLook, whole } from "./things.js";

const ICON = 64; // px
const TABS = { hats: ["hat"], face: ["glasses", "earrings"], neck: ["scarf"], suits: ["suit"], colours: [], looks: [] };
const LOCK = "M2 4h1V2h1V1h1v1h1v2h1v4H1V4z";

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

/** headings: the keys of those that can wear something. portrait: the canvas of the profile's head, painted together with the round button. */
export function createWardrobe({ store, warden, portrait: big, headings }) {
  const root = $("wardrobe");
  const wears = (slot, value) => store.data.outfit[slot] === value;

  const things = Object.values(TABS).flat().flatMap((slot) =>
    SLOTS[slot].map((value) => {
      const thing = { slot, value, ...THINGS[slot][value], ...card(`wardrobe.${slot}.${value}`, { "data-thing": nameOf(slot, value) }) };
      thing.node.dataset.rarity = thing.rarity;
      thing.node.addEventListener("click", () => {
        if (isOpen(store.data.deeds, slot, value)) store.wear(slot, wears(slot, value) ? null : value);
      });
      return thing;
    }),
  );
  const colours = Object.keys(COLOURS).map((name) => {
    const colour = { name, ...card(`wardrobe.colour.${name}`, { "data-colour": name }) };
    colour.node.addEventListener("click", () => store.dress(store.data.outfit, name));
    return colour;
  });
  const looks = Object.entries(LOOKS).map(([name, look]) => {
    const key = ["legend", "wonder"].includes(name) ? `wardrobe.look.${name}` : `welcome.look.${name}`;
    const entry = { look, parts: Object.entries(look), ...card(key, { "data-whole": name }) };
    entry.node.addEventListener("click", () => {
      if (entry.parts.every(([slot, value]) => isOpen(store.data.deeds, slot, value))) {
        store.dress(sameLook(store.data.outfit, look) ? whole() : whole(look));
      }
    });
    return entry;
  });

  // --- The tabs ---
  const list = element("div", "", { role: "tablist", class: "tabs", "data-i18n-attr": "aria-label:wardrobe.title" });
  const tabs = Object.entries(TABS).map(([name, slots]) => {
    const tab = labelled(`wardrobe.tab.${name}`, { type: "button", role: "tab", id: `tab-${name}`, "aria-controls": `panel-${name}` }, "button");
    const panel = element("ul", "", { role: "tabpanel", id: `panel-${name}`, "aria-labelledby": `tab-${name}` });
    const inside = name === "colours" ? colours : name === "looks" ? looks : things.filter(({ slot }) => slots.includes(slot));
    panel.append(...inside.map(({ node }) => {
      const item = element("li");
      item.append(node);
      return item;
    }));
    tab.addEventListener("click", () => show(tab));
    list.append(tab);
    return { tab, panel, slots };
  });
  function show(chosen) {
    for (const { tab, panel } of tabs) {
      const now = tab === chosen;
      tab.setAttribute("aria-selected", String(now));
      tab.tabIndex = now ? 0 : -1;
      panel.hidden = !now;
    }
  }
  list.addEventListener("keydown", (event) => {
    const at = tabs.findIndex(({ tab }) => tab === document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault(); // Home and End would scroll the dialog too
    const { tab } = tabs.at(to % tabs.length);
    show(tab);
    tab.focus();
  });

  // --- The lock and his usual look ---
  const locked = element("input", "", { type: "checkbox", name: "locked", "aria-describedby": "lock-note" });
  locked.addEventListener("change", () => store.update({ locked: locked.checked }));
  const lock = element("label", "", { class: "switch" });
  lock.append(locked, pixels(LOCK, 8), labelled("wardrobe.lock"));
  const keep = labelledButton("wardrobe.keep", () => store.keepLook(), { class: "quiet" });
  const back = labelledButton("wardrobe.back", () => store.backToLook(), { class: "quiet" });
  const reset = labelledButton("profile.reset", () => store.resetWarden(), { class: "quiet" });
  /** Hats for all of them, or everything off: the way without a mouse. */
  const words = labelledButton("words.dress", () => {
    const hats = SLOTS.hat.filter((value) => isOpen(store.data.deeds, "hat", value));
    const hatFor = (key, i) => [key, nameOf("hat", hats[i % hats.length])];
    store.update({ words: Object.keys(store.data.words).length ? {} : Object.fromEntries(headings.map(hatFor)) });
  }, { class: "quiet" });
  const foot = element("div", "", { class: "wardrobe-foot" });
  foot.append(keep, back, words, reset);
  root.replaceChildren(
    labelled("wardrobe.title", {}, "h3"),
    list,
    ...tabs.map(({ panel }) => panel),
    lock,
    labelled("wardrobe.lockNote", { class: "note", id: "lock-note" }, "p"),
    foot,
  );
  root.hidden = false;
  show(tabs[0].tab);

  // The round button in the header is his portrait.
  const portrait = element("canvas", "", { "aria-hidden": "true", width: 84, height: 84 });
  $("profile-open").replaceChildren(portrait);

  function drawPortraits() {
    for (const canvas of [portrait, big]) warden.drawPortrait(canvas, store.data.outfit, store.data.colour);
  }
  function paint() {
    const size = Math.round(ICON * Math.min(devicePixelRatio || 1, 2));
    for (const { slot, value, canvas } of things) {
      canvas.width = canvas.height = size;
      warden.drawIcon(canvas, slot, value);
    }
    for (const { canvas, look } of looks) {
      canvas.width = canvas.height = 84;
      warden.drawPortrait(canvas, look);
    }
    for (const { canvas, name } of colours) {
      canvas.width = canvas.height = 84;
      warden.drawPortrait(canvas, {}, name);
    }
    drawPortraits();
  }
  function write() {
    const { deeds, outfit, colour, fresh, own, locked: fixed } = store.data;
    for (const { slot, value, rarity, deed, need, node, line, progress } of things) {
      const open = isOpen(deeds, slot, value);
      const isNew = fresh.includes(nameOf(slot, value));
      node.setAttribute("aria-pressed", String(wears(slot, value)));
      node.classList.toggle("is-new", isNew);
      progress(open ? 1 : deeds[deed], open ? 1 : need, fixed);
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
    for (const { tab, slots } of tabs) tab.classList.toggle("is-new", fresh.some((name) => slots.includes(name.split(".")[0])));
    locked.checked = fixed;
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
  window.addEventListener("pw:theme", paint);
  // What has been seen is not new any more.
  $("profile").addEventListener("close", () => store.lookedAt());
  applyI18n(root);
  change();
}
