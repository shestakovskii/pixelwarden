import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EVENTS, KEY, ProfileStore, dayOf, lastDays } from "../web/ui/profile/store.js";
import { cardOf, daysOnDuty, packCard, readCard, writeCard } from "../web/ui/profile/card.js";
import { inHole, modulesOf } from "../web/ui/profile/code.js";
import { COLOURS, SLOTS, openThings } from "../web/ui/profile/things.js";
import { COUNTRIES, cleanCountry, findCountries } from "../web/ui/profile/countries.js";

function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("a watched contract raises one alert per change until it is accepted", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "old");
  assert.equal(store.seen("C1", "old"), false);
  assert.equal(store.seen("C1", "new"), true);
  assert.equal(store.seen("C1", "new"), false);
  store.accept("C1");
  assert.equal(store.data.contracts[0].accepted, "new");
});

test("a change that happened while the page was closed is noticed", () => {
  const storage = memory();
  new ProfileStore(storage).watch("C1", "old");
  assert.equal(new ProfileStore(storage).seen("C1", "new"), true);
});

test("a contract that went back to the accepted code is not an alert", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "old");
  store.seen("C1", "new");
  assert.equal(store.seen("C1", "old"), false);
});

test("broken or unknown saved data is dropped", () => {
  assert.deepEqual(new ProfileStore(memory({ "pixelwarden.profile": "{" })).data.contracts, []);
  const saved = JSON.stringify({
    contracts: [{ id: "C1" }, null],
    color: "#ff0000",
    plate: "x".repeat(40),
    outfit: { hat: "crown", scarf: "knit" },
  });
  const { data } = new ProfileStore(memory({ "pixelwarden.profile": saved }));
  assert.deepEqual(data.contracts, []);
  assert.equal("color" in data, false);
  assert.equal(data.plate.length, 16);
  assert.equal(data.outfit.hat, null);
  assert.equal(data.outfit.scarf, "knit");
});

test("the profile works when the browser refuses to store anything", () => {
  const store = new ProfileStore({
    getItem: () => null,
    setItem: () => {
      throw new Error("denied");
    },
  });
  store.watch("C1", "old");
  assert.equal(store.isWatched("C1"), true);
});

test("the history has every change once, also after the page was opened again", () => {
  const storage = memory();
  const now = () => new Date(2026, 11, 28, 23, 59);
  const open = () => new ProfileStore(storage, now);
  open().watch("C1", "old");
  for (let i = 0; i < 3; i++) assert.equal(open().seen("C1", "new"), true);
  const store = open();
  store.checked();
  assert.deepEqual(store.data.days["2026-12-28"], [1, 1]);
  assert.deepEqual(store.data.events.map(({ kind }) => kind), ["change", "watch"]);
  assert.equal(store.seen("C1", "third"), true);
  assert.equal(store.data.days["2026-12-28"][1], 2);
});

test("the same swap done twice is in the history twice", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "old");
  for (const code of ["new", "old", "new"]) store.seen("C1", code);
  assert.deepEqual(store.data.events.map(({ kind }) => kind), ["change", "change", "watch"]);
});

test("old days and old events are forgotten", () => {
  let today = new Date(2026, 9, 1);
  const store = new ProfileStore(memory(), () => today);
  store.checked();
  today = new Date(2026, 11, 28);
  store.checked();
  assert.deepEqual(Object.keys(store.data.days), ["2026-12-28"]);
  for (let i = 0; i < EVENTS + 5; i++) store.watch(`C${i}`, "a");
  assert.equal(store.data.events.length, EVENTS);
  assert.equal(store.data.events[0].id, `C${EVENTS + 4}`);
});

test("the calendar has every day once, across a clock change too", () => {
  const days = lastDays(new Date(2026, 3, 5, 0, 30)).map(dayOf);
  assert.equal(new Set(days).size, 35);
  assert.equal(days.at(-1), "2026-04-05");
});

test("a profile from before the history still opens, and counts as set up", () => {
  const saved = JSON.stringify({ contracts: [{ id: "C1", accepted: "a" }], days: { x: 1 }, events: [{ kind: "?" }] });
  const store = new ProfileStore(memory({ "pixelwarden.profile": saved }));
  assert.equal(store.started, true);
  assert.deepEqual([store.data.days, store.data.events], [{}, []]);
  assert.equal(new ProfileStore(memory()).started, false);
});

