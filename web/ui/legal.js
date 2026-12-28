// What the page keeps and sends, and on what terms it may be used: two dialogs, opened by #privacy and #terms.
import { $, button, element, labelled } from "./dom.js";
import { applyI18n, getLocale, t } from "./i18n/i18n.js";

/** Name of the page -> how many parts it has; their texts are legal.<name>.<number>.title and .text. */
const PAGES = { privacy: 6, terms: 6 };
const WRITTEN = "2026-12-28"; // change it together with the texts

export function createLegal({ onOpen }) {
  const dialogs = Object.entries(PAGES).map(([name, parts]) => {
    const dialog = $(name);
    const words = element("div");
    const day = element("p", "", { class: "note" });
    words.append(labelled(`legal.${name}.title`, { id: `${name}-title` }, "h2"), day);
    const head = element("div", "", { class: "dialog-head" });
    head.append(words, button("profile.close", () => dialog.close(), { class: "quiet" }));
    dialog.replaceChildren(head);
    for (let part = 1; part <= parts; part++) {
      dialog.append(labelled(`legal.${name}.${part}.title`, {}, "h3"), labelled(`legal.${name}.${part}.text`, {}, "p"));
    }
    dialog.addEventListener("close", () => {
      // The address leads to the page again, not to this text.
      if (location.hash === `#${name}`) history.replaceState(history.state, "", location.pathname + location.search);
      onOpen();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    return { dialog, day };
  });

  function translate() {
    for (const { dialog, day } of dialogs) {
      applyI18n(dialog);
      day.textContent = t("legal.day", { day: new Intl.DateTimeFormat(getLocale(), { dateStyle: "long" }).format(new Date(`${WRITTEN}T12:00`)) });
    }
  }

  /** Opens the one the address leads to, if it does. */
  function openLink() {
    const name = location.hash.slice(1);
    if (!Object.hasOwn(PAGES, name)) return;
    for (const other of document.querySelectorAll("dialog[open]")) if (other !== $(name)) other.close();
    if ($(name).open) return;
    $(name).scrollTop = 0;
    $(name).showModal();
    onOpen();
  }

  // Before pages.js, which would look for a page of this name.
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href='#privacy'], a[href='#terms']");
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    history.replaceState(history.state, "", link.hash);
    openLink();
  });
  window.addEventListener("hashchange", openLink);
  window.addEventListener("pw:locale", translate);
  translate();
  return { openLink };
}
