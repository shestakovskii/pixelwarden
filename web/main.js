import { TESTNET, Testnet } from "../src/network.js";
import { readCode } from "../src/passport.js";
import { tripwire } from "../deployments.json";
import { createCheck } from "./ui/check-view.js";
import { $ } from "./ui/dom.js";
import { burst, initFx } from "./ui/fx/fx.js";
import { applyI18n, initLocale, t } from "./ui/i18n/i18n.js";
import { createMap } from "./ui/map/map.js";
import { createProfile } from "./ui/profile/profile.js";
import { ProfileStore } from "./ui/profile/store.js";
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
let shelf = null;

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

function dressWarden() {
  const { plate, outfit } = store.data;
  $("plate").textContent = plate || "PixelWarden";
  warden?.setOutfit(outfit);
}

function translatePage(map) {
  document.title = t("meta.title");
  applyI18n(document);
  if (map) $("map-source").textContent = t("map.source", map.stats);
}

await initLocale();
initSettings();
$("contract-link").href = `${TESTNET.explorer}/contract/${tripwire}`;

createProfile({
  store,
  readCode: (id) => readCode(testnet.server, id),
  announce,
  onWardrobe: () => shelf?.open(),
});
createStory({
  testnet,
  tripwire,
  onStep: ({ reason }) => warden?.react(reason ? "refused" : "ok"),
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

warden = await decorate("The warden", () => createWarden());
dressWarden();
store.addEventListener("change", dressWarden);

async function createWarden() {
  const [{ createWarden: create }, { createShelf }] = await Promise.all([
    import("./ui/warden/warden.js"),
    import("./ui/warden/shelf.js"),
  ]);
  const created = await create($("warden"), {
    outfit: store.data.outfit,
    onWear: (slot, value) => store.wear(slot, value),
    onPop: burst,
  });
  shelf = createShelf({ store, warden: created });
  created.onSecret(() => {
    if (!store.data.secret) {
      store.update({ secret: true });
      announce(t("wardrobe.found"));
    }
    shelf.open();
  });
  // He steps aside once the next section has climbed to the middle of the screen.
  new IntersectionObserver(
    ([hero]) => {
      created.setMode(hero.isIntersecting ? "hero" : "background");
      $("warden").classList.toggle("is-background", !hero.isIntersecting);
    },
    { rootMargin: "-50% 0px 0px 0px" },
  ).observe($("hero"));
  return created;
}
