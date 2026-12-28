import { StrKey } from "@stellar/stellar-sdk";
import { args, toHex } from "../../src/network.js";
import { readPassport } from "../../src/passport.js";
import examples from "../examples.json";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { explorerLink } from "./story-view.js";

const VERDICT = {
  Unchanged: ["ok", "passport.unchanged"],
  Changed: ["tripped", "passport.changed"],
  NotApproved: ["", "passport.notApproved"],
};

function sourceText({ repo, attested }) {
  if (!repo) return t("passport.source.none");
  const answer = attested === null ? "unknown" : attested ? "attested" : "missing";
  return t(`passport.source.${answer}`, { repo });
}

/** The form that reads one contract and shows its passport. */
export function createCheck({ testnet, tripwire, store, onVerdict }) {
  const form = $("check");
  const submit = form.querySelector("button[type=submit], button:not([type])");
  let latest = 0;
  let shown = null;

  function passportNodes({ passport, approval }) {
    const list = element("dl");
    const row = (key, value) => {
      const cell = element("dd");
      cell.append(value);
      list.append(element("dt", t(key)), cell);
    };
    row("passport.contract", explorerLink(passport.contractId, `contract/${passport.contractId}`));
    row("passport.type", t(`passport.kind.${passport.kind}`));
    const nodes = [element("h3", t(approval ? VERDICT[approval.status][1] : "passport.found")), list];
    if (!passport.wasmHash) return nodes;

    row("passport.now", element("code", passport.wasmHash));
    if (approval?.approved) row("passport.approved", element("code", approval.approved));
    row("passport.source", sourceText(passport));
    const watched = store.isWatched(passport.contractId);
    const watch = element("button", t(watched ? "check.saved" : "check.save"), { type: "button" });
    watch.disabled = watched;
    watch.addEventListener("click", () => store.watch(passport.contractId, passport.wasmHash));
    return [...nodes, watch];
  }

  function render() {
    if (!shown) return;
    form.classList.toggle("is-busy", Boolean(shown.reading));
    if (shown.reading) {
      $("passport").className = "is-reading";
      $("passport").replaceChildren(element("p", t("check.reading"), { class: "shimmer" }));
      return;
    }
    $("passport").className = shown.approval ? VERDICT[shown.approval.status][0] : "";
    $("passport").replaceChildren(
      ...(shown.error ? [element("p", t(...shown.error), { class: "error" })] : passportNodes(shown)),
    );
  }

  const show = (result) => {
    shown = result;
    render();
  };

  async function readApproval(owner, contractId) {
    const report = await testnet.read(
      tripwire,
      "check",
      args.address(owner),
      args.address(contractId),
    );
    return { status: report.status[0], approved: report.approved && toHex(report.approved) };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const thisCheck = ++latest;
    const outdated = () => thisCheck !== latest;
    const contractId = form.elements.contract.value.trim();
    const owner = form.elements.owner.value.trim();
    submit.disabled = false;
    if (!StrKey.isValidContract(contractId)) return show({ error: ["check.badContract"] });
    if (owner && !StrKey.isValidEd25519PublicKey(owner) && !StrKey.isValidContract(owner)) {
      return show({ error: ["check.badOwner"] });
    }
    submit.disabled = true;
    show({ reading: true });
    try {
      const [passport, approval] = await Promise.all([
        readPassport(testnet.server, contractId),
        owner ? readApproval(owner, contractId) : null,
      ]);
      if (outdated()) return;
      show({ passport, approval });
      if (approval) onVerdict(approval.status);
    } catch (error) {
      if (!outdated()) show({ error: ["check.failed", { reason: error.message }] });
    } finally {
      if (!outdated()) submit.disabled = false;
    }
  });

  for (const [name, { contractId, owner }] of Object.entries(examples)) {
    const button = element("button", "", {
      type: "button",
      class: "example",
      "data-i18n": `check.example.${name}`,
    });
    button.addEventListener("click", () => {
      form.elements.contract.value = contractId;
      form.elements.owner.value = owner;
      form.requestSubmit();
    });
    $("examples").append(button);
  }
  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
}
