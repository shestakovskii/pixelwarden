// One notch of the wheel turns one page. A chapter taller than the window first scrolls to its end,
// and only a new movement turns it. Fingers scroll the page as usual.
import { COME, LEAVE, TURN, still } from "./motion.js";
import { createTurns } from "./turns.js";

const NOTCH = 30; // px: a mouse wheel moves in big steps, a touchpad in small ones...
const PULL = 90; // px: ...that add up to this
const PAUSE = 260; // ms without the wheel: the next movement is a new one
const REST = TURN + 30; // ms from one turn to the next
const SPIN = 110; // ms: notches closer together than this are one spin of the wheel
const PLACE = "pixelwarden.place"; // where he was when the page was closed or loaded anew
const PUSHES = 3; // so many times down past the end open the secret page
const SWIPE = 60; // px: a finger that wants to go on
const SLACK = 30; // px: a page that is only this much taller than the window ends with empty room, nobody has to scroll for that
const MOUSE = 100; // px: one notch of a mouse, less when the page is zoomed in

/**
 * onTurn(chapter, dir): the page turns to this one now, dir 1 is down, so whatever goes with it can start.
 * onPush(share): somebody goes on where the page ends; share of the way to the secret page, 0 when he went elsewhere.
 */
export function createPages({ onTurn = () => {}, onPush = () => {} } = {}) {
  const root = document.documentElement;
  const every = [...document.querySelectorAll("[data-mood]")];
  const chapters = () => every.filter(({ hidden }) => !hidden);
  /** The one page nobody is told of. Others that are hidden have nothing on them yet. */
  const secret = every.find(({ dataset }) => "secret" in dataset);
  const turns = createTurns();
  let busyUntil = 0;
  let aim = 0; // where the scrolling inside a chapter is going
  let last = { time: 0, dir: 0, size: 0 };
  let sum = 0;
  let free = false; // this movement began at the edge, so it may turn the page
  let spent = false; // this movement has already turned a page
  let timer = 0;
  let pushes = 0; // past the end, see push()
  let stand = null; // the chapter the visitor is in, how far, and the layout this was read in

  /** Where each chapter starts and where its last line is at the bottom of the window. */
  function places() {
    const most = root.scrollHeight - innerHeight;
    return chapters().map((chapter, i, { length }) => {
      const box = chapter.getBoundingClientRect();
      const start = i ? Math.min(box.top + scrollY, most) : 0;
      const end = i === length - 1 ? most : Math.max(start, box.bottom + scrollY - innerHeight);
      return { start: Math.round(start), end: Math.round(end) };
    });
  }
  const indexAt = (all, y) => Math.max(0, all.findLastIndex(({ start }) => start <= y + innerHeight / 2));

  /** Texts of another language, another window: heights change, but the visitor stays where he was. */
  const layout = () => `${root.clientWidth}:${root.scrollHeight}`;
  function remember() {
    if (root.dataset.turn) return;
    const all = places();
    // Not before keepPlace() has seen the new layout, unless the chapter is still where it was: then it is he who scrolls.
    if (stand && stand.layout !== layout() && (stand.width !== root.clientWidth || stand.start !== all[stand.index].start)) return;
    const index = indexAt(all, scrollY);
    stand = { index, start: all[index].start, offset: scrollY - all[index].start, width: root.clientWidth, layout: layout() };
  }
  function keepPlace() {
    if (root.dataset.turn) return; // the turn ends at the right place by itself, see settle()
    const now = layout();
    if (stand && stand.layout !== now) {
      const { start, end } = places()[stand.index];
      // On the way between two chapters he stays between them.
      const lowest = start + Math.max(end - start, innerHeight / 2 - 1);
      // The chapter is where it was and only grew: whoever scrolls in it now, such as to an answer, is not called back.
      if (start !== stand.start || scrollY > lowest) scrollTo({ top: Math.min(start + stand.offset, lowest), behavior: "instant" });
      Object.assign(stand, { start, width: root.clientWidth, layout: now });
    }
    remember();
  }
  const settle = () => {
    stand = null;
    remember();
  };

  /** The new page stands in its place, still covered. An IntersectionObserver would tell only when the turn is over. */
  const tell = () => dispatchEvent(new Event("pw:page"));

  /** The old page leaves, `jump` scrolls while nothing is seen, then the new page comes. */
  function turn(dir, goal, jump) {
    clearTimeout(timer);
    turns.stop();
    sum = 0;
    if (pushes) onPush((pushes = 0));
    onTurn(goal, dir);
    goal.classList.add("is-seen"); // it comes in once, not piece by piece on top of that
    if (still.matches) {
      busyUntil = performance.now() + REST / 2;
      root.dataset.turn = "jump";
      jump();
      delete root.dataset.turn;
      settle();
      return;
    }
    busyUntil = performance.now() + REST;
    root.dataset.turn = "leave";
    turns.leave(chapters()[indexAt(places(), scrollY)], dir);
    timer = setTimeout(() => {
      root.dataset.turn = "jump";
      jump();
      turns.come(goal, dir);
      tell();
      timer = setTimeout(() => {
        turns.stop();
        delete root.dataset.turn;
        settle();
      }, COME);
    }, LEAVE);
  }

  /** Whoever got here with a key goes on from here with the next one: what was pressed is hidden by now, or far away. */
  function enter(goal) {
    const place = goal.matches("[data-mood]") ? (goal.querySelector("h1, h2") ?? goal) : goal;
    if (place.tabIndex < 0) place.tabIndex = -1;
    place.focus({ preventScroll: true });
  }

  function turnBy(dir, withFocus = false) {
    const all = places();
    const next = indexAt(all, scrollY) + dir;
    if (!all[next]) return dir > 0 && push();
    const goal = chapters()[next];
    turn(dir, goal, () => {
      scrollTo({ top: dir > 0 ? all[next].start : all[next].end, behavior: "instant" });
      if (withFocus) enter(goal);
    });
    return true;
  }

  /** Once more down where the page ends. The last time there is one more page after all. */
  function push() {
    if (!secret?.hidden) return false;
    pushes++;
    busyUntil = performance.now() + PAUSE;
    onPush(pushes / PUSHES);
    if (pushes < PUSHES) return true;
    secret.hidden = false;
    return turnBy(1);
  }
  const atTheEnd = () => scrollY >= root.scrollHeight - innerHeight - 2;

  /** A long list with a scroll of its own; a short one belongs to the page. */
  const inList = (target) => {
    const list = target.closest?.("[data-scrolls]");
    return list && list.scrollHeight > list.clientHeight + 1;
  };
  const elsewhere = (target) => document.querySelector("dialog[open], #menu:popover-open") || target.closest?.(".panel, #notices") || inList(target);

  // Without movement the page scrolls as any page does. With it again, no chapter is left standing half in the window.
  still.addEventListener("change", () => {
    if (still.matches) return;
    const all = places();
    const { start, end } = all[indexAt(all, scrollY)];
    scrollTo({ top: Math.min(Math.max(scrollY, start), end), behavior: "smooth" });
  });
  addEventListener("scroll", remember, { passive: true });
  // Whoever goes back up has changed his mind.
  addEventListener("scroll", () => {
    if (pushes && !atTheEnd()) onPush((pushes = 0));
  }, { passive: true });
  // The browser would go back to a number of pixels, and only once the page is long enough.
  addEventListener("pagehide", () => {
    if (!stand) return;
    history.scrollRestoration = "manual";
    try {
      sessionStorage.setItem(PLACE, JSON.stringify([chapters()[stand.index].id, stand.offset]));
    } catch {
      // No storage: it begins at the top.
    }
  });
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) history.scrollRestoration = "auto"; // it was only asleep, nothing has moved
  });
  try {
    const [id, offset] = JSON.parse(sessionStorage.getItem(PLACE)) ?? [];
    let place = every.find((chapter) => chapter.id === id);
    if (place && "made" in place.dataset) place = every.find((chapter) => chapter.id === place.dataset.partOf); // what was on it is gone
    const { type } = performance.getEntriesByType("navigation")[0] ?? {};
    if (place && ["reload", "back_forward"].includes(type)) {
      place.hidden = false; // whoever was on the secret page had opened it
      stand = { index: chapters().indexOf(place), offset, layout: "" };
      keepPlace();
    }
  } catch {
    // Nothing kept.
  }
  // Not before all is loaded, or the browser would scroll to its number of pixels after all.
  const own = () => setTimeout(() => (history.scrollRestoration = "auto"));
  if (document.readyState === "complete") own();
  else addEventListener("load", own, { once: true });
  const heights = new ResizeObserver(keepPlace);
  for (const chapter of every) heights.observe(chapter);

  addEventListener("wheel", (event) => {
    if (document.querySelector("dialog[open]") && !event.ctrlKey && !event.target.closest?.("dialog, #menu, #notices")) event.preventDefault();
    if (still.matches && event.deltaY > 0 && atTheEnd() && !elsewhere(event.target)) {
      if (event.timeStamp - last.time > PAUSE) push();
      last.time = event.timeStamp;
    }
    if (still.matches || event.ctrlKey || event.shiftKey || elsewhere(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? innerHeight : 1);
    const dir = Math.sign(delta);
    if (!dir) return;
    event.preventDefault();
    const now = event.timeStamp; // when it was turned: a busy page hears of it later
    const size = Math.abs(delta);
    const gap = now - last.time;
    const fresh = gap > PAUSE || dir !== last.dir;
    // A touchpad runs out by itself: after a turn only a clear push is a new wish. Notches of a mouse are all alike,
    // so there a new wish is a notch that does not belong to the same spin.
    const notch = size >= last.size && (size >= MOUSE || (size === last.size && size >= MOUSE / Math.max(devicePixelRatio, 1) - 1));
    const again = (notch && gap > SPIN) || (size >= NOTCH && size > last.size * 1.6 && (last.size < MOUSE || gap > SPIN)); // a busy browser adds notches up
    last = { time: now, dir, size };
    if (now < busyUntil) return;
    const all = places();
    const here = all[indexAt(all, scrollY)];
    const atEdge = dir > 0 ? scrollY >= here.end - SLACK : scrollY <= here.start + SLACK;
    if (fresh || (spent && again)) {
      spent = false;
      free = atEdge;
      sum = 0;
      aim = scrollY;
    }
    if (spent) return;
    if (!free) {
      // Only as far as the edge of this chapter.
      aim = Math.min(Math.max(aim + delta, Math.min(here.start, scrollY)), Math.max(here.end, scrollY));
      scrollTo({ top: aim, behavior: size < NOTCH ? "instant" : "smooth" });
      return;
    }
    sum += size;
    if (size >= NOTCH || sum >= PULL) spent = turnBy(dir);
  }, { passive: false });

  // A finger that pulls on at the end. Else fingers scroll the page as usual.
  let pull = null;
  addEventListener("touchstart", ({ touches, target }) => {
    pull = touches.length === 1 && atTheEnd() && !elsewhere(target) ? touches[0].clientY : null;
  }, { passive: true });
  addEventListener("touchend", ({ changedTouches }) => {
    if (pull !== null && pull - changedTouches[0].clientY > SWIPE && atTheEnd()) push();
    pull = null;
  }, { passive: true });

  addEventListener("keydown", (event) => {
    const dir = { PageDown: 1, PageUp: -1 }[event.key];
    if (!dir || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || elsewhere(event.target)) return;
    if (still.matches) {
      if (dir > 0 && !event.repeat && atTheEnd()) push();
      return;
    }
    const all = places();
    const here = all[indexAt(all, scrollY)];
    event.preventDefault();
    if (performance.now() < busyUntil) return;
    if (dir > 0 ? scrollY >= here.end - SLACK : scrollY <= here.start + SLACK) turnBy(dir);
    else scrollTo({ top: Math.min(Math.max(scrollY + dir * innerHeight * 0.85, here.start), here.end), behavior: "smooth" });
  });

  // Links to chapters turn the page too. The address changes as with any link, so "back" works.
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href^='#']");
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const goal = document.getElementById(link.hash.slice(1));
    if (!goal) return;
    event.preventDefault();
    const dir = goal.getBoundingClientRect().top < 0 ? -1 : 1;
    const page = goal.closest("[data-mood]") ?? every[0];
    turn(dir, page, () => {
      if (location.hash === link.hash) goal.scrollIntoView({ behavior: "instant" });
      else location.hash = link.hash;
      // A part in the middle of a page that fits in the window: the whole page is shown, not half of the next one.
      if (goal !== page && page.offsetHeight <= innerHeight + 2) page.scrollIntoView({ behavior: "instant" });
      if (!event.detail) enter(goal === page || goal.contains(page) ? page : goal);
    });
  });

  /** The visitor stays on the page he is on, although one before it comes or goes. */
  function put(page, hidden) {
    if (page.hidden === hidden) return;
    const here = chapters()[indexAt(places(), scrollY)];
    const before = here.getBoundingClientRect().top;
    page.hidden = hidden;
    stand = null;
    if (here !== page) scrollBy({ top: here.getBoundingClientRect().top - before, behavior: "instant" });
    remember();
    dispatchEvent(new Event("pw:pages"));
  }
  return {
    /** Is this the end of a page, with one more after it? The secret one does not count. */
    get atEnd() {
      const all = places();
      const at = indexAt(all, scrollY);
      return Math.abs(scrollY - all[at].end) <= SLACK && at < chapters().filter((chapter) => chapter !== secret).length - 1;
    },
    /** withFocus: it was asked for with a key. */
    next(withFocus) {
      if (performance.now() >= busyUntil) turnBy(1, withFocus);
    },
    /** Something is on this page now: it turns to it. */
    open(page) {
      put(page, false);
      const top = page.getBoundingClientRect().top;
      const isLost = document.activeElement === document.body; // what was pressed is gone, such as a window that led here
      if (Math.abs(top) < innerHeight / 2) return isLost && enter(page); // he is there already
      turn(Math.sign(top), page, () => {
        page.scrollIntoView({ behavior: "instant" });
        if (isLost) enter(page);
      });
    },
    /** Nothing is on it any more. */
    close(page) {
      const isHere = chapters()[indexAt(places(), scrollY)] === page;
      if (!isHere) return put(page, true);
      const before = document.getElementById(page.dataset.partOf);
      put(page, true);
      before.scrollIntoView({ behavior: "instant" });
    },
  };
}
