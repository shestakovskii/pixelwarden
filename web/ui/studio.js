// For the one who decides how the page looks: ?studio in the address opens this panel. Everything can be tried here
// with a copy of the profile. Visitors never load this file. Its words are in the language of the one who decides.
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { LOOKS } from "./looks.js";
import "./looks.css";
import { still } from "./motion.js";
import { BACKDROPS, COLOURS, DEEDS, RARITIES, SLOTS, THINGS, nameOf, whole } from "./profile/things.js";
import "./studio.css";

const WALK = 1400; // ms for one thing
const NAMES = {
  shield: ["Щит за ним (первая страница)", { metal: "Рамка из металла", lines: "Три тонкие линии, по ним бежит свет", letters: "Из знаков, как надпись", squares: "Прежние квадраты", none: "Выключить" }],
  name: ["Надпись PixelWarden (первая страница)", { line: "Одна строка внизу", tall: "Растянута на всю страницу", two: "Две строки на всю страницу", none: "Выключить" }],
  intro: ["Схема на странице «Intro»", { scene: "Один путь: он, щит, магазин", pair: "Он между двумя магазинами", lanes: "Прежняя, исправленная" }],
  rules: ["Лимиты (страница 04, часть 2)", { coins: "Монеты", meter: "Тонкая полоса", squares: "Прежние квадраты, меньше" }],
  limits: ["Чего он не делает (страница 06, часть 1)", { guard: "Он сам отвечает", shield: "Большой щит", wall: "Прежняя стена" }],
  past: ["Прошлые кражи (страница 06, часть 2)", { shields: "Разбитые щиты", wall: "Прежние карточки" }],
  picker: ["Цвет и узор карты", { fitting: "Как в гардеробе", chips: "Кнопки, выбранная из металла", rings: "Кружки с кольцом" }],
  turn: ["Как листается страница", {
    wipe: "Линия стирает", gate: "Ворота", blinds: "Жалюзи", stairs: "Лестница", pixels: "Квадратики", slide: "Сдвиг вверх", sideways: "Сдвиг вбок",
    colour: "У каждого цвета своё",
  }],
  menu: ["Меню вверху", { glide: "Плашка скользит", wide: "Во всю ширину", list: "Короткий список" }],
  notice: ["Уведомление о вещи", { picture: "Картинка слева", big: "Большая картинка", words: "Только слова" }],
  wardrobe: ["Гардероб в профиле", { fitting: "Примерочная", shelves: "Полки", grid: "Сетка" }],
  money: ["Как идут деньги (страница 01)", { xlm: "Жетоны XLM (криптовалюта проекта)", notes: "Бумажные деньги", dollar: "Знаки доллара", coins: "Пять монет" }],
  lever: ["Рычаг (страница 01)", { arm: "Рычаг с шаром, стоит на полу", slot: "Ручка автомата, тянуть вниз", knife: "Рубильник", wall: "Прежний, на стене" }],
  rows: ["Ряды гардероба: что справа", { strip: "Картинки следующих вещей", track: "Квадратик на каждую вещь", count: "Сколько собрано" }],
  press: ["Частые нажатия по фону", { mix: "По очереди", hop: "Буквы прыгают", blast: "Буквы разлетаются", pull: "Буквы тянет к руке", glitch: "Помехи" }],
};
const RARITY = { common: "обычная", uncommon: "необычная", rare: "редкая", epic: "эпическая", legendary: "легендарная", secret: "секретная" };
const COLOUR = { blue: "синий", ice: "лёд", mint: "мята", violet: "фиолетовый", rose: "розовый", amber: "янтарь", teal: "бирюза", lime: "лайм", indigo: "индиго", silver: "серебро" };
const POKE = {
  laugh: "6: смеётся", angry: "6: злится (не всегда)", burst: "6: взрыв и сборка", glitch: "6: помехи", crumble: "6: рассыпается", rings: "6: круги",
  dizzy: "10: кружится голова", faint: "15: обморок",
};
const BACKDROP = { flowers: "цветы", stars: "звёзды", grid: "сетка", plain: "пусто", ledger: "книга записей", rain: "дождь", waves: "волны", orbit: "орбиты" };

