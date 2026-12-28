// The page is a row of chapters. The one in the middle of the window sets what the warden does.
import { $, element } from "./dom.js";
import { still } from "./motion.js";

/** The entry of the header menus where the visitor is now. Nothing: no entry leads here. */
export function markEntry(entry) {
  for (const link of document.querySelectorAll("#menu .panel a[href^='#']")) {
    if (link === entry) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
}

export function createChapters({ onChapter }) {
  const chapters = [...document.querySelectorAll("[data-mood]")];
  const rail = $("rail");
  const marks = chapters.map((chapter) => {
    const title = chapter.querySelector("h1, h2");
    const link = element("a", "", { href: `#${chapter.id === "hero" ? "top" : chapter.id}`, "aria-labelledby": title.id });
    rail.append(link);
    return link;
  });

  let current = null;
  function choose(chapter) {
    if (!chapter || chapter === current) return;
    current = chapter;
    chapter.classList.add("is-seen");
    chapters.forEach((other, i) => {
      if (other === chapter) marks[i].setAttribute("aria-current", "true");
      else marks[i].removeAttribute("aria-current");
    });
    const links = [...document.querySelectorAll("#menu .panel a[href^='#']")];
    // An entry may lead to a part of a chapter: it stays marked after it was chosen.
    const part = links.find(({ hash }) => hash === location.hash && chapter.contains(document.querySelector(hash)));
    markEntry(part ?? links.find(({ hash }) => hash === `#${chapter.dataset.partOf ?? chapter.id}`));
    onChapter(chapter);
  }

  let waiting = 0;
  function measure() {
    waiting = 0;
    const line = innerHeight * 0.5;
    choose(chapters.findLast((chapter) => chapter.getBoundingClientRect().top <= line) ?? chapters[0]);
    // Anything that has come into the window is shown, also after a jump over several chapters.
    for (const chapter of chapters) {
      if (chapter.getBoundingClientRect().top < innerHeight * 0.85) chapter.classList.add("is-seen");
    }
  }
  const later = () => (waiting ||= requestAnimationFrame(measure));
  addEventListener("scroll", later, { passive: true });
  addEventListener("resize", later);
  still.addEventListener("change", later);
  document.documentElement.classList.add("has-chapters");
  measure();
}