test("the first thing done in the profile is the day the warden was set up", () => {
  const now = () => new Date(2026, 11, 28);
  const left = new ProfileStore(memory(), now);
  left.start();
  assert.deepEqual([left.started, left.data.since], [true, "2026-12-28"]);
  const watching = new ProfileStore(memory(), now);
  watching.watch("C1", "a");
  assert.equal(watching.data.since, "2026-12-28");
  const old = memory({ "pixelwarden.profile": JSON.stringify({ contracts: [{ id: "C1", accepted: "a" }] }) });
  const known = new ProfileStore(old, now);
  known.start();
  known.update({ plate: "Shop" });
  assert.equal(known.data.since, null); // that day is not known
});

test("without an answer nobody says that the code is the same", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  store.watch("C1", "old");
  store.unread("C1");
  assert.equal(store.data.contracts[0].lost, true);
  store.reload(); // another tab saved something
  assert.deepEqual([store.data.contracts[0].lost, store.data.contracts[0].now], [true, "old"]);
  let told = 0;
  store.addEventListener("change", () => told++);
  assert.equal(store.seen("C1", "old"), false);
  assert.deepEqual([store.data.contracts[0].lost, told], [undefined, 1]);
  assert.equal("lost" in new ProfileStore(storage).data.contracts[0], false);
});

test("a contract that changed after the approval is watched as changed", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "new", "approved");
  const [entry] = store.data.contracts;
  assert.deepEqual([entry.accepted, entry.now], ["approved", "new"]);
  assert.equal(store.seen("C1", "new"), false); // it is told in the profile, not as news
  store.accept("C1");
  assert.equal(entry.accepted, "new");
});

test("a watched contract is compared with the approved code once that is known", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "new");
  store.compareWithApproved("C1", "approved", "new");
  assert.equal(store.data.contracts[0].accepted, "approved");
  store.accept("C1");
  store.compareWithApproved("C1", "approved", "new"); // the change was seen here, that stays
  assert.equal(store.data.contracts[0].accepted, "new");
  store.compareWithApproved("C2", "approved", "new");
  assert.equal(store.data.contracts.length, 1);
});

test("a change seen before the contract was watched anew does not hide the approved code", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "v1");
  store.seen("C1", "v2");
  store.accept("C1");
  store.unwatch("C1");
  store.watch("C1", "v3");
  store.compareWithApproved("C1", "v1", "v3");
  assert.equal(store.data.contracts[0].accepted, "v1");
});

test("a change that was seen stays seen after a reload and a long history", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  store.watch("C1", "v1");
  store.seen("C1", "v2");
  store.accept("C1");
  for (let i = 0; i < EVENTS; i++) store.watch(`D${i}`, "code");
  const later = new ProfileStore(storage);
  assert.equal(later.data.events.some(({ kind }) => kind === "accept"), false);
  later.compareWithApproved("C1", "v1", "v2");
  assert.equal(later.data.contracts[0].accepted, "v2");
});

test("a change found through the approval is in the history once", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  store.watch("C1", "new");
  store.compareWithApproved("C1", "approved", "new");
  assert.equal(store.seen("C1", "new"), false);
  const later = new ProfileStore(storage);
  assert.equal(later.seen("C1", "new"), true); // the alert comes again
  assert.equal(later.data.events.filter(({ kind }) => kind === "change").length, 1);
  assert.deepEqual(Object.values(later.data.days), [[0, 1]]);
});

test("an approval of the new code does not end the warning", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "v1");
  store.compareWithApproved("C1", "v2", "v2"); // before the round that sees the change
  assert.equal(store.seen("C1", "v2"), true);
  store.compareWithApproved("C1", "v2", "v2"); // and after it
  const [entry] = store.data.contracts;
  assert.deepEqual([entry.accepted, entry.now], ["v1", "v2"]);
});

