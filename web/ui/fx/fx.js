// Decoration of the page: pixel cursor, press burst and the liquid-metal rim of .metal buttons.
import { startCursor } from "./cursor.js";
import { startMetal } from "./metal.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const FLIGHT = 420; // ms
const MAX_SQUARES = 64; // on screen at once, however fast someone clicks

let layer = null;

/** Throws a handful of squares out of a point. They are painted above the page and never move it. */
export function burst(x, y) {
  if (reduced.matches || document.hidden) return;
  if (!layer) {
    layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:fixed;inset:0;z-index:50;overflow:hidden;contain:strict;pointer-events:none";
  }
  // A modal dialog covers everything else, so the squares have to fly inside it.
  const host = document.querySelector("dialog[open]") ?? document.documentElement;
  if (layer.parentNode !== host) host.append(layer);

  const count = 10 + Math.floor(Math.random() * 7);
  if (layer.childElementCount + count > MAX_SQUARES) return;
  for (let i = 0; i < count; i++) {
    const square = document.createElement("i");
    const size = 6 + 2 * Math.floor(Math.random() * 4);
    const color = i === 0 ? "--spark" : ["--brand-1", "--brand-2", "--accent"][i % 3];
    square.style.cssText =
      `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;` +
      `width:${size}px;height:${size}px;background:var(${color})`;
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

function closeMenuOnChoice() {
  const menu = document.getElementById("menu");
  menu?.addEventListener("click", (event) => {
    if (event.target.closest("a, #profile-open") && menu.matches(":popover-open")) menu.hidePopover();
  });
}

let started = false;

export function initFx() {
  if (started) return;
  started = true;
  followHeroText();
  closeMenuOnChoice();
  startBurst();
  startCursor();
  startMetal(reduced);
}
