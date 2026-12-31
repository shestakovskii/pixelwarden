import { TESTNET, Testnet } from "../src/network.js";
import { readCode } from "../src/passport.js";
import { tripwire, wasmHash } from "../deployments.json";
import { version } from "../package.json";
import { createCheck } from "./ui/check-view.js";
import { startBackdrop } from "./ui/backdrop/backdrop.js";
import { startGarden } from "./ui/backdrop/garden.js";
import { createSprouts } from "./ui/sprouts.js";
import { createChapters } from "./ui/chapters.js";
import { placeGraphics } from "./ui/graphics/graphics.js";
import { drawShield } from "./ui/hero.js";
import { startTilt } from "./ui/tilt.js";
import { createWordmark } from "./ui/wordmark.js";
import { startDither } from "./ui/dither.js";
import { startCopying } from "./ui/copy.js";
import { $ } from "./ui/dom.js";
import { overGlobe } from "./ui/flights.js";
import { burst, initFx } from "./ui/fx/fx.js";
import { wayOfPress } from "./ui/fx/press.js";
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
import { notify, settleNotices } from "./ui/notices.js";
import { keepAbove } from "./ui/strip.js";
import { createLedgerLine } from "./ui/ledger-line.js";
import { STUDIO_KEY, browserStorage, decorate, profileStorage } from "./ui/page.js";
import { createChip, registeredHere } from "./ui/wallet/chip.js";
import { createSample } from "./ui/wallet/sample.js";
import { createPages } from "./ui/pages.js";
import { createProfile } from "./ui/profile/profile.js";
import { KEY, ProfileStore } from "./ui/profile/store.js";
import { createShare } from "./ui/profile/share.js";
import { drawSign } from "./ui/profile/scenery.js";
import { COLOURS, SLOTS, lookNamed, often, openThings, rarityOf } from "./ui/profile/things.js";
import { createWardrobe } from "./ui/profile/wardrobe.js";
import { startWaves } from "./ui/wave.js";
import { createWelcome } from "./ui/profile/welcome.js";
import { choices, inStudio } from "./ui/choices.js";
import { tintPage } from "./ui/tint.js";
import { reactionTo } from "./ui/run-view.js";
import { initSettings } from "./ui/settings.js";
import { createProve } from "./ui/prove-view.js";
import { RECORDED, createRules, createStory } from "./ui/story-view.js";
import { createTransfers } from "./ui/transfers.js";
import { createWays } from "./ui/ways.js";

const testnet = new Testnet();
const store = new ProfileStore(profileStorage());
let warden = null;
let transfers = null;
let ways = null;
let headings = null;
let showBackdrop = null;
let pages = null;
let running = 0; // live runs: the story and the rules may play at once
let mood = "idle";
let guest = null; // the card of another warden that is open now: ours shows how that one looks

const ELSEWHERE = ["earth", "none", "dust", "stream"]; // pages without him
/** What he does because of something that matters more than the place on the page. */
const task = () => (document.querySelector("dialog[open]") ? "portrait" : running && !ELSEWHERE.includes(mood) ? "working" : null);
const nameOnPlate = () => (mood === "earth" && !task() && warden?.hasPlanet ? "PixelWorld" : (guest ?? store.data).plate || "PixelWarden");

function dressWarden() {
  setLetters($("plate"), nameOnPlate());
  const { outfit, colour } = guest ?? store.data;
  warden?.setOutfit(outfit);
  warden?.setColour(colour);
  const locked = store.data.locked || Boolean(guest);
  warden?.setLocked(locked);
  warden?.setOutlined(store.data.outline);
  document.documentElement.toggleAttribute("data-locked", locked);
  tintPage(colour);
  showBackdrop?.(store.data.backdrop);
}

const plateFrom = 100; // px: under the bar and the hint
// Whoever keeps touching him sees the plate count down to the secret.
let plateTimer;
function nameAfter(ms) {
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => {
    setLetters($("plate"), nameOnPlate());
    decode($("plate"));
  }, ms);
}
function countDown(left) {
  if (left > 3) return;
  nameAfter(1600);
  setLetters($("plate"), left ? `${left}...` : "!");
}
/** Something happens to him, and the plate says it in signs. */
function plateSigns(signs, ms) {
  nameAfter(ms);
  setLetters($("plate"), signs);
  decode($("plate"), 420);
}

function tellWarden() {
  const loose = !task() && ["dust", "stream"].includes(mood);
  document.documentElement.toggleAttribute("data-loose", loose);
  warden?.setMood(mood);
  warden?.setTask(task());
  // Unless he is being dressed there.
  const away = ["none", "garden"].includes(mood) && !task();
  document.documentElement.toggleAttribute("data-away", away);
  warden?.setAway(away);
  const earth = !task() && mood === "earth";
  transfers?.setActive(earth ? "earth" : null);
  ways?.setActive(earth);
  if ($("plate").dataset.text === nameOnPlate()) return;
  clearTimeout(plateTimer);
  setLetters($("plate"), nameOnPlate());
  decode($("plate"));
}