test("two tabs do not undo each other", () => {
  const storage = memory();
  const [one, two] = [new ProfileStore(storage), new ProfileStore(storage)];
  one.watch("C1", "a");
  two.reload(); // the page calls this on the "storage" event
  two.watch("C2", "b");
  one.reload();
  one.checked();
  const { contracts } = new ProfileStore(storage).data;
  assert.deepEqual(contracts.map(({ id }) => id), ["C1", "C2"]);
  assert.equal(one.data.contracts[0].now, "a"); // what is known of a contract is kept
  const heard = [];
  for (const name of ["change", "history"]) two.addEventListener(name, () => heard.push(name));
  two.reload(); // only one more check: the lists on the page stay as they are
  assert.deepEqual(heard, ["history"]);
});

test("rare things are won by deeds, once, and stay", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  const won = [];
  store.addEventListener("won", ({ detail }) => won.push(...detail));
  assert.equal(store.isOpen("hat.halo"), false);
  for (let i = 0; i < 5; i++) store.deed("checked");
  store.watch("C1", "a");
  assert.deepEqual(won, ["backdrop.rain", "hat.halo", "scarf.medal"]);
  assert.deepEqual(new ProfileStore(storage).data.fresh, ["backdrop.rain", "hat.halo", "scarf.medal"]);
  store.wear("hat", "halo");
  store.lookedAt();
  const later = new ProfileStore(storage).data;
  assert.deepEqual([later.outfit.hat, later.fresh], ["halo", []]);
});

test("a background that is not won yet is not taken from saved data, on the card of another warden it is", () => {
  const saved = (checked) => memory({ [KEY]: JSON.stringify({ backdrop: "rain", deeds: { checked } }) });
  assert.equal(new ProfileStore(saved(1)).data.backdrop, "grid");
  assert.equal(new ProfileStore(saved(2)).data.backdrop, "rain");
  assert.equal(readCard("#card=1&backdrop=orbit").backdrop, "orbit");
});

test("what a visitor does on the page does not set the warden up", () => {
  const store = new ProfileStore(memory());
  store.deed("checked");
  assert.equal(store.started, false);
});

test("locked clothes stay, and the usual look comes back", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  store.dress({ hat: "cap", scarf: "knit" }, "mint");
  store.keepLook();
  store.wear("hat", null);
  store.update({ locked: true });
  store.wear("hat", "beanie");
  store.backToLook();
  assert.deepEqual([store.data.outfit.hat, store.data.colour], [null, "mint"]);
  store.update({ locked: false });
  store.dress({}, "rose");
  const again = new ProfileStore(storage);
  again.backToLook();
  assert.deepEqual([again.data.outfit.hat, again.data.outfit.scarf, again.data.colour], ["cap", "knit", "mint"]);
  again.resetWarden();
  assert.deepEqual([again.data.outfit.hat, again.data.colour, again.data.own], [null, "blue", null]);
});

test("a profile from before the rare things keeps its clothes and gets what it has earned", () => {
  const saved = JSON.stringify({ contracts: [{ id: "C1", accepted: "a" }], outfit: { hat: "tophat", suit: "space" }, colour: "toString" });
  const { data } = new ProfileStore(memory({ "pixelwarden.profile": saved }));
  assert.deepEqual([data.outfit.hat, data.outfit.suit, data.colour, data.locked], ["tophat", "space", "blue", false]);
  assert.equal(data.deeds.watched, 1);
});

test("a profile goes to a file and comes back", () => {
  const id = `C${"A".repeat(55)}`;
  const store = new ProfileStore(memory());
  store.watch(id, "old");
  store.update({ plate: "Ana", colour: "mint" });
  store.wear("hat", "cap");
  const other = new ProfileStore(memory());
  other.update({ notify: true });
  assert.equal(other.fromFile(store.toFile()), true);
  assert.deepEqual(other.data.contracts, [{ id, accepted: "old", now: null, noted: "" }]);
  assert.deepEqual([other.data.plate, other.data.colour, other.data.outfit.hat], ["Ana", "mint", "cap"]);
  assert.equal(other.data.notify, true); // stays as this browser has it
  assert.deepEqual(other.data.events, store.data.events);
});

