// Decoration of the page: pixel cursor, press burst and the liquid-metal rim of .metal buttons.
import { startCursor } from "./cursor.js";
import { still as reduced } from "../motion.js";
import { startMetal } from "./metal.js";

const FLIGHT = 420; // ms
const CLEAR = 0.4; // how solid the squares are
const MAX_SQUARES = 64; // on screen at once, however fast someone clicks

let layer = null;

function layerOfNow() {
  if (!layer) {
    layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:fixed;inset:0;z-index:50;overflow:hidden;contain:strict;pointer-events:none";
  }
  // A modal dialog covers everything else, so the squares have to fly inside it.
  const host = document.querySelector("dialog[open]") ?? document.documentElement;
  if (layer.parentNode !== host) host.append(layer);
  return layer;
}

/** Throws a handful of squares out of a point. They are painted above the page and never move it. */
export function burst(x, y) {
  if (reduced.matches || document.hidden) return;
  const layer = layerOfNow();
  const count = 10 + Math.floor(Math.random() * 7);
  if (layer.childElementCount + count > MAX_SQUARES) return;
  for (let i = 0; i < count; i++) {
    const square = document.createElement("i");
    const size = 6 + 2 * Math.floor(Math.random() * 4);
    const color = ["--blue", "--ink", "--soft"][i % 3];
    square.style.cssText =
      `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;` +
      `width:${size}px;height:${size}px;opacity:${CLEAR};background:var(${color})`;
    const angle = ((i + Math.random() * 0.7) / count) * Math.PI * 2;
    const reach = 26 + Math.random() * 44;
    const to = `${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach}px`;
    layer.append(square);
    square.animate(
      [
        { transform: "translate(0, 0)", easing: "cubic-bezier(0.1, 0.8, 0.3, 1)" },
        { transform: `translate(${to})`, offset: 0.7 },
        { transform: `translate(${to}) scale(0)` },
      ],
      { duration: FLIGHT - Math.random() * 120, fill: "forwards" },
    ).onfinish = () => square.remove();
  }
}

const DROPS = 14;
/** Something falls on the lower edge of the page as if there were water: rings run out, drops fly up. strength: about 1. */
export function splash(x, y, strength = 1) {
  if (reduced.matches || document.hidden) return;
  const layer = layerOfNow();
  if (layer.childElementCount > MAX_SQUARES) return;
  const add = (size, color) => {
    const square = document.createElement("i");
    square.style.cssText = `position:absolute;left:${x - size / 2}px;top:${y - size}px;width:${size}px;height:${size}px;background:var(${color})`;
    layer.append(square);
    return square;
  };
  const leave = (square) => () => square.remove();
  // Two rings seen from the side: squares that run out along the water and sink.
  for (const [ring, delay] of [[1, 0], [0.6, 140]]) {
    for (let i = 0; i < 10; i++) {
      const side = (i % 2 ? 1 : -1) * (0.35 + Math.floor(i / 2) / 6) * 150 * ring * strength;
      add(6, i % 4 < 2 ? "--blue" : "--ink").animate(
        [
          { transform: "translate(0, 0)", opacity: 0 },
          { transform: `translate(${side * 0.5}px, -7px)`, opacity: 0.9, offset: 0.3 },
          { transform: `translate(${side}px, 2px)`, opacity: 0 },
        ],
        { duration: 760, delay, easing: "ease-out", fill: "both" },
      ).onfinish = leave(layer.lastChild);
    }
  }
  for (let i = 0; i < DROPS; i++) {
    const away = (Math.random() - 0.5) * 170 * strength;
    const high = (40 + Math.random() * 90) * strength;
    const drop = add(4 + 2 * Math.floor(Math.random() * 3), ["--blue", "--ink", "--soft"][i % 3]);
    const path = Array.from({ length: 9 }, (_, k) => {
      const share = k / 8;
      return { transform: `translate(${away * share}px, ${-4 * high * share * (1 - share)}px)`, opacity: share < 0.9 ? 0.85 : 0 };
    });
    drop.animate(path, { duration: 520 + high * 3, fill: "both" }).onfinish = leave(drop);
  }
}

function startBurst() {
  // A finger that lands to scroll is not a press, so touch waits for the click.
  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.button === 0) burst(event.clientX, event.clientY);
  });
  document.addEventListener("click", (event) => {
    if (event.pointerType === "touch") burst(event.clientX, event.clientY);
  });
}

/** On narrow screens the warden starts where the hero text ends, whatever the language. */
function followHeroText() {
  const copy = document.querySelector(".hero-copy");
  if (!copy) return;
  new ResizeObserver(() => {
    const end = Math.round(copy.getBoundingClientRect().bottom + scrollY);
    document.documentElement.style.setProperty("--copy-end", `${end}px`);
  }).observe(copy);
}

function closeMenuInTime() {
  const menu = document.getElementById("menu");
  menu?.addEventListener("click", (event) => {
    if (event.target.closest("a") && menu.matches(":popover-open")) menu.hidePopover();
  });
  // On a wide window the same element is a plain row. The width is the one in style.css.
  matchMedia("(min-width: 1101px)").addEventListener("change", ({ matches }) => {
    if (matches && menu?.matches(":popover-open")) menu.hidePopover();
  });
}

let started = false;

export function initFx() {
  if (started) return;
  started = true;
  followHeroText();
  closeMenuInTime();
  startBurst();
  startCursor();
  startMetal(reduced);
}
