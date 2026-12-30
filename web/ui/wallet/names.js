// How the page names a contract: its address, and what it is when we know that.
import recorded from "../../recorded-run.json" with { type: "json" };
import { element, short } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";

const DEMO = new Set(recorded.steps.flatMap(({ wasmHash }) => wasmHash ?? []));

/** wasmHash: the code it runs now, or null. An account may stand there too. */
export function nameOf(address, wasmHash = null) {
  const node = element("span", "", { class: "who" });
  if (DEMO.has(wasmHash)) node.append(element("b", t("dash.demo")));
  node.append(explorerLink(short(address), `${address.startsWith("G") ? "account" : "contract"}/${address}`));
  return node;
}