test("a broken or foreign file changes nothing, a doctored one is cleaned", () => {
  const store = new ProfileStore(memory());
  store.update({ plate: "Ana" });
  for (const bad of ["", "{", "null", "[]", "7", '{"plate":"Eve"}', '{"pixelwarden":2}']) assert.equal(store.fromFile(bad), false, bad);
  assert.equal(store.data.plate, "Ana");
  const many = Array.from({ length: 90 }, () => ({ id: `C${"B".repeat(55)}`, accepted: "x" }));
  assert.equal(store.fromFile(JSON.stringify({
    pixelwarden: 1, since: "2026-99-99", plate: "a\u202Eb\u0000", contracts: [{ id: "javascript:1", accepted: "x" }, ...many],
    days: { "2026-13-41": [1, 1] }, events: [{ time: 9e15, kind: "watch", id: "C1" }], cards: [null, 5, { plate: "Bo", outfit: { hat: "bomb" } }],
  })), true);
  const { since, plate, contracts, days, events, cards } = store.data;
  assert.deepEqual([since, plate, contracts.length, days, events], [null, "ab", 50, {}, []]);
  assert.deepEqual(cards.map((card) => [card.plate, card.outfit.hat]), [["Bo", null]]);
});

test("a card goes through a link", () => {
  const store = new ProfileStore(memory(), () => new Date(2026, 11, 28));
  store.update({ plate: "Ana & Bo #1", outfit: { ...store.data.outfit, hat: "cap" }, colour: "rose" });
  store.watch("C1", "x");
  const card = cardOf(store.data);
  assert.deepEqual(readCard(writeCard(card)), card);
  assert.equal(card.watches, 1);
  assert.ok(!writeCard(card).includes("C1"));
  assert.deepEqual(readCard(writeCard(cardOf(new ProfileStore(memory()).data))).plate, "");
  assert.equal(readCard("#network"), null);
  const odd = readCard(`#card=1&name=%3Cb%3E${"x".repeat(90)}&since=2026-99-99&hat=__proto__&colour=constructor&watches=-5`);
  assert.deepEqual([odd.plate.length, odd.since, odd.outfit.hat, odd.colour, odd.watches], [16, null, null, "blue", 0]);
});

test("a card says what he has done, and where he is from if that was written", () => {
  const store = new ProfileStore(memory(), () => new Date(2026, 11, 28));
  store.update({ company: "Müller & Söhne", country: "AT" });
  for (let i = 0; i < 3; i++) store.deed("checked");
  const card = cardOf(store.data);
  assert.deepEqual([card.company, card.country, card.checks], ["Müller & Söhne", "AT", 3]);
  assert.equal(card.found, openThings(store.data.deeds).length);
  assert.deepEqual(readCard(writeCard(card)), card);
  const odd = readCard(`#card=1&company=${"x".repeat(60)}&country=Nowhere&checks=1e99&found=500`);
  assert.deepEqual([odd.company.length, odd.country, odd.checks, odd.found], [24, "", 0, Object.values(SLOTS).flat().length]);
  store.resetWarden();
  assert.deepEqual([store.data.company, store.data.country], ["", ""]);
});

test("the first day on duty counts", () => {
  const now = new Date(2026, 11, 28, 23, 30);
  assert.deepEqual(["2026-12-28", "2026-12-20", "2026-12-29", null].map((since) => daysOnDuty(since, now)), [1, 9, 0, 0]);
});

test("a card goes through the short link of its QR code", () => {
  const plain = readCard("#card=1&name=Ana&since=2026-12-28&watches=3&checks=128&found=31&sent=14&hat=crown&scarf=medal&colour=violet&backdrop=orbit");
  const full = { ...plain, plate: "Страж", company: "Müller & Söhne", country: "AT", sent: 9999, since: null };
  for (const card of [plain, full, { ...full, country: "" }, { ...full, company: "" }, readCard("#card=1")]) assert.deepEqual(readCard(packCard(card)), card);
  // This one is on a picture already. If it changes, codes that were printed show somebody else.
  assert.equal(packCard(plain), "#.EQAAAAYABAjqAgOAAR8OA0FuYQ");
  for (const bad of ["#.", "#.%%", "#.AAAA", "#.\u20ac"]) assert.equal(readCard(bad), null);
  for (let end = 2; end < 30; end++) assert.doesNotThrow(() => readCard(packCard(full).slice(0, end)));
});

