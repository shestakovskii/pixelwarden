// The page "Wallet": registering one, what the ledger knows of it, seven tricks against it, and payments to any contract of testnet.
import { TESTNET, Testnet } from "../src/network.js";
import { createShops } from "../src/trial.js";
import { tripwire } from "../deployments.json";
import { version } from "../package.json";
import reviewedUrl from "../wasm/demo_till.wasm?url";
import replacementUrl from "../wasm/demo_till_swapped.wasm?url";
import { startBackdrop } from "./ui/backdrop/backdrop.js";
import { createChapters } from "./ui/chapters.js";
import { choices, inStudio } from "./ui/choices.js";
import { startCopying } from "./ui/copy.js";
import { startDither } from "./ui/dither.js";
import { $, element } from "./ui/dom.js";
import { burst, initFx } from "./ui/fx/fx.js";
import { wayOfPress } from "./ui/fx/press.js";
import { applyI18n, initLocale, t } from "./ui/i18n/i18n.js";
import { decode, setLetters } from "./ui/letters.js";
import mapData from "./ui/map/data.json";
import { STUDIO_KEY, browserStorage, decorate, profileStorage } from "./ui/page.js";
import { createOnward } from "./ui/onward.js";
import { createPages } from "./ui/pages.js";
import { createHis } from "./ui/profile/his.js";
import { ProfileStore } from "./ui/profile/store.js";
import { COLOURS, lookNamed, often, rarityOf } from "./ui/profile/things.js";
import { fetchBytes, reactionTo } from "./ui/run-view.js";
import { initSettings } from "./ui/settings.js";
import { keepAbove } from "./ui/strip.js";
import { createPayView } from "./ui/wallet/pay-view.js";
import { createQuestionsView, verdictOf } from "./ui/wallet/questions-view.js";
import { Session } from "./ui/wallet/session.js";
import { createSigning } from "./ui/wallet/signing.js";
import { createTricksView } from "./ui/wallet/tricks-view.js";
import { createFace } from "./ui/wallet/face.js";
import { createWalletView } from "./ui/wallet/wallet-view.js";
import { startWaves } from "./ui/wave.js";
import { createChip } from "./ui/wallet/chip.js";
import { createDashboard } from "./ui/wallet/dashboard-view.js";
import { createLedgerLine } from "./ui/ledger-line.js";
import { Overview } from "./ui/wallet/overview.js";
import { createRightsView } from "./ui/wallet/rights-view.js";
import { about } from "./ui/wallet/words.js";

const storage = browserStorage();
const store = new ProfileStore(profileStorage()); // he looks here as he does on the main page
const testnet = new Testnet();
const session = new Session({ testnet, tripwire, storage });
let warden = null;
let showBackdrop = null;
let pages = null;
let mood = "none";

/** All demo shops of a visit have one owner, so the second one opens faster. */
let shops = null;
async function openShop() {
  shops ??= Promise.all([reviewedUrl, replacementUrl].map(fetchBytes)).then(([reviewedWasm, replacementWasm]) => createShops(testnet, { reviewedWasm, replacementWasm }));
  const open = await shops.catch((error) => {
    shops = null;
    throw error;
  });
  return open();
}

function translatePage() {
  document.title = t("wallet.meta");
  applyI18n(document);
}

await initLocale();
initSettings();
translatePage();
// Inside the page of somebody else a press could be led to a button the visitor does not see. So nothing works there.
if (window.top !== window.self) {
  const link = element("a", t("nav.wallet"), { class: "metal", href: location.href, target: "_blank", rel: "noopener" });
  document.querySelector("main").replaceChildren(link);
  throw new Error("This page works only in a window of its own");
}
window.addEventListener("pw:locale", translatePage);
$("version").textContent = `v${version}`;
startCopying();

/** He comes back from the loose grains right where he belongs now, not from the place he had before. */
function leap(isLoose) {
  const root = document.documentElement;
  if (isLoose || !root.hasAttribute("data-loose")) return;
  $("warden").style.transition = "none";
  getComputedStyle($("warden")).translate; // the browser takes the new place over without a way to it
  requestAnimationFrame(() => ($("warden").style.transition = ""));
}

