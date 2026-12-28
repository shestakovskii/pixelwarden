import { StrKey } from "@stellar/stellar-sdk";
import { args, toHex } from "../../src/network.js";
import { readPassport } from "../../src/passport.js";
import examples from "../examples.json";
import { $, element, labelled } from "./dom.js";
import { failure } from "./failure.js";
import { createFileView } from "./file-view.js";
import { t } from "./i18n/i18n.js";
import { createMound } from "./mound.js";
import { status, statusRow } from "./status.js";
import { explorerLink, fetchShownWasm } from "./story-view.js";

const VERDICT = {
  Unchanged: { look: "ok", title: "passport.unchanged", sign: "ok", word: "status.same" },
  Changed: { look: "tripped", title: "passport.changed", sign: "bad", word: "status.changed" },
  NotApproved: { look: "", title: "passport.notApproved", sign: "info", word: "status.notApproved" },
};

const SAME_FILE = { look: "ok", title: "passport.sameFile" };
const OTHER_FILE = { look: "tripped", title: "passport.otherFile" };
const FOUND = { look: "", title: "passport.found" };

function sourceAnswer({ repo, attested }) {
  if (!repo) return "none";
  return attested === null ? "unknown" : attested ? "attested" : "missing";
}

/** The form that reads one contract and shows its passport. onRead(): a contract was read. onVerdict(good): there is something to compare, and the answer. */
export function createCheck({ testnet, tripwire, store, onRead, onVerdict, onWatch }) {
  const form = $("check");
  const submit = form.querySelector("button[type=submit]");
  const mound = createMound($("mound"));
  let latest = 0;
  let shown = null;

  /** True, false, or null when there is no file or no code to compare it with. */
  const sameFile = () => (file.hash && shown?.passport?.wasmHash ? file.hash === shown.passport.wasmHash : null);

  /** The title and the colour of the passport. Bad news goes first. */
  function verdict() {
    const approval = shown.approval?.status;
    if (approval !== "Changed" && sameFile() === false) return OTHER_FILE;
    if (approval) return VERDICT[approval];
    return sameFile() ? SAME_FILE : FOUND;
  }

  function statuses({ passport, approval }) {
    const list = [];
    if (approval) {
      const { sign, word } = VERDICT[approval.status];
      list.push(status(sign, t("status.code"), t(word)));
    }
    if (sameFile() !== null) {
      list.push(status(sameFile() ? "ok" : "bad", t("status.file"), t(sameFile() ? "status.sameFile" : "status.otherFile")));
    }
    const source = sourceAnswer(passport);
    list.push(status(source === "attested" ? "ok" : "info", t("passport.source"), t(`status.source.${source}`)));
    return statusRow(list);
  }

  function passportNodes({ passport, approval }) {
    const list = element("dl");
    const row = (key, value) => {
      const cell = element("dd");
      cell.append(value);
      list.append(element("dt", t(key)), cell);
    };
    const title = element("h3", t(verdict().title));
    row("passport.contract", explorerLink(passport.contractId, `contract/${passport.contractId}`));
    row("passport.type", t(`passport.kind.${passport.kind}`));
    if (!passport.wasmHash) return [title, list];

    row("passport.now", element("code", passport.wasmHash));
    if (approval?.approved) row("passport.approved", element("code", approval.approved));
    if (file.hash) row("passport.file", element("code", file.hash));
    row("passport.source", t(`passport.source.${sourceAnswer(passport)}`, { repo: passport.repo }));
    const watched = store.isWatched(passport.contractId);
    const watch = element("button", t(watched ? "check.saved" : "check.save"), { type: "button" });
    watch.disabled = watched;
    watch.addEventListener("click", () => {
      // The payer approved other code: he must not hear "Same code" about the one that replaced it.
      store.watch(passport.contractId, passport.wasmHash, approval?.approved ?? undefined);
      onWatch();
    });
    return [title, statuses({ passport, approval }), list, watch];
  }

  function render() {
    if (!shown) return;
    form.classList.toggle("is-busy", Boolean(shown.reading));
    if (shown.reading) {
      $("passport").className = "is-reading";
      $("passport").replaceChildren(element("p", t("check.reading"), { class: "shimmer" }));
      return;
    }
    $("passport").className = shown.error ? "" : verdict().look;
    $("passport").replaceChildren(
      ...(shown.error ? [element("p", t(...shown.error), { class: "error" })] : passportNodes(shown)),
    );
  }

  /** The letters and the warden answer once per result, not on every repaint. */
  function answer() {
    render();
    const { look } = verdict();
    mound.set(shown.reading ? "busy" : shown.error || look === "tripped" ? "bad" : look || "rest");
    if (look) onVerdict(look === "ok");
  }
  const show = (result) => {
    shown = result;
    answer();
  };

  const file = createFileView({
    onChange: () => {
      if (shown?.passport) answer();
    },
  });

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
      if (approval?.approved && passport.wasmHash) {
        store.compareWithApproved(contractId, approval.approved, passport.wasmHash);
      }
      show({ passport, approval });
      onRead();
    } catch (error) {
      if (!outdated()) show({ error: failure("check.failed", error) });
    } finally {
      if (!outdated()) submit.disabled = false;
    }
  });
  form.addEventListener("input", (event) => {
    if (event.target.type === "file") return;
    mound.set("rest");
    mound.typed();
  });

  function example(name, { contractId, owner }, prepare) {
    const button = labelled(`check.example.${name}`, { type: "button", class: "example" }, "button");
    button.addEventListener("click", async () => {
      form.elements.contract.value = contractId;
      form.elements.owner.value = owner;
      try {
        await prepare();
        form.requestSubmit();
      } catch (error) {
        show({ error: failure("check.failed", error) });
      }
    });
    $("examples").append(button);
  }
  // The file the shop showed before it swapped its code belongs to one example, not to the others.
  let shownHash = null;
  const forgetShown = async () => {
    if (file.hash && file.hash === shownHash) file.remove();
  };
  example("swapped", examples.swapped, forgetShown);
  example("reapproved", examples.reapproved, forgetShown);
  example("file", examples.swapped, async () => {
    await file.read(new File([await fetchShownWasm()], "shop.wasm"));
    shownHash = file.hash;
  });

  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
}
