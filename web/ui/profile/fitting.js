// The fitting room: one row for each kind of clothes, for his light and for whole looks. Arrows walk through what is his,
// and he, standing next to the window, changes with every press.
import { choices } from "../choices.js";
import { element, labelled, pixels } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { still } from "../motion.js";
import { paintWhenSeen } from "../seen.js";
import { spin } from "../spin.js";
import { drawSign } from "./scenery.js";
import { BACKDROPS, COLOURS, LOOKS, SLOTS, isOpen, keyOfLook, lookNamed, nameOf, rarityOf, sameLook, whole } from "./things.js";

export const LEFT = "M5 1h2v2H6v1H5v1h1v1h1v2H5V7H4V6H3V5H2V4h1V3h1V2h1z";
export const RIGHT = "M2 1h2v1h1v1h1v1h1v1H6v1H5v1H4v1H2V6h1V5h1V4H3V3H2z";
const NEXT = 5; // pictures of what comes next
const ICON = 88; // px of the picture, shown at half of that

/** The shape that stands for nothing in its row; the first of the others would do too, but studs are two dots. */
const shapeOf = { earrings: "hoops" };

/** Nothing: the pale shape of what could be there. */
function drawEmpty(canvas, draw) {
  draw();
  const context = canvas.getContext("2d");
  context.globalCompositeOperation = "source-in";
  context.globalAlpha = 0.3;
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--soft");
  context.fillRect(0, 0, canvas.width, canvas.height);
}

