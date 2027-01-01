import { TESTNET, Testnet } from "../src/network.js";
import { tripwire, wasmHash } from "../deployments.json";
import { version } from "../package.json";
import { createCheck } from "./ui/check-view.js";
import { startBackdrop } from "./ui/backdrop/backdrop.js";
import { startGarden } from "./ui/backdrop/garden.js";
import { createSprouts } from "./ui/sprouts.js";
import { createChapters } from "./ui/chapters.js";
import { onCase, placeGraphics } from "./ui/graphics/graphics.js";
import { createHim } from "./ui/graphics/him.js";
import { drawShield } from "./ui/hero.js";
import { startTilt } from "./ui/tilt.js";
import { startDither } from "./ui/dither.js";
import { startCopying } from "./ui/copy.js";
import { createOnward } from "./ui/onward.js";
import { $ } from "./ui/dom.js";
import { overGlobe } from "./ui/flights.js";
import { burst, initFx } from "./ui/fx/fx.js";
import { createFigures } from "./ui/figures.js";
import { createHeadings } from "./ui/headings.js";
import { applyI18n, initLocale, t } from "./ui/i18n/i18n.js";
import { createLegal } from "./ui/legal.js";
import { decode, setLetters } from "./ui/letters.js";
import mapData from "./ui/map/data.json";
import { landOf, lookupZone } from "./ui/map/geo.js";
import { createLever } from "./ui/lever.js";
import { createWire } from "./ui/wire.js";
import { createMap } from "./ui/map/map.js";
import zones from "./ui/map/zones.json";
import { still } from "./ui/motion.js";
import { notify } from "./ui/notices.js";
import { keepAbove } from "./ui/strip.js";
import { createLedgerLine } from "./ui/ledger-line.js";
import { browserStorage, decorate, showPage } from "./ui/page.js";
import { createChip, registeredHere } from "./ui/wallet/chip.js";
import { createSample } from "./ui/wallet/sample.js";
import { createPages } from "./ui/pages.js";
import { createHis } from "./ui/profile/his.js";
import { ProfileStore } from "./ui/profile/store.js";
import { COLOURS, SLOTS, lookNamed, often, openThings, rarityOf } from "./ui/profile/things.js";
import { startWaves } from "./ui/wave.js";
import { reactionTo } from "./ui/run-view.js";
import { initSettings } from "./ui/settings.js";
import { createProve } from "./ui/prove-view.js";
import { RECORDED, createRules, createStory } from "./ui/story-view.js";
import { createTransfers } from "./ui/transfers.js";
import { createWays } from "./ui/ways.js";

// Asked for now, so he is here sooner. Whether that fails is told where he starts, see startWarden().
const early = [import("./ui/warden/warden.js")];
if (window.WebGL2RenderingContext) early.push(import("./ui/warden/scene.js"), import("./ui/warden/clothes.js"));
for (const part of early) part.catch(() => {});

const testnet = new Testnet();
const store = new ProfileStore(browserStorage());
let warden = null;
let hasFigures = false; // in the story, see figures.js
let transfers = null;
let ways = null;
let headings = null;
let showBackdrop = null;
let pages = null;
let running = 0; // live runs: the story and the rules may play at once
let mood = "idle";
let passing = 0; // the timer while he and the Earth change places between the first page and that of the network, see pass()
let look = store.data; // his own, or that of the card of another warden that is open now

const ELSEWHERE = ["earth", "dust", "stream", "veil"]; // pages without him
/** What he does because of something that matters more than the place on the page. */
const task = () => (document.querySelector("dialog[open]") ? "portrait" : running && !ELSEWHERE.includes(mood) ? "working" : null);
const nameOnPlate = () => (mood === "earth" && !task() && warden?.hasPlanet ? "PixelWorld" : look.plate || "PixelWarden");

