// The tab "Tools" of the profile: everything a visitor can do here, without looking for its page.
import { isContract } from "../../../src/payer.js";
import { button, element, labelled } from "../dom.js";
import { t } from "../i18n/i18n.js";

/** The page each leads to; run: something is started there. */
const FREE = [
  { to: "main#story", title: "story.title", note: "nav.story.note" },
  { to: "main#rules", title: "story.run", note: "tools.run", run: "live" },
  { to: "main#prove", title: "prove.title", note: "nav.prove.note" },
];
const WITH_WALLET = [
  { to: "wallet#wallet", title: "nav.wallet", note: "tools.wallet" },
  { to: "wallet#trick", title: "trick.title", note: "ad.3" },
  { to: "wallet#pay", title: "pay.title", note: "tools.pay" },
  { to: "wallet#rights", title: "rights.title", note: "tools.rights" },
];
const FILES = { main: "./", wallet: "./wallet.html" };

/**
 * page: "main" or "wallet", the one we are on. check(address): shows what is known of a contract.
 * runs: name -> what starts it, for those that can be started from here. close(): the profile makes room.
 */
export function createTools({ page, check, runs = {}, close }) {
  const input = element("input", "", { name: "contract", spellcheck: "false", autocomplete: "off", autocapitalize: "off", placeholder: "C...", "aria-describedby": "tool-check-error" });
  const problem = element("p", "", { class: "error", id: "tool-check-error", "aria-live": "polite" });
  const form = element("form", "", { class: "tool-check", novalidate: "" });
  const label = element("label");
  label.append(labelled("check.contract"), input);
  form.append(label, button("check.submit", () => {}, { type: "submit" }), problem);
  const say = (key) => {
    problem.textContent = key ? t(key) : "";
    input.setAttribute("aria-invalid", String(Boolean(key)));
  };
  input.addEventListener("input", () => say(null));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const address = input.value.trim();
    if (!isContract(address)) {
      say(address ? "check.badContract" : "check.noContract");
      return input.focus();
    }
    close();
    check(address);
  });

  function row({ to, title, note, run }) {
    const [file, id] = to.split("#");
    const isHere = file === page;
    const item = element("li");
    const link = labelled(title, { href: `${isHere ? "" : FILES[file]}#${id}` }, "a");
    // It closes first: pages.js hears of the press later and turns to the page.
    if (isHere) link.addEventListener("click", (event) => {
      close();
      if (!runs[run]) return;
      event.preventDefault();
      runs[run]();
    });
    item.append(link, labelled(note, { class: "note" }));
    return item;
  }
  function group(title, first, entries) {
    const list = element("ul", "", { class: "tool-list" });
    list.append(...entries.map(row));
    const node = element("section");
    node.append(labelled(title, {}, "h3"), ...first, list);
    return node;
  }
  const node = element("div", "", { class: "columns" });
  node.append(group("tools.free", [form], FREE), group("tools.play", [], WITH_WALLET));
  return node;
}