/** What he does on this page. "veil": only his grains are here, and nor is his name. In the profile he is dressed, unless it has the whole page. */
function tellWarden() {
  const inWindow = document.querySelector("dialog[open]");
  const away = his.isFull;
  const loose = mood === "veil" && !inWindow;
  leap(loose);
  document.documentElement.toggleAttribute("data-loose", loose);
  document.documentElement.toggleAttribute("data-away", away);
  warden?.setMood(mood);
  warden?.setTask(inWindow ? "portrait" : session.busy ? "working" : null);
  warden?.setAway(away);
}
const his = createHis({
  store,
  server: testnet.server,
  tools: { page: "wallet", check: (address) => location.assign(`./?contract=${address}`) },
  onDress: ({ plate }) => {
    setLetters($("plate"), plate || "PixelWarden");
    showBackdrop?.(store.data.backdrop);
  },
  onDialog: tellWarden,
});
his.dress();

for (const link of document.querySelectorAll("[data-contract]")) link.href = `${TESTNET.explorer}/contract/${tripwire}`;
createWalletView({ session, press: createSigning() });
createFace({ session, store, storage });
const questions = createQuestionsView();
createTricksView({
  session,
  openShop,
  onStep: (step) => {
    warden?.react(reactionTo(step));
    questions.show(verdictOf(step));
  },
});
const pay = createPayView({
  session,
  openShop,
  onOutcome: (good, verdict) => {
    warden?.react(good ? "ok" : "held");
    if (verdict) questions.show(verdict);
  },
});
const overview = new Overview(session);
const showPay = () => (pages ? pages.open($("pay")) : $("pay").scrollIntoView({ block: "start" }));
createDashboard({
  session,
  overview,
  onOpen: (target) => {
    pay.fill(target);
    showPay();
  },
  onRevoke: (target) => {
    pay.revoke(target);
    showPay();
  },
});
createRightsView({ session, overview, openShop, onClosed: () => warden?.react("ok") });
createLedgerLine($("ledger"), testnet.server);
const showChip = createChip($("wallet-chip"), () => session.card && { address: session.payer.address, balance: session.balance ? about(session.balance) : "" });
// The address of the page may name a contract to pay. It waits until there is a wallet for it.
let asked = new URLSearchParams(location.search).get("contract");
session.addEventListener("change", () => {
  showChip();
  tellWarden();
  if (!asked || !session.card || session.busy) return;
  const target = asked.slice(0, 80);
  asked = null;
  pay.fill(target);
  showPay();
});
if (session.recall()) session.refresh();

await decorate("The effects", initFx);
decorate("The gradients", startDither);
decorate("The waves", startWaves);
decorate("The flowers", async () => {
  showBackdrop = await startBackdrop($("backdrop"), store.data.backdrop);
  showBackdrop?.(store.data.backdrop);
});
const enter = (chapter) => {
  mood = chapter.dataset.mood;
  document.documentElement.dataset.chapter = chapter.id;
  tellWarden();
};
createChapters({ onChapter: enter });
pages = createPages({
  onTurn: (chapter, dir) => {
    enter(chapter);
    if (dir > 0) warden?.fallThrough();
  },
});
createOnward(pages);
await decorate("The warden", async () => {
  const { createWarden } = await import("./ui/warden/warden.js");
  warden = await createWarden($("warden"), {
    stage: $("stage"),
    world: { grid: mapData.globe, places: mapData.places },
    outfit: store.data.outfit,
    colours: COLOURS,
    canHave: (name) => store.isOpen(name),
    often,
    rarityOf,
    floor: keepAbove(document.querySelector(".strip"), $("stage")),
    onWear: (slot, value) => {
      store.wear(slot, value);
      if (value) his.tellWorn(`${slot}.${value}`);
    },
    onPop: burst,
    isWhole: (outfit) => Boolean(lookNamed(outfit)),
    hasSecret: () => false,
    wayOfPress,
  });
  his.setWarden(warden);
  tellWarden();
});
his.share.openLink();
decode($("plate"));
if (inStudio) {
  decorate("The studio", async () => (await import("./ui/studio.js")).createStudio({ choices, store, warden, copy: STUDIO_KEY }));
}