const plateFrom = 100; // px: under the bar and the hint
// Whoever keeps touching him sees the plate count down to the secret.
let plateTimer;
let countedUntil = 0; // so long the count stays on the plate, whatever else happens to him
function nameAfter(ms) {
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => {
    setLetters($("plate"), nameOnPlate());
    decode($("plate"));
  }, ms);
}
function countDown(left) {
  if (left > 3) return;
  countedUntil = performance.now() + 1600;
  nameAfter(1600);
  setLetters($("plate"), left ? `${left}...` : "!");
}
/** Something happens to him, and the plate says it in signs. */
function plateSigns(signs, ms) {
  if (performance.now() < countedUntil) return;
  nameAfter(ms);
  setLetters($("plate"), signs);
  decode($("plate"), 420);
}

/** He comes back from the loose grains, or from the other end of the page, right where he belongs now, not from the place he had before. */
function leap(isLoose, isPassing) {
  const root = document.documentElement;
  if (!isPassing && (isLoose || !root.hasAttribute("data-loose"))) return;
  $("warden").style.transition = "none";
  getComputedStyle($("warden")).translate; // the browser takes the new place over without a way to it
  requestAnimationFrame(() => ($("warden").style.transition = ""));
}

function tellWarden(isPassing = false) {
  const loose = !task() && ["dust", "stream", "veil"].includes(mood);
  leap(loose, isPassing);
  document.documentElement.toggleAttribute("data-loose", loose);
  // Unless he is being dressed there. The profile may need the whole page for itself.
  const away = his.isFull || (mood === "garden" && !task()) || Boolean(passing);
  document.documentElement.toggleAttribute("data-away", away);
  warden?.setAway(away); // first of all: whoever comes back is at once what he is there
  warden?.setMood(mood);
  warden?.setTask(task());
  const earth = !task() && !away && mood === "earth"; // its lines are measured where it stands
  transfers?.setActive(earth ? "earth" : null);
  ways?.setActive(earth);
  if ($("plate").dataset.text === nameOnPlate()) return;
  clearTimeout(plateTimer);
  setLetters($("plate"), nameOnPlate());
  decode($("plate"));
}

/** The first page and the Earth are far apart: the one fades out before the other is there, else both are seen at once. */
function pass(from, to) {
  if (passing && from === to) return; // the same link once more
  clearTimeout(passing);
  passing = 0;
  if (still.matches || !warden?.hasPlanet || ![from, to].includes("hero") || ![from, to].includes("network")) return;
  passing = setTimeout(() => {
    passing = 0;
    tellWarden(true);
  }, 280); // a little more than #stage takes to fade, see styles/warden.css
}
still.addEventListener("change", () => {
  if (!passing) return;
  clearTimeout(passing);
  passing = 0;
  tellWarden(true);
});

/** He and the shield behind him come into sight together; without him the shield comes alone. */
function meet() {
  const { dataset } = document.documentElement;
  // One picture later he is drawn.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    dataset.met = "now";
    setTimeout(() => (dataset.met = ""), 700); // a little more than they take, see slides.css
  }));
}

function translatePage(map) {
  document.title = t("meta.title");
  applyI18n(document);
  if (map) $("map-source").textContent = t("map.source", map.stats);
  $("map-you").hidden = !map?.ways; // some time zones name no place
}

placeGraphics();
await initLocale();
initSettings();
$("version").textContent = `v${version}`;
for (const link of document.querySelectorAll("[data-contract]")) link.href = `${TESTNET.explorer}/contract/${tripwire}`;
$("prove-address").textContent = tripwire;
createProve({ server: testnet.server, known: { tripwire, wasmHash, steps: RECORDED } });
startCopying();
createChip($("wallet-chip"), () => registeredHere(browserStorage()));
createLedgerLine($("ledger"), testnet.server);
decorate("The shield behind him", () => drawShield(store));