/** Both dialogs stand where the words are, so the words step back and he stays in sight. */
function onDialog() {
  document.documentElement.classList.toggle("is-profile", Boolean(document.querySelector("dialog[open]")));
  settleNotices();
  tellWarden();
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
decorate("The name at the end", () => createWordmark($("wordmark"), store));
decorate("The name behind him", () => createWordmark($("hero-word"), store));
decorate("The shield behind him", drawShield);

// First of all who listen: he changes, then the profile and the wardrobe draw him as he is.
store.addEventListener("change", dressWarden);
const readRunning = (id) => readCode(testnet.server, id);
const profile = createProfile({ store, readCode: readRunning, onOpen: onDialog });
const welcome = createWelcome({ store, readCode: readRunning, openProfile: profile.open, onOpen: onDialog });
const share = createShare({
  store,
  onOpen: onDialog,
  onGuest: (card) => {
    guest = card;
    dressWarden();
  },
  draw: (canvas, outfit, colour) => warden?.drawPortrait(canvas, outfit, colour),
  paintFigure: (canvas, outfit, colour) => (warden ? warden.paintPicture(canvas, outfit, colour) : false),
});
$("profile-open").addEventListener("click", () => {
  if ($("profile").open) $("profile").close();
  else if (store.started) profile.open();
  else welcome.open();
});
function offer(key, name) {
  const [slot, value] = name.split(".");
  if (slot === "backdrop") {
    const show = { label: "wardrobe.show", run: () => store.update({ backdrop: value }) };
    notify("ok", () => t("wardrobe.wonBackdrop", { thing: t(`wardrobe.${name}`) }), show, pictureOf(name));
    return;
  }
  const wear = { label: "wardrobe.wear", run: () => store.wear(slot, value) };
  notify("ok", () => t(key, { thing: t(`wardrobe.${name}`) }), store.data.locked ? null : wear, pictureOf(name));
}
/** For a message about a thing. Without the warden there is nobody to draw clothes. */
function pictureOf(name) {
  const [slot, value] = name.split(".");
  return (warden || slot === "backdrop") && { rarity: rarityOf(name), turns: slot !== "backdrop", draw: (canvas, turn) => drawAny(canvas, slot, value, turn) };
}
const drawAny = (canvas, slot, value, turn) => (slot === "backdrop" ? drawSign(canvas, value) : warden.drawIcon(canvas, slot, value, turn));
let lastWorn = () => {};
/** He has something new on. Only the newest of these messages stays. */
function tellWorn(name) {
  lastWorn();
  const words = () => t("wardrobe.worn", { thing: `${t(`wardrobe.${name}`)}, ${t(`wardrobe.rarity.${rarityOf(name)}`)}` });
  lastWorn = notify("ok", words, null, pictureOf(name));
}
store.addEventListener("won", ({ detail }) => detail.forEach((name) => offer("wardrobe.won", name)));
window.addEventListener("storage", ({ key }) => {
  if (key === (inStudio ? STUDIO_KEY : KEY) || key === null) store.reload();
});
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
  onWatch: () => notify("ok", ["check.saved"], { label: "notice.profile", run: profile.open }),
});
// The run of the rules has a page of its own. Whoever asks for the live one gets it at once.
const showRun = () => pages.open($("rules-run"));
$("rules-record").addEventListener("click", showRun);
$("rules-open").addEventListener("click", () => {
  if (!$("rules-play").disabled) $("rules-play").click();
  showRun();
});
const sent = new URLSearchParams(location.search);
if (sent.has("contract")) check.open(sent.get("contract").slice(0, 80), sent.get("net") === "public");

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
const legal = createLegal({ onOpen: onDialog });
pages = createPages({
  // He changes while the page turns, not after it.
  onTurn: (chapter, dir) => {
    mood = chapter.dataset.mood;
    document.documentElement.dataset.chapter = chapter.id;
    tellWarden();
    if (dir > 0) warden?.fallThrough();
    if ("secret" in chapter.dataset && !store.data.deeds.garden) store.deed("garden");
  },
  onPush: createSprouts($("sprouts")),
});
if (sent.has("contract")) pages.open($("check-answer"));

await decorate("The warden", startWarden);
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
    drawIcon: drawAny,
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
dressWarden();
tellWarden();
share.openLink();
legal.openLink();
decode($("plate"));
if (inStudio) {
  decorate("The studio", async () => (await import("./ui/studio.js")).createStudio({ choices, store, warden, tellWorn, openProfile: profile.openAt, copy: STUDIO_KEY }));
}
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
  offer(kind === "sign" ? "map.sign" : "map.stopped", name);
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
      if (value) tellWorn(`${slot}.${value}`);
    },
    onDrop: (...drop) => Boolean(headings?.take(...drop)),
    seek: (...thing) => headings?.seek(...thing) ?? null,
    onPop: burst,
    isWhole: (outfit) => Boolean(lookNamed(outfit)),
    hasSecret: () => !store.data.deeds.secret,
    onTaps: countDown,
    onPoke: plateSigns,
    wayOfPress,
    onTurn: (lon, lat, led) => {
      map?.setFacing(lon, lat, led);
      ways?.turned();
    },
  });
  warden = created;
  dressWarden();
  if (created.hasPlanet) map?.setSteer(created.turnTo);
  headings = createHeadings({ store, sizeOf: created.sizeOf, drawIcon: created.drawIcon });
  createWardrobe({ store, warden: created, portrait: profile.portrait, entrance: profile.wardrobeTab, headings: headings.keys });
  welcome.setWarden(created);
  createFigures({ store, warden: created });
  share.render(); // now the kept cards can be drawn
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