const everyThing = Object.entries(SLOTS).flatMap(([slot, values]) => values.map((value) => ({ slot, value, name: nameOf(slot, value), rarity: THINGS[slot][value].rarity })));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** copy: the key of the copy of the profile in the storage of the browser. Without openProfile it is the page Wallet, which has fewer parts to try. */
export function createStudio({ choices, store, warden, tellWorn, openProfile, copy }) {
  const root = element("details", "", { id: "studio", open: "" });
  const line = element("p", "", { class: "studio-line", role: "status" });
  const press = (text, run, attributes = {}) => {
    const node = element("button", text, { type: "button", ...attributes });
    node.addEventListener("click", run);
    return node;
  };
  const group = (title, ...nodes) => {
    const box = element("fieldset");
    box.append(element("legend", title), ...nodes);
    return box;
  };
  const marks = []; // each marks the button of what is chosen now
  /** One of several: a button for each. */
  function oneOf(title, names, now, choose) {
    const buttons = Object.entries(names).map(([value, text]) => [value, press(text, () => choose(value))]);
    marks.push(() => buttons.forEach(([value, node]) => node.setAttribute("aria-pressed", String(value === now()))));
    return group(title, ...buttons.map(([, node]) => node));
  }

  let forward = true;
  /** There and back again, so one stays near the same two pages. */
  function turn() {
    const go = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: forward ? "PageDown" : "PageUp", bubbles: true }));
    document.querySelector("dialog[open]")?.close();
    const before = scrollY;
    go();
    forward = !forward;
    if (!("turn" in document.documentElement.dataset) && !still.matches && scrollY === before) go();
  }
  /** The page this drawing stands on. */
  const goTo = (id) => () => {
    document.querySelector("dialog[open]")?.close();
    $(id).scrollIntoView({ behavior: "instant" });
  };
  const show = {
    turn,
    shield: goTo("hero"),
    name: goTo("hero"),
    intro: goTo("intro"),
    rules: goTo("rules"),
    limits: goTo("limits"),
    past: goTo("past"),
    picker: goTo("wallet"),
    menu() {
      const opener = document.querySelector("#menu .opener");
      document.querySelector("dialog[open]")?.close();
      if (opener.getAttribute("aria-expanded") === "false") opener.click();
    },
    notice: () => tellWorn(pick(everyThing).name),
    wardrobe: () => openProfile("wardrobe"),
    // Eight quick presses on the middle of the words.
    press() {
      document.querySelector("dialog[open]")?.close();
      const at = { clientX: innerWidth * 0.3, clientY: innerHeight * 0.45, bubbles: true };
      for (let i = 0; i < 8; i++) setTimeout(() => document.body.dispatchEvent(new PointerEvent("pointerdown", at)), 300 + i * 140);
    },
    rows: () => openProfile("wardrobe"),
    /** There and back again. */
    lever() {
      document.querySelector("dialog[open]")?.close();
      $("story").scrollIntoView({ behavior: "instant" });
      for (const wait of [900, 3600]) setTimeout(() => $("lever").click(), wait);
    },
    // The whole story once: the money arrives, then it is refused, then it is lost.
    money() {
      document.querySelector("dialog[open]")?.close();
      $("story").scrollIntoView({ behavior: "instant" });
      const play = $("lever-play");
      if (play.classList.contains("is-playing")) play.click();
      play.click();
    },
  };
  const page = document.documentElement;
  /** Everything that belongs to one look at once. Each part can be changed afterwards. */
  function wear(name) {
    const { theme, colour, backdrop, goes } = LOOKS[name];
    for (const [part, value] of Object.entries({ look: name, ...goes })) choices.choose(part, value);
    store.update({ colour, backdrop });
    if (page.dataset.theme !== theme) $("theme-toggle").click();
    dispatchEvent(new Event("pw:theme")); // for whoever paints on a canvas
    line.textContent = `Стиль: ${LOOKS[name].title}. Цвет, фон и остальное можно менять ниже.`;
  }
  // The card with its colours is on the page Wallet, everything else on the main page.
  const here = Boolean(openProfile);
  const looks = Object.entries(NAMES).filter(([name]) => (name === "picker") !== here).map(([name, [title, names]]) =>
    oneOf(title, names, () => choices[name], (value) => {
      choices.choose(name, value);
      show[name]();
    }),
  );

  // --- He and his things ---
  let walk = 0;
  let before = null;
  const walker = press("Показать все вещи по очереди", () => (walk ? stopWalk() : startWalk()), { class: "studio-do" });
  function stopWalk() {
    clearInterval(walk);
    walk = 0;
    walker.textContent = "Показать все вещи по очереди";
    store.dress(before);
  }
  function startWalk() {
    before = store.data.outfit;
    let at = 0;
    const next = () => {
      if (at === everyThing.length) return stopWalk();
      const { slot, value, name, rarity } = everyThing[at++];
      store.dress(whole({ [slot]: value }));
      line.textContent = `${at} из ${everyThing.length}: ${t(`wardrobe.${name}`)}, ${RARITY[rarity]}`;
    };
    walk = setInterval(next, WALK);
    walker.textContent = "Остановить показ";
    next();
  }
  const openAll = () => store.update({ deeds: Object.fromEntries(DEEDS.map((deed) => [deed, 99])) });
  const things = group("Вещи",
    walker,
    press("Открыть все вещи", () => {
      openAll();
      line.textContent = `Открыты все ${everyThing.length}.`;
    }),
    press("Снять всё", () => store.dress(whole())),
    press("Профиль заново", () => {
      localStorage.removeItem(copy);
      location.reload();
    }),
  );
  const fly = group("Пустить вещь мимо него", ...RARITIES.map((rarity) =>
    press(RARITY[rarity], () => {
      const some = everyThing.filter((thing) => thing.rarity === rarity && store.data.outfit[thing.slot] !== thing.value);
      if (!some.length) return void (line.textContent = "Все такие вещи сейчас на нём.");
      const { name } = pick(some);
      warden?.release(name);
      line.textContent = `Летит: ${t(`wardrobe.${name}`)}. Её видно на страницах, где он стоит сам, а не Землёй.`;
    }, { "data-rarity": rarity }),
  ));
  const pokes = group("Что с ним от частых нажатий (6, 10, 15 подряд)", ...Object.keys(POKE).map((name) => press(POKE[name], () => warden?.poke(name))));
  const styles = oneOf("Стиль целиком", Object.fromEntries(Object.entries(LOOKS).map(([name, { title }]) => [name, title])), () => choices.look, wear);
  const other = element("a", here ? "Те же пробы на Wallet" : "Те же пробы на главной", { class: "studio-other", href: here ? "./wallet.html?studio" : "./?studio" });
  const colours = oneOf("Цвет его и сайта", Object.fromEntries(Object.keys(COLOURS).map((name) => [name, COLOUR[name]])),
    () => store.data.colour, (name) => store.dress(store.data.outfit, name));
  const backdrops = oneOf("Фон", Object.fromEntries(BACKDROPS.map((name) => [name, BACKDROP[name]])),
    () => store.data.backdrop, (backdrop) => store.update({ backdrop }));

  // --- What was chosen ---
  const result = element("textarea", "", { readonly: "", rows: "3", "aria-label": "Мой выбор" });
  result.hidden = true;
  const keep = press("Скопировать мой выбор", async () => {
    const { colour, backdrop } = store.data;
    result.value = JSON.stringify({ ...choices.all, colour, backdrop, theme: page.dataset.theme });
    result.hidden = false;
    result.select();
    try {
      await navigator.clipboard.writeText(result.value);
      line.textContent = "Скопировано. Вставь это в чат.";
    } catch {
      line.textContent = "Скопируй строку ниже и вставь в чат.";
    }
  }, { class: "studio-do" });

  const body = element("div", "", { class: "studio-body" });
  body.append(line, ...looks, styles, colours, backdrops, ...(here ? [press("Листнуть страницу", turn, { class: "studio-do" }), pokes, things, fly] : []), keep, result, other);
  const handle = element("summary", "Пробы (можно перетащить)");
  root.append(handle, body);
  document.body.append(root);
  // It lies over the page, so it can be moved away from whatever is looked at.
  let from = null;
  let moved = false;
  handle.addEventListener("pointerdown", (event) => {
    const { left, top } = root.getBoundingClientRect();
    from = { x: event.clientX - left, y: event.clientY - top, startX: event.clientX, startY: event.clientY };
    moved = false;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!from) return;
    moved ||= Math.hypot(event.clientX - from.startX, event.clientY - from.startY) > 5;
    if (!moved) return;
    const most = [innerWidth - 80, innerHeight - 40];
    root.style.right = "auto";
    root.style.left = `${Math.min(Math.max(event.clientX - from.x, 0), most[0])}px`;
    root.style.top = `${Math.min(Math.max(event.clientY - from.y, 0), most[1])}px`;
  });
  for (const name of ["pointerup", "pointercancel"]) handle.addEventListener(name, () => (from = null));
  handle.addEventListener("click", (event) => {
    if (moved) event.preventDefault(); // it was dragged, not folded
    moved = false;
  });
  const mark = () => marks.forEach((write) => write());
  choices.addEventListener("change", mark);
  store.addEventListener("change", mark);
  mark();
  if (!store.data.deeds.secret) openAll();
}