const his = createHis({
  store,
  server: testnet.server,
  tools: {
    page: "main",
    check: (address) => check.open(address, false),
    runs: { live: () => $("rules-open").click() },
  },
  onDress: (now) => {
    look = now;
    setLetters($("plate"), nameOnPlate());
    showBackdrop?.(store.data.backdrop);
  },
  onDialog: () => tellWarden(),
});
onCase((kind) => warden?.react(kind));
const wire = createWire();
let lever = null;
for (const create of [createStory, createRules]) {
  const own = create === createStory; // the lever stands beside the story only
  create({
    testnet,
    tripwire,
    wire,
    onStep(step) {
      warden?.react(reactionTo(step));
      if (step.tx) store.deed("sent");
      if (own) lever.follow(step);
    },
    onDone: () => store.deed("ran"),
    onRun: (now) => {
      running += now ? 1 : -1;
      if (own) lever.hold(now);
      tellWarden();
    },
  });
}
lever = createLever({
  wire,
  onStep: (step) => warden?.react(reactionTo(step)),
  onSwap: (handle) => {
    const { left, top, width, height } = handle.getBoundingClientRect();
    burst(left + width / 2, top + height / 2);
  },
});
const check = createCheck({
  testnet,
  tripwire,
  store,
  onVerdict: (good) => warden?.react(good ? "ok" : "refused"),
  onRead: () => store.deed("checked"),
  onAnswer: () => pages?.open($("check-answer")),
  onNothing: () => pages?.close($("check-answer")),
  onWatch: () => notify("ok", ["check.saved"], { label: "notice.profile", run: his.profile.open }),
});
// The run of the rules has a page of its own. Whoever asks for the live one gets it at once.
const showRun = () => pages.open($("rules-run"));
$("rules-record").addEventListener("click", showRun);
$("rules-open").addEventListener("click", () => {
  if (!$("rules-play").disabled) $("rules-play").click();
  showRun();
});
const sent = new URLSearchParams(location.search);
if (sent.has("contract")) {
  $("check-contract").scrollIntoView({ behavior: "instant" }); // else the focus in a wrong field scrolls there smoothly, and ends on another page
  check.open(sent.get("contract").slice(0, 80), sent.get("net") === "public");
}

const map = await decorate("The map", () =>
  createMap($("map")),
);
translatePage(map);
window.addEventListener("pw:locale", () => translatePage(map));
await decorate("The effects", initFx);
decorate("The gradients", startDither);
decorate("The waves", startWaves);
decorate("The flowers", async () => {
  showBackdrop = await startBackdrop($("backdrop"), store.data.backdrop);
  showBackdrop?.(store.data.backdrop);
});
decorate("The garden", () => startGarden($("garden")));
decorate("The card", () => createSample($("sample"), store));
startTilt($("sample"));
createChapters({
  onChapter: (chapter) => {
    mood = chapter.dataset.mood;
    document.documentElement.dataset.chapter = chapter.id;
    tellWarden();
  },
});
const legal = createLegal({ onOpen: his.told });
pages = createPages({
  // He changes while the page turns, not after it.
  onTurn: (chapter, dir) => {
    if (document.documentElement.dataset.met) document.documentElement.dataset.met = ""; // whoever goes on at once sees the usual turn
    mood = chapter.dataset.mood;
    pass(document.documentElement.dataset.chapter, chapter.id);
    document.documentElement.dataset.chapter = chapter.id;
    tellWarden();
    if (dir > 0) warden?.fallThrough();
    if ("secret" in chapter.dataset && !store.data.deeds.garden) store.deed("garden");
  },
  onPush: createSprouts($("sprouts")),
});
createOnward(pages);
showPage();
// An address that is none has no answer: its field says so.
if (sent.has("contract")) pages.open($($("passport").childElementCount ? "check-answer" : "check-contract"));

