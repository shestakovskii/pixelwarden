// The fitting room: one row for each kind of clothes, for his light and for whole looks. Arrows walk through what is his,
// and he, standing next to the window, changes with every press.
import { element, labelled, pixels } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { paintWhenSeen } from "../seen.js";
import { BACKDROPS, COLOURS, LOOKS, SLOTS, THINGS, isOpen, keyOfLook, lookNamed, nameOf, sameLook, whole } from "./things.js";

const LEFT = "M5 1h2v2H6v1H5v1h1v1h1v2H5V7H4V6H3V5H2V4h1V3h1V2h1z";
const RIGHT = "M2 1h2v1h1v1h1v1h1v1H6v1H5v1H4v1H2V6h1V5h1V4H3V3H2z";
const ICON = 88; // px of the picture, shown at half of that

/** The shape that stands for nothing in its row; the first of the others would do too, but studs are two dots. */
const shapeOf = { earrings: "hoops" };
const SIGNS = {
  flowers: ["...o.....", "..o#o....", "...o...o.", "...|..o#o", ".o.|...o.", "o#o|...|.", ".o.|.|.|.", ".|.||..|.", ".|.|...|."],
  stars: ["........o", ".o.......", ".....#...", "....###..", ".....#...", "o........", "......o..", "..#......", "........."],
  plain: ["#########", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#########"],
  grid: ["|..|..|..", "#||#||#||", "|..|..|..", "|..|..|..", "#||#||#||", "|..|..|..", "|..|..|..", "#||#||#||", "|..|..|.."],
};
function drawBackdrop(canvas, name) {
  const context = canvas.getContext("2d");
  const style = getComputedStyle(document.documentElement);
  const step = Math.floor(canvas.width / 9);
  (SIGNS[name] ?? []).forEach((line, y) => [...line].forEach((sign, x) => {
    if (sign === ".") return;
    context.fillStyle = style.getPropertyValue({ "#": "--ink", o: "--blue", "|": "--soft" }[sign]);
    context.fillRect(x * step + 3, y * step + 3, step - 1, step - 1);
  }));
}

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
  const clothes = Object.entries(SLOTS).map(([slot, values]) => ({
    key: `wardrobe.row.${slot}`,
    values: () => [null, ...values.filter((value) => his(slot, value))],
    now: () => store.data.outfit[slot],
    put: (value) => store.wear(slot, value),
    name: (value) => t(`wardrobe.${slot}.${value}`),
    more: (value) => [
      store.data.fresh.includes(nameOf(slot, value)) && t("wardrobe.new"),
      t(`wardrobe.rarity.${THINGS[slot][value].rarity}`),
    ],
    rarity: (value) => THINGS[slot][value].rarity,
    draw: (canvas, value) =>
      value ? warden.drawIcon(canvas, slot, value) : drawEmpty(canvas, () => warden.drawIcon(canvas, slot, shapeOf[slot] ?? values[0])),
  }));
  const colour = {
    key: "wardrobe.tab.colours",
    values: () => Object.keys(COLOURS),
    now: () => store.data.colour,
    put: (value) => store.dress(store.data.outfit, value),
    name: (value) => t(`wardrobe.colour.${value}`),
    draw: (canvas, value) => warden.drawPortrait(canvas, {}, value),
  };
  const look = {
    key: "wardrobe.row.look",
    values: () => [null, ...Object.keys(LOOKS).filter((name) => Object.entries(LOOKS[name]).every((part) => his(...part)))],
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
    values: () => BACKDROPS,
    now: () => store.data.backdrop,
    put: (value) => store.update({ backdrop: value }),
    name: (value) => t(`wardrobe.backdrop.${value}`),
    draw: drawBackdrop,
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
    node.append(label, arrows[0], canvas, words, arrows[1]);
    return { ...row, node, canvas, nameNode: name, moreNode: more, arrows, drawn: null };
  });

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
        arrow.setAttribute("aria-disabled", String((store.data.locked && !row.free) || values.length < 2));
      });
      const picture = `${value ?? (row.mixed && JSON.stringify(store.data.outfit))} ${store.data.colour}`;
      if (row.drawn === picture) continue;
      row.drawn = picture;
      paintWhenSeen(canvas, () => {
        canvas.width = canvas.height = ICON; // that also clears it
        row.draw(canvas, value);
      });
    }
  }

  const root = element("div", "", { class: "fitting" });
  root.append(...rows.map(({ node }) => node));
  return {
    node: root,
    write,
    /** The colours of the page are others now. */
    repaint() {
      for (const row of rows) row.drawn = null;
      write();
    },
  };
}
