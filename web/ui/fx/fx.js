// Decoration of the page: pixel cursor, press burst and the liquid-metal rim of .metal buttons.
import { startCursor } from "./cursor.js";
import { still as reduced } from "../motion.js";
import { sign } from "../letters.js";
import { startMetal } from "./metal.js";
import { wayOfPress } from "./press.js";

const FLIGHT = 420; // ms
const CLEAR = 0.4; // how solid the squares are
const MAX_SQUARES = 64; // on screen at once, however fast someone clicks

let shared = null;

function layerOfNow() {
  if (!shared) {
    shared = document.createElement("div");
    shared.setAttribute("aria-hidden", "true");
    shared.style.cssText = "position:fixed;inset:0;z-index:50;overflow:hidden;contain:strict;pointer-events:none";
  }
  // A modal dialog covers everything else, so the squares have to fly inside it.
  const host = document.querySelector("dialog[open]") ?? document.documentElement;
  if (shared.parentNode !== host) host.append(shared);
  return shared;
}

const OUT = "cubic-bezier(0.1, 0.8, 0.3, 1)";
/** The way of one square: x and y lead away from the point where it began. The names are those of press.js. */
const FLIGHTS = {
  blast: (x, y) => [
    { transform: "translate(0, 0)", easing: OUT },
    { transform: `translate(${x}px, ${y}px)`, offset: 0.7 },
    { transform: `translate(${x}px, ${y}px) scale(0)` },
  ],
  hop: (x, y) => [
    { transform: "translate(0, 0)", easing: OUT },
    { transform: `translate(${x * 0.6}px, ${-Math.abs(y) - 16}px)`, offset: 0.45, easing: "cubic-bezier(0.6, 0, 0.9, 0.5)" },
    { transform: `translate(${x}px, 34px) scale(0.4)` },
  ],
  pull: (x, y) => [
    { transform: `translate(${x * 1.3}px, ${y * 1.3}px) scale(0)` },
    { transform: `translate(${x - y * 0.4}px, ${y + x * 0.4}px)`, offset: 0.35, easing: "cubic-bezier(0.6, 0, 0.9, 0.4)" },
    { transform: "translate(0, 0) scale(0.3)" },
  ],
  glitch: (x, y) => [0.3, 1, 0.6, 1.2, 0.9].map((far) => ({ transform: `translate(${x * far}px, ${y * far * 0.4}px)`, easing: "steps(1)" })),
};

/** Throws a handful of squares out of a point. They are painted above the page and never move it. */
export function burst(x, y, way = "blast") {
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
    if (way === "glitch") {
      square.textContent = sign();
      square.style.cssText += `background:none;color:var(${color});font:700 ${size * 1.6}px/1 var(--font);opacity:0.8`;
    }
    const angle = ((i + Math.random() * 0.7) / count) * Math.PI * 2;
    const reach = 26 + Math.random() * 44;
    layer.append(square);
    square.animate(FLIGHTS[way](Math.cos(angle) * reach, Math.sin(angle) * reach), {
      duration: FLIGHT - Math.random() * 120,
      fill: "forwards",
    }).onfinish = () => square.remove();
  }
}

function startBurst() {
  // A finger that lands to scroll is not a press, so touch waits for the click.
  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.button === 0) burst(event.clientX, event.clientY, wayOfPress());
  });
  document.addEventListener("click", (event) => {
    if (event.pointerType === "touch") burst(event.clientX, event.clientY, wayOfPress());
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
  // On a wide window the same element is a plain row. The width is the one in styles/narrow.css.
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