await decorate("The warden", startWarden);
meet();
if (!hasFigures) $("wire").classList.remove("has-figures");
// Without the big Earth there is no hint under the map that they are a drawing, and no key to stop them.
if (map && warden?.hasPlanet) {
  const places = landOf(mapData.grid);
  transfers = createTransfers({
    fields: {
      // On a narrow page he stands behind the words, so they fly over the small map.
      earth: () => (innerWidth > 860 ? overGlobe($("stage"), warden.earthSpot, places) : overGlobe(map.root, map.spot, places)),
    },
    keys: { earth: map.canvas },
    onStop: openCatch,
    drawIcon: his.drawAny,
  });
  if (map.ways) {
    // His place on the page and a little more: a bow may rise over the edge of the globe.
    const area = () => {
      const { left, top, right, bottom } = $("warden").getBoundingClientRect();
      return { left: left - 40, top: top - 40, width: right - left + 80, height: bottom - top + 40 };
    };
    ways = createWays({ host: $("stage"), area, spot: warden.earthSpot, ...map.ways });
  }
}
his.dress();
tellWarden();
his.share.openLink();
legal.openLink();
decode($("plate"));
setInterval(() => {
  if (!document.hidden && !still.matches) decode($("plate"));
}, 9000);

/** A transfer or a sign was stopped. What it brings is what was won with it, or a thing he does not wear now. */
function openCatch(kind) {
  const [won] = store.deed(kind === "sign" ? "signs" : "stopped");
  if (won) return won.split(".");
  const { deeds, outfit } = store.data;
  const others = openThings(deeds).filter((name) => !Object.entries(outfit).some((worn) => worn.join(".") === name));
  const name = others[Math.floor(Math.random() * others.length)];
  his.offer(kind === "sign" ? "map.sign" : "map.stopped", name);
  return name.split(".");
}

async function startWarden() {
  const { createWarden: create } = await import("./ui/warden/warden.js");
  const you = lookupZone(Intl.DateTimeFormat().resolvedOptions().timeZone, zones);
  const created = await create($("warden"), {
    stage: $("stage"),
    world: { grid: mapData.globe, places: mapData.places },
    longitude: you?.[0] ?? 0,
    seeThrough: new URLSearchParams(location.search).get("planet") === "clear",
    outfit: store.data.outfit,
    colours: COLOURS,
    canHave: (name) => store.isOpen(name),
    often,
    rarityOf,
    floor: keepAbove(document.querySelector(".strip"), $("stage")),
    onTop: (y) => {
      const line = Math.max(y - $("plate").offsetHeight - 14, plateFrom);
      $("plate").style.top = innerWidth > 860 ? `${Math.round(line)}px` : "";
    },
    onWear: (slot, value) => {
      store.wear(slot, value);
      if (value) his.tellWorn(`${slot}.${value}`);
    },
    onDrop: (...drop) => Boolean(headings?.take(...drop)),
    seek: (...thing) => headings?.seek(...thing) ?? null,
    onPop: burst,
    isWhole: (outfit) => Boolean(lookNamed(outfit)),
    hasSecret: () => !store.data.deeds.secret,
    onTaps: countDown,
    onPoke: plateSigns,
    onTurn: (lon, lat, led) => {
      map?.setFacing(lon, lat, led);
      ways?.turned();
    },
  });
  warden = created;
  if (created.hasPlanet) map?.setSteer(created.turnTo);
  headings = createHeadings({ store, sizeOf: created.sizeOf, drawIcon: created.drawIcon });
  his.setWarden(created, headings.keys);
  createFigures({ store, warden: created });
  hasFigures = true;
  createHim({ store, warden: created });
  created.onSecret(() => {
    notify("info", ["wardrobe.found"]);
    store.deed("secret");
    created.rain();
    const pick = ([slot, values]) => {
      const open = values.filter((value) => store.isOpen(`${slot}.${value}`));
      return [slot, open[Math.floor(Math.random() * open.length)]];
    };
    store.dress(Object.fromEntries(Object.entries(SLOTS).map(pick)));
  });
}
