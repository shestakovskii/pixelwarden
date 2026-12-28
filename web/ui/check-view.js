import { StrKey } from "@stellar/stellar-sdk";
import { args, toHex } from "../../src/network.js";
import { readPassport } from "../../src/passport.js";
import examples from "../examples.json";
import { $, element, labelled } from "./dom.js";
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

// Without an approval the visitor's own file is the only thing to compare with; null: no file either.
const FILE_TITLE = new Map([[true, "passport.sameFile"], [false, "passport.otherFile"], [null, "passport.found"]]);
const FILE_LOOK = new Map([[true, "ok"], [false, "tripped"], [null, ""]]);

function sourceAnswer({ repo, attested }) {
  if (!repo) return "none";
  return attested === null ? "unknown" : attested ? "attested" : "missing";
}

/** The form that reads one contract and shows its passport. onVerdict(good): there is something to compare, and the answer. */
export function createCheck({ testnet, tripwire, store, onVerdict, onWatch }) {
  const form = $("check");
  const submit = form.querySelector("button[type=submit]");
  const mound = createMound($("mound"));
  let latest = 0;
  let shown = null;

  /** True, false, or null when there is no file or no code to compare it with. */
  const sameFile = () => (file.hash && shown?.passport?.wasmHash ? file.hash === shown.passport.wasmHash : null);

  /** What the visitor learned: false when any comparison failed, null when nothing was compared. */
  function verdict() {
    const code = shown?.approval?.status;
    const answers = [code === "Unchanged" ? true : code === "Changed" ? false : null, sameFile()];
    return answers.includes(false) ? false : answers.includes(true) ? true : null;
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
    const title = element("h3", t(approval ? VERDICT[approval.status].title : FILE_TITLE.get(sameFile())));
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
      store.watch(passport.contractId, passport.wasmHash);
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
    $("passport").className = shown.approval ? VERDICT[shown.approval.status].look : FILE_LOOK.get(sameFile());
    $("passport").replaceChildren(
      ...(shown.error ? [element("p", t(...shown.error), { class: "error" })] : passportNodes(shown)),
    );
  }

  /** The letters and the warden answer once per result, not on every repaint. */
  function answer() {
    render();
    const good = verdict();
    mound.set(shown.reading ? "busy" : shown.error || good === false ? "bad" : good ? "ok" : "rest");
    if (good !== null) onVerdict(good);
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
      if (!outdated()) show({ passport, approval });
    } catch (error) {
      if (!outdated()) show({ error: ["check.failed", { reason: error.message }] });
    } finally {
      if (!outdated()) submit.disabled = false;
    }
  });
  form.addEventListener("input", (event) => {
    if (event.target.type === "file") return;
    mound.set("rest");
    mound.typed();
  });

  function example(name, { contractId, owner }, prepare = async () => {}) {
    const button = labelled(`check.example.${name}`, { type: "button", class: "example" }, "button");
    button.addEventListener("click", async () => {
      form.elements.contract.value = contractId;
      form.elements.owner.value = owner;
      try {
        await prepare();
        form.requestSubmit();
      } catch (error) {
        show({ error: ["check.failed", { reason: error.message }] });
      }
    });
    $("examples").append(button);
  }
  example("swapped", examples.swapped);
  example("reapproved", examples.reapproved);
  // The file this shop showed before it swapped its code.
  example("file", examples.swapped, async () => file.read(new File([await fetchShownWasm()], "shop.wasm")));

  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
}