test("the QR code keeps its corners, and the shield takes away less than it can repair", async () => {
  const { default: qrcode } = await import("qrcode-generator");
  const home = "https://shestakovskii.github.io/pixelwarden/";
  const longest = readCard(`#card=1&name=${"Щ".repeat(16)}&company=${"Щ".repeat(24)}&country=AT&since=2026-12-28&watches=999&checks=999&sent=9999`);
  for (const [card, most] of [[readCard("#card=1&name=Ana&since=2026-12-28&checks=128&sent=14"), 41], [longest, 61]]) {
    const rows = modulesOf(qrcode, home + packCard(card));
    assert.ok(rows.length <= most, `${rows.length} modules`);
    let gone = 0;
    rows.forEach((row, y) => row.forEach((_, x) => (gone += inHole(x, y, rows.length))));
    assert.ok(gone / rows.length ** 2 < 0.045, `${gone} modules under the shield`);
    assert.ok(!inHole(8, rows.length / 2, rows.length), "the shield is far from the corners");
  }
});

test("cards of others are kept once each", () => {
  const store = new ProfileStore(memory());
  const card = readCard("#card=1&name=Bo&hat=crown");
  store.keepCard(card);
  store.keepCard(readCard("#card=1&name=Bo&hat=crown"));
  assert.equal(store.data.cards.length, 1);
  assert.equal(store.started, false); // a card of a friend sets up nothing here
  store.dropCard(card);
  assert.equal(store.data.cards.length, 0);
});

test("headings wear what is his, until the reset", () => {
  const storage = memory();
  const store = new ProfileStore(storage);
  store.dressWord("map.title", "hat.cap");
  store.dressWord("hero.title2", "glasses.round");
  assert.deepEqual(new ProfileStore(storage).data.words, { "map.title": "hat.cap", "hero.title2": "glasses.round" });
  store.dressWord("map.title", null);
  assert.deepEqual(store.data.words, { "hero.title2": "glasses.round" });
  const words = { "map.title": "hat.halo", "about.title": "suit.space", "<b>.title": "hat.cap", "limits.title": "hat.cap" };
  store.fromFile(JSON.stringify({ pixelwarden: 1, words }));
  assert.deepEqual(store.data.words, { "limits.title": "hat.cap" });
  store.resetWarden();
  assert.deepEqual(store.data.words, {});
});

test("a moustache from before there was a place for the nose moves there, in profiles and on cards", () => {
  const storage = memory({ [KEY]: JSON.stringify({ outfit: { hat: "cap", glasses: "moustache" }, backdrop: "stars" }) });
  const { data } = new ProfileStore(storage);
  assert.deepEqual([data.outfit.glasses, data.outfit.nose, data.outfit.hat, data.backdrop], [null, "moustache", "cap", "stars"]);
  const card = readCard("#card=1&glasses=moustache&backdrop=nowhere");
  assert.deepEqual([card.outfit.glasses, card.outfit.nose, card.backdrop], [null, "moustache", "flowers"]);
});

test("the page has the same colours as his light", () => {
  const css = readFileSync(new URL("../web/styles/colours.css", import.meta.url), "utf8");
  for (const [name, [lamp, deep]] of Object.entries(COLOURS)) {
    const start = name === Object.keys(COLOURS)[0] ? ":root {" : `:root[data-colour="${name}"] {`;
    const block = css.slice(css.indexOf(start), css.indexOf("}", css.indexOf(start)));
    assert.ok(css.includes(start) && block.includes(`--lamp: ${lamp};`) && block.includes(`--lamp-deep: ${deep};`), name);
  }
});

test("a country is chosen from a list and found in any language", () => {
  assert.equal(new Set(COUNTRIES).size, 195);
  assert.deepEqual(["AT", "XK", "at", "constructor", null].map(cleanCountry), ["AT", "", "", "", ""]);
  assert.deepEqual(["Österreich", "austria ", "Deutschland", "Niemcy", "Atlantis"].map(cleanCountry), ["AT", "AT", "DE", "DE", ""]); // typed before 0.0.6
  assert.equal(findCountries("osterr", "de")[0].code, "AT");
  assert.equal(findCountries("austria", "de")[0].code, "AT"); // the English name works everywhere
  assert.equal(findCountries("", "en").length, 195);
  assert.deepEqual(findCountries("atlantis", "en"), []);
  // The line for Vite has to name the same flags.
  const line = readFileSync(new URL("../web/ui/profile/flags.js", import.meta.url), "utf8");
  assert.deepEqual(line.match(/4x3\/\{([^}]+)\}/)[1].toUpperCase().split(","), COUNTRIES);
});
