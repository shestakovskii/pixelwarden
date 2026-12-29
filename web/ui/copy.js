// A button that takes a command or an address along: data-copy names the element with the text.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";

const SAID = 2000; // ms

export function startCopying() {
  for (const button of document.querySelectorAll("[data-copy]")) {
    let timer = 0;
    const say = (key) => {
      button.dataset.i18n = key; // so that a change of language finds the right word
      button.textContent = t(key);
    };
    button.setAttribute("aria-live", "polite");
    button.addEventListener("click", async () => {
      const source = $(button.dataset.copy);
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(source.textContent);
        say("prove.copied");
        timer = setTimeout(say, SAID, "prove.copy");
      } catch {
        // Not allowed here: it is marked, ready to be copied by hand.
        say("prove.copy");
        getSelection().selectAllChildren(source);
      }
    });
  }
}
