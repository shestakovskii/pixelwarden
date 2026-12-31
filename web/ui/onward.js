// At the end of every page a small sign that there is one more after it. A press on it goes there. A page that is taller
// than the window shows it only when its last line is there, so it never lies on words.
import { element, pixels } from "./dom.js";
import { applyI18n } from "./i18n/i18n.js";

const SIGN = "M0 0h2v1h1v1h1v1h1v1h1v-1h1v-1h1v-1h1v-1h2v2h-1v1h-1v1h-1v1h-1v1h-1v1h-2v-1h-1v-1h-1v-1h-1v-1h-1z";

/** pages: what createPages() gave back. */
export function createOnward(pages) {
  const sign = element("button", "", { id: "onward", type: "button", "data-i18n-attr": "aria-label:hero.scroll;title:hero.scroll" });
  const picture = pixels(SIGN);
  picture.setAttribute("viewBox", "0 0 11 7");
  sign.append(picture);
  applyI18n(sign);
  document.body.append(sign);
  sign.addEventListener("click", ({ detail }) => pages.next(!detail)); // 0: pressed with a key
  let frame = 0;
  const look = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      sign.hidden = !pages.atEnd;
    });
  };
  for (const name of ["scroll", "resize", "pw:page", "pw:pages"]) addEventListener(name, look, { passive: true });
  new ResizeObserver(look).observe(document.body); // another language, or an answer that has come
  look();
}
