// The film: one minute with sound, opened by any link to #film. It lies over the whole page, which rests meanwhile.
import { $, button, element, labelled } from "./dom.js";
import { applyI18n, getLocale, t } from "./i18n/i18n.js";

/** When each line is spoken, in seconds: film.words.<number>, and the last one is the title of the page's end. */
const SPOKEN = [
  [1.3, 2.9], [3, 5.5], [6, 8.9], [9.1, 12], [12.7, 16.3], [16.4, 18.7], [18.8, 20.8], [21.1, 23.4], [23.7, 26], [26.9, 28.3], [28.9, 30.6],
  [30.9, 33.6], [33.7, 37.1], [37.9, 39.8], [40.7, 43.2], [43.8, 45.2], [45.3, 47.5], [48.4, 49.8], [49.9, 52.5], [52.9, 56.7], [59.5, 62],
];
const wordsOf = (index) => t(index < SPOKEN.length - 1 ? `film.words.${index + 1}` : "footer.title");

/** onToggle() is called after it has opened and after it has closed. */
export function createFilm({ onToggle }) {
  const dialog = $("film");
  const video = element("video", "", { src: "./film.mp4", controls: "", playsinline: "", preload: "none", poster: "./film.jpg", width: 1280, height: 720, "aria-labelledby": "film-title" });
  const failed = labelled("film.error", { class: "error", role: "alert", hidden: "" }, "p");
  const head = element("div", "", { class: "dialog-head" });
  const words = element("div");
  words.append(labelled("film.title", { id: "film-title" }, "h2"));
  head.append(words, button("profile.close", () => dialog.close(), { class: "quiet" }));
  dialog.append(head, video, failed, labelled("film.note", { class: "note" }, "p"));

  // The English words are part of the picture, at the bottom. Other languages get theirs at the top.
  const track = video.addTextTrack("subtitles", "PixelWarden", "");
  const cues = SPOKEN.map(([from, to]) => Object.assign(new VTTCue(from, to, ""), { line: 0 }));
  cues.forEach((cue) => track.addCue(cue));

  function translate() {
    applyI18n(dialog);
    cues.forEach((cue, index) => (cue.text = wordsOf(index)));
    track.mode = getLocale() === "en" ? "disabled" : "showing";
  }

  video.addEventListener("error", () => (failed.hidden = false));

  function open() {
    if (document.querySelector("dialog[open]")) return; // this one, or one beside him
    dialog.showModal();
    onToggle();
    failed.hidden = true;
    if (video.error) video.load();
    // Whoever comes by a link has not touched the page yet: the browser refuses the sound, and the play button waits.
    video.play().catch(() => {});
  }

  dialog.addEventListener("close", () => {
    video.pause();
    if (video.ended) video.currentTime = 0;
    // The address leads to the page again, not to the film.
    if (location.hash === "#film") history.replaceState(history.state, "", location.pathname + location.search);
    onToggle();
  });
  // A press next to the film closes it. One that began inside, on the time line for example, does not.
  let outside = false;
  const isOutside = ({ target, clientX, clientY }) => {
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    return target === dialog && (clientX < left || clientX > right || clientY < top || clientY > bottom);
  };
  dialog.addEventListener("pointerdown", (event) => (outside = isOutside(event)));
  dialog.addEventListener("click", (event) => {
    if (outside && isOutside(event)) dialog.close();
  });

  const openLink = () => {
    if (location.hash === "#film") open();
  };
  // Before pages.js, which would look for a page of this name.
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href='#film']");
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    open();
  });
  window.addEventListener("hashchange", openLink);
  window.addEventListener("pw:locale", translate);
  translate();
  return { openLink };
}