export function createFitting({ store, warden }) {
  const his = (slot, value) => isOpen(store.data.deeds, slot, value);
  const kind = (slot) => ({
    more: (value) => [
      store.data.fresh.includes(nameOf(slot, value)) && t("wardrobe.new"),
      t(`wardrobe.rarity.${rarityOf(nameOf(slot, value))}`),
    ],
    rarity: (value) => rarityOf(nameOf(slot, value)),
  });
  const clothes = Object.entries(SLOTS).map(([slot, values]) => ({
    key: `wardrobe.row.${slot}`,
    values: () => [null, ...values.filter((value) => his(slot, value))],
    now: () => store.data.outfit[slot],
    put: (value) => store.wear(slot, value),
    name: (value) => t(`wardrobe.${slot}.${value}`),
    ...kind(slot),
    all: values.length,
    turns: true,
    draw: (canvas, value, angle) =>
      value ? warden.drawIcon(canvas, slot, value, angle) : drawEmpty(canvas, () => warden.drawIcon(canvas, slot, shapeOf[slot] ?? values[0])),
  }));
  const colour = {
    key: "wardrobe.tab.colours",
    values: () => Object.keys(COLOURS),
    all: Object.keys(COLOURS).length,
    now: () => store.data.colour,
    put: (value) => store.dress(store.data.outfit, value),
    name: (value) => t(`wardrobe.colour.${value}`),
    draw: (canvas, value) => warden.drawPortrait(canvas, {}, value),
  };
  const look = {
    key: "wardrobe.row.look",
    values: () => [null, ...Object.keys(LOOKS).filter((name) => Object.entries(LOOKS[name]).every((part) => his(...part)))],
    all: Object.keys(LOOKS).length,
    // Something of his own making is none of them: undefined.
    now: () => (sameLook(store.data.outfit, {}) ? null : lookNamed(store.data.outfit)),
    put: (value) => store.dress(whole(LOOKS[value] ?? {})),
    name: (value) => t(keyOfLook(value)),
    draw: (canvas, value) => warden.drawPortrait(canvas, LOOKS[value] ?? store.data.outfit),
    mixed: true, // his own mix is a picture too
  };

  const backdrop = {
    key: "wardrobe.row.backdrop",
    free: true, // it is not on him, so the lock does not hold it
    values: () => BACKDROPS.filter((value) => his("backdrop", value)),
    all: BACKDROPS.length,
    now: () => store.data.backdrop,
    put: (value) => store.update({ backdrop: value }),
    name: (value) => t(`wardrobe.backdrop.${value}`),
    ...kind("backdrop"),
    draw: drawSign,
  };

  const rows = [...clothes, colour, look, backdrop].map((row) => {
    const label = labelled(row.key, { class: "fit-label", id: `fit-${row.key.split(".").at(-1)}` });
    const node = element("div", "", { class: "fit-row", role: "group", "aria-labelledby": label.id });
    const canvas = element("canvas", "", { "aria-hidden": "true", width: ICON, height: ICON });
    const name = element("b", "", { "aria-live": "polite" });
    const more = element("span", "", { class: "thing-line" });
    const words = element("div", "", { class: "fit-words" });
    words.append(name, more);
    /** From something of his own making the first step leads to the first or the last one. */
    function step(dir) {
      const values = row.values();
      const at = values.indexOf(row.now());
      row.put(at < 0 ? values.at(dir > 0 ? 0 : -1) : values[(at + dir + values.length) % values.length]);
    }
    const arrow = (dir, path) => {
      const press = element("button", "", { type: "button", class: "fit-arrow" });
      press.append(pixels(path));
      press.addEventListener("click", () => step(dir));
      return press;
    };
    const arrows = [arrow(-1, LEFT), arrow(1, RIGHT)];
    node.addEventListener("keydown", (event) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!dir) return;
      event.preventDefault();
      step(dir);
    });
    const side = element("div", "", { class: "fit-more", "aria-hidden": "true" }); // the arrows do the same, for everyone
    node.append(label, arrows[0], canvas, words, arrows[1], side);
    const made = { ...row, node, canvas, nameNode: name, moreNode: more, arrows, side, small: new Map(), drawn: null, turning: null };
    if (row.turns) {
      node.addEventListener("pointerenter", () => turn(made));
      node.addEventListener("pointerleave", () => made.turning?.stop()); // it waits as it is and goes on from there
    }
    return made;
  });
  /** How far a row has turned, 0 to 1: the same for all that is put on in it. */
  const sideOf = (row) => (still.matches ? 0 : row.turning?.at() ?? 0);
  /** What he has on in this row turns: as long as the pointer is there, or once. */
  function turn(row, once = false) {
    const value = row.now();
    const from = sideOf(row);
    row.turning?.stop();
    row.turning = value ? spin((by) => row.draw(row.canvas, value, by), { seconds: once ? 1.4 : 4, once, from, wanted: () => row.canvas.getClientRects().length > 0 }) : null;
  }

  const isHeld = (row) => store.data.locked && !row.free;
  const called = (row, value) => (value ? row.name(value) : t("wardrobe.nothing"));
  /** Something small that puts this value on him. */
  function shortcut(row, value, attributes) {
    const node = element("span", "", { title: called(row, value), ...attributes });
    node.addEventListener("click", () => isHeld(row) || row.put(value));
    return node;
  }
  /** What stands at the right end of a row. */
  const SIDES = {
    /** The pictures of what the next presses bring. */
    strip(row, values, at) {
      const next = Array.from({ length: Math.min(NEXT, values.length - 1) }, (_, i) => values[(at + 1 + i) % values.length]);
      return next.map((value) => {
        const mark = `${value} ${store.data.colour}`;
        if (!row.small.has(mark)) {
          const canvas = element("canvas", "", { width: ICON, height: ICON });
          const node = shortcut(row, value);
          node.append(canvas);
          paintWhenSeen(canvas, () => row.draw(canvas, value));
          row.small.set(mark, node);
        }
        const node = row.small.get(mark);
        node.title = called(row, value); // the language may be another one now
        return node;
      });
    },
    /** A square for each, in the colour of how rare it is. */
    track: (row, values, at) => values.map((value, i) =>
      shortcut(row, value, { class: i === at ? "fit-dot is-now" : "fit-dot", "data-rarity": (value && row.rarity?.(value)) || "common" })),
    /** How many of all there are he has. */
    count(row, values) {
      const own = values.filter((value) => value !== null).length;
      return [element("progress", "", { max: row.all, value: own }), element("b", `${own}/${row.all}`)];
    },
  };

  // The same words again would be read aloud again.
  const say = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };
  function write() {
    for (const row of rows) {
      const { key, nameNode, moreNode, arrows, canvas, node } = row;
      const values = row.values();
      const value = row.now();
      say(nameNode, value ? row.name(value) : t(value === null ? "wardrobe.nothing" : "wardrobe.ownMix"));
      const place = values.includes(value) && values.length > 1 && t("wardrobe.parts", { done: values.indexOf(value) + 1, of: values.length });
      say(moreNode, [place, ...((value && row.more?.(value)) || [])].filter(Boolean).join(", "));
      node.dataset.rarity = (value && row.rarity?.(value)) || "common";
      arrows.forEach((arrow, i) => {
        arrow.setAttribute("aria-label", `${t(i ? "wardrobe.next" : "wardrobe.previous")}: ${t(key)}`);
        arrow.setAttribute("aria-disabled", String(isHeld(row) || values.length < 2));
      });
      row.side.replaceChildren(...SIDES[choices.rows](row, values, values.indexOf(value)));
      const picture = `${value ?? (row.mixed && JSON.stringify(store.data.outfit))} ${store.data.colour}`;
      if (row.drawn === picture) continue;
      const isNew = row.drawn !== null;
      row.drawn = picture;
      row.turning?.stop();
      paintWhenSeen(canvas, () => {
        canvas.width = canvas.height = ICON; // that also clears it
        if (row.turns && value && isNew) turn(row, !node.matches(":hover"));
        else row.draw(canvas, value, row.turns ? sideOf(row) * 2 * Math.PI : undefined);
      });
    }
  }

  choices.addEventListener("change", write);
  const root = element("div", "", { class: "fitting" });
  root.append(...rows.map(({ node }) => node));
  return {
    node: root,
    write,
    /** The colours of the page are others now. */
    repaint() {
      for (const row of rows) {
        row.drawn = null;
        row.small.clear();
      }
      write();
    },
  };
}
