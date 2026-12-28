import { TESTNET, Testnet } from "../src/network.js";
import { readCode } from "../src/passport.js";
import { tripwire } from "../deployments.json";
import { version } from "../package.json";
import { createCheck } from "./ui/check-view.js";
import { startBackdrop } from "./ui/backdrop/backdrop.js";
import { createChapters } from "./ui/chapters.js";
import { $ } from "./ui/dom.js";
import { burst, initFx } from "./ui/fx/fx.js";
import { applyI18n, initLocale, t } from "./ui/i18n/i18n.js";
import { decode, setLetters } from "./ui/letters.js";
import mapData from "./ui/map/data.json";
import { lookupZone } from "./ui/map/geo.js";
import { createMap } from "./ui/map/map.js";
import zones from "./ui/map/zones.json";
import { still } from "./ui/motion.js";
import { createProfile } from "./ui/profile/profile.js";
import { ProfileStore, SLOTS } from "./ui/profile/store.js";
import { createWardrobe } from "./ui/profile/wardrobe.js";
import { initSettings } from "./ui/settings.js";
import { createStory } from "./ui/story-view.js";

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const testnet = new Testnet();
const store = new ProfileStore(browserStorage());
let warden = null;
let running = false;
let mood = "idle";

let toastTimer;
function announce(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 6000);
}

/** The page is complete without its decoration, so a failure there must not stop it. */
async function decorate(name, start) {
  try {
    return await start();
  } catch (error) {
    console.warn(`${name} is off: ${error.message}`);
    return null;
  }
}

const nameOnPlate = () => store.data.plate || "PixelWarden";

function dressWarden() {
  setLetters($("plate"), nameOnPlate());
  warden?.setOutfit(store.data.outfit);
}

// Whoever keeps touching him sees the plate count down to the secret.
let plateTimer;
function countDown(left) {
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => {
    setLetters($("plate"), nameOnPlate());
    decode($("plate"));
  }, 1600);
  if (left > 3) return;
  setLetters($("plate"), left ? `${left}...` : "!");
}

/** An open profile and a live run matter more than the place on the page. */
function tellWarden() {
  warden?.setMood(mood);
  warden?.setTask($("profile").open ? "portrait" : running ? "working" : null);
}

function translatePage(map) {
  document.title = t("meta.title");
  applyI18n(document);
  if (map) $("map-source").textContent = t("map.source", map.stats);
}

await initLocale();
initSettings();
$("version").textContent = `v${version}`;
for (const link of document.querySelectorAll("[data-contract]")) link.href = `${TESTNET.explorer}/contract/${tripwire}`;

createProfile({
  store,
  readCode: (id) => readCode(testnet.server, id),
  announce,
  onOpen: (open) => {
    document.documentElement.classList.toggle("is-profile", open);
    tellWarden();
  },
});
createStory({
  testnet,
  tripwire,
  onStep: ({ reason }) => warden?.react(reason ? "refused" : "ok"),
  onRun: (now) => {
    running = now;
    tellWarden();
  },
});
createCheck({
  testnet,
  tripwire,
  store,
  onVerdict: (status) => warden?.react(status === "Changed" ? "refused" : "ok"),
});

const map = await decorate("The map", () =>
  createMap($("map"), { onYou: (x, y) => warden?.lookAt(x, y) }),
);
translatePage(map);
window.addEventListener("pw:locale", () => translatePage(map));
await decorate("The effects", initFx);
decorate("The flowers", () => startBackdrop($("backdrop")));
createChapters({
  onChapter: (chapter) => {
    mood = chapter.dataset.mood;
    document.documentElement.dataset.chapter = chapter.id;
    tellWarden();
  },
});

warden = await decorate("The warden", () => createWarden());
dressWarden();
tellWarden();
store.addEventListener("change", dressWarden);
decode($("plate"));
setInterval(() => {
  if (!document.hidden && !still.matches) decode($("plate"));
}, 9000);

async function createWarden() {
  const { createWarden: create } = await import("./ui/warden/warden.js");
  const you = lookupZone(Intl.DateTimeFormat().resolvedOptions().timeZone, zones);
  const created = await create($("warden"), {
    stage: $("stage"),
    world: mapData,
    longitude: you?.[0] ?? 0,
    outfit: store.data.outfit,
    onWear: (slot, value) => store.wear(slot, value),
    onPop: burst,
    onTaps: countDown,
  });
  createWardrobe({ store, warden: created });
  created.onSecret(() => {
    announce(t("wardrobe.found"));
    created.rain();
    for (const [slot, values] of Object.entries(SLOTS)) {
      store.wear(slot, values[Math.floor(Math.random() * values.length)]);
    }
  });
  return created;
}
