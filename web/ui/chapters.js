// The page is a row of chapters. The one in the middle of the window sets what the warden does.
import { $, element } from "./dom.js";
import { markEntry } from "./menu.js";
import { still } from "./motion.js";

export function createChapters({ onChapter }) {
  const chapters = [...document.querySelectorAll("[data-mood]")];
  const rail = $("rail");
  // The secret page is on no list.
  const marks = chapters.filter((chapter) => !("secret" in chapter.dataset)).map((chapter) => {
    const title = chapter.querySelector("h1, h2");
    const link = element("a", "", { href: `#${chapter.id === "hero" ? "top" : chapter.id}`, "aria-labelledby": title.id });
    rail.append(link);
    return link;
  });

  /** A page that has nothing on it yet has no mark. */
  const marksOf = chapters.filter((chapter) => !("secret" in chapter.dataset));
  const update = () => marks.forEach((mark, i) => (mark.hidden = marksOf[i].hidden));
  let current = null;
  function choose(chapter) {
    if (!chapter || chapter === current) return;
    current = chapter;
    chapter.classList.add("is-seen");
    marks.forEach((mark, i) => {
      if (chapters[i] === chapter) mark.setAttribute("aria-current", "true");
      else mark.removeAttribute("aria-current");
    });
    const links = [...document.querySelectorAll("#menu .panel a[href^='#']")];
    markEntry(links.find(({ hash }) => hash === `#${chapter.id}`) ?? links.find(({ hash }) => hash === `#${chapter.dataset.partOf}`));
    onChapter(chapter);
  }

  let waiting = 0;
  let layout = "";
  function measure() {
    waiting = 0;
    update();
    // Another window or other texts: pages.js first puts the visitor back where he was, one frame later it is true again.
    const now = `${innerWidth}:${innerHeight}:${document.documentElement.scrollHeight}`;
    if (layout && layout !== now) {
      layout = now;
      later();
      return;
    }
    layout = now;
    const line = innerHeight * 0.5;
    choose(chapters.findLast((chapter) => !chapter.hidden && chapter.getBoundingClientRect().top <= line) ?? chapters[0]);
    // Anything that has come into the window is shown, also after a jump over several chapters.
    for (const chapter of chapters) {
      if (chapter.getBoundingClientRect().top < innerHeight * 0.85) chapter.classList.add("is-seen");
    }
  }
  const later = () => (waiting ||= requestAnimationFrame(measure));
  addEventListener("scroll", later, { passive: true });
  addEventListener("resize", later);
  addEventListener("pw:pages", later);
  still.addEventListener("change", later);
  document.documentElement.classList.add("has-chapters");
  measure();
}
