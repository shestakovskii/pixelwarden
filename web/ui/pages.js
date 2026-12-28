// One notch of the wheel turns one page. A chapter taller than the window first scrolls to its end,
// and only a new movement turns it. Fingers scroll the page as usual.
import { still } from "./motion.js";

const NOTCH = 30; // px: a mouse wheel moves in big steps, a touchpad in small ones...
const PULL = 90; // px: ...that add up to this
const PAUSE = 260; // ms without the wheel: the next movement is a new one
const LEAVE = 190; // ms, as in style.css
const REST = 620; // ms from one turn to the next
const TOP = 20; // px above a chapter, the same place where a link to it leads

export function createPages() {
  const root = document.documentElement;
  const chapters = [...document.querySelectorAll("[data-mood]")];
  let busyUntil = 0;
  let aim = 0; // where the scrolling inside a chapter is going
  let last = { time: 0, dir: 0, size: 0 };
  let sum = 0;
  let free = false; // this movement began at the edge, so it may turn the page
  let spent = false; // this movement has already turned a page
  let timer = 0;

  /** Where each chapter starts and where its last line is at the bottom of the window. */
  function places() {
    const most = root.scrollHeight - innerHeight;
    return chapters.map((chapter, i) => {
      const box = chapter.getBoundingClientRect();
      const start = i ? Math.min(box.top + scrollY - TOP, most) : 0;
      const end = i === chapters.length - 1 ? most : Math.max(start, box.bottom + scrollY - innerHeight);
      return { start: Math.round(start), end: Math.round(end) };
    });
  }
  const indexAt = (all, y) => Math.max(0, all.findLastIndex(({ start }) => start <= y + innerHeight / 2));

  /** The old page leaves, `jump` scrolls while nothing is seen, the new page comes in from the other side. */
  function turn(dir, jump) {
    clearTimeout(timer);
    sum = 0;
    if (still.matches) {
      busyUntil = performance.now() + REST / 2;
      root.dataset.turn = "jump";
      jump();
      delete root.dataset.turn;
      return;
    }
    busyUntil = performance.now() + REST;
    root.style.setProperty("--turn", dir);
    root.dataset.turn = "leave";
    timer = setTimeout(() => {
      root.dataset.turn = "jump";
      jump();
      root.getBoundingClientRect(); // the start of the arrival has to be painted without a transition
      timer = setTimeout(() => delete root.dataset.turn, 30);
    }, LEAVE);
  }

  function turnBy(dir) {
    const all = places();
    const next = indexAt(all, scrollY) + dir;
    if (!all[next]) return false;
    turn(dir, () => scrollTo({ top: dir > 0 ? all[next].start : all[next].end, behavior: "instant" }));
    return true;
  }

  const elsewhere = (target) => document.querySelector("dialog[open], #menu:popover-open") || target.closest?.(".panel");

  addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.shiftKey || elsewhere(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? innerHeight : 1);
    const dir = Math.sign(delta);
    if (!dir) return;
    event.preventDefault();
    const now = performance.now();
    const size = Math.abs(delta);
    const fresh = now - last.time > PAUSE || dir !== last.dir;
    // A touchpad runs out by itself: smaller and smaller steps after a turn are not a new wish.
    const fading = size < NOTCH || size < last.size;
    last = { time: now, dir, size };
    if (now < busyUntil) return;
    const all = places();
    const here = all[indexAt(all, scrollY)];
    const atEdge = dir > 0 ? scrollY >= here.end - 2 : scrollY <= here.start + 2;
    if (fresh || (spent && !fading)) {
      spent = false;
      free = atEdge;
      sum = 0;
      aim = scrollY;
    }
    if (spent) return;
    if (!free) {
      // Only as far as the edge of this chapter.
      aim = Math.min(Math.max(aim + delta, Math.min(here.start, scrollY)), Math.max(here.end, scrollY));
      scrollTo({ top: aim, behavior: still.matches || size < NOTCH ? "instant" : "smooth" });
      return;
    }
    sum += size;
    if (size >= NOTCH || sum >= PULL) spent = turnBy(dir);
  }, { passive: false });

  addEventListener("keydown", (event) => {
    const dir = { PageDown: 1, PageUp: -1 }[event.key];
    if (!dir || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || elsewhere(event.target)) return;
    const all = places();
    const here = all[indexAt(all, scrollY)];
    if (dir > 0 ? scrollY < here.end - 2 : scrollY > here.start + 2) return; // the browser scrolls inside the chapter
    event.preventDefault();
    if (performance.now() >= busyUntil) turnBy(dir);
  });

  // Links to chapters turn the page too. The address changes as with any link, so "back" works.
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href^='#']");
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const goal = document.getElementById(link.hash.slice(1));
    if (!goal) return;
    event.preventDefault();
    const dir = goal.getBoundingClientRect().top < 0 ? -1 : 1;
    turn(dir, () => {
      if (location.hash === link.hash) goal.scrollIntoView({ behavior: "instant" });
      else location.hash = link.hash;
    });
  });
}
