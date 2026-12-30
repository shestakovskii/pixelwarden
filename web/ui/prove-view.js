// "Do it here", beside `npm run verify`: the visitor's browser compares the records of this page with testnet. Nothing is sent.
import { checkRecords } from "../../src/records.js";
import { $ } from "./dom.js";
import { failure } from "./failure.js";
import { t } from "./i18n/i18n.js";

/** known: { tripwire, wasmHash, steps }, what this page says. */
export function createProve({ server, known }) {
  const button = $("ask-ledger");
  const answer = $("ask-answer");
  let said = []; // each the arguments of t()
  let look = "";

  function render() {
    if (!said.length) return; // until then the line says what the button does
    delete answer.dataset.i18n;
    answer.textContent = said.map((words) => t(...words)).join(" ");
    answer.className = look;
  }
  function say(words, how) {
    [said, look] = [words, how];
    render();
  }

  button.addEventListener("click", async () => {
    button.disabled = true;
    say([["prove.asking"]], "shimmer");
    try {
      const { count, wrong, old, sameCode } = await checkRecords(server, known);
      const words = [];
      if (wrong) words.push(["prove.differs", { wrong, count }]);
      if (!sameCode) words.push(["prove.otherCode"]);
      const isBad = words.length > 0;
      if (!isBad) words.push(["prove.holds", { count }]);
      if (old) words.push(["prove.old"]);
      say(words, isBad ? "error" : "");
    } catch (error) {
      say([failure("prove.failed", error)], "error");
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener("pw:locale", render);
}
