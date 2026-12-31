// Who pays and who is paid in the story: the visitor's own warden, and a company as an example.
// There is no directory of profiles, so the look of the company is made up, and the page says so.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createPace, still } from "./motion.js";
import { loadScenery, paintBackdrop } from "./profile/scenery.js";
import { paintWhenSeen } from "./seen.js";
import { COLOURS } from "./profile/things.js";

const COMPANY = { outfit: { hat: "tophat", nose: "moustache", scarf: "tie" }, colour: "amber", backdrop: "grid" };

// While a payment is under way the two look at each other, else after the pointer.
const ASIDE = 0.44; // how far a head turns, about 25 degrees
const TOWARDS = { "figure-you": 1, "figure-shop": -1 }; // where the other one is
const POSES = 7; // to each side between ahead and turned; each is painted once and kept
const TURN = 420; // ms
const QUIET = 700; // ms after the last change of a look

export function createFigures({ store, warden }) {
  const poses = { "figure-you": {}, "figure-shop": {} }; // id: pictures by pose, from -POSES to POSES
  const cards = {};
  const pace = createPace();
  const pose = { "figure-you": 0, "figure-shop": 0 };
  let pointer = null; // where it is along the window
  let waiting = 0;
  const later = (work) => warden.ready.then(() => (window.requestIdleCallback ?? ((idle) => setTimeout(idle, 60)))(work));
  function write() {
    $("figure-you-name").textContent = store.data.plate || t("story.yours");
  }
  function paint(id, card) {
    cards[id] = card;
    poses[id] = {};
    show(id);
    clearTimeout(waiting);
    waiting = setTimeout(() => later(fill), QUIET);
  }
  const picture = (id, number) => (poses[id][number] ??= paintPose($(id).querySelector("canvas"), cards[id], (ASIDE * number) / POSES));
  /** The pictures nobody has seen yet, one at a time while the page has nothing else to do. */
  function fill() {
    for (const id of Object.keys(cards)) {
      for (let number = -POSES; number <= POSES; number++) {
        if (poses[id][number]) continue;
        picture(id, number);
        later(fill);
        return;
      }
    }
  }
  function show(id) {
    const canvas = $(id).querySelector("canvas");
    paintWhenSeen(canvas, () => {
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(picture(id, pose[id]), 0, 0);
    });
  }
  function paintPose({ width, height }, { outfit, colour, backdrop }, yaw) {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    const lamp = COLOURS[colour][document.documentElement.dataset.theme === "light" ? 1 : 0];
    paintBackdrop(context, backdrop, { cell: [10, 16], colours: [lamp, lamp], strength: () => 0.6 });
    warden.paintPicture(canvas, outfit, colour, yaw);
    return canvas;
  }

  /** The squares on the line run: something is on its way. The same condition as for them in styles/story.css. */
  const sending = () => $("wire").dataset.state === "ok" || $("story").classList.contains("is-running");
  function goalOf(id) {
    if (sending()) return TOWARDS[id] * POSES;
    if (still.matches || pointer === null) return 0;
    const { left, width } = $(id).getBoundingClientRect();
    const share = (pointer - left - width / 2) / (innerWidth * 0.45);
    return Math.round(Math.min(Math.max(share, -1), 1) * POSES);
  }
  /** Each head goes one picture at a time until it looks where it should. */
  let last = 0;
  function lookThere() {
    if (pace.waiting) return;
    const step = (time) => {
      const isDue = time - last >= TURN / POSES;
      let isThere = true;
      for (const id of Object.keys(pose)) {
        const goal = goalOf(id);
        if (goal === pose[id]) continue;
        if (still.matches) pose[id] = goal;
        else if (isDue) pose[id] += Math.sign(goal - pose[id]);
        isThere &&= pose[id] === goal;
        show(id);
      }
      if (isDue) last = time;
      if (!isThere) pace.next(step);
    };
    pace.next(step);
  }
  addEventListener("pointermove", ({ clientX, pointerType }) => {
    if (pointerType === "touch" || document.documentElement.dataset.chapter !== "story") return;
    pointer = clientX;
    lookThere();
  }, { passive: true });
  // The profile changes often, his look seldom.
  let drawn = "";
  function draw() {
    write();
    const { outfit, colour, backdrop } = store.data;
    const look = JSON.stringify([outfit, colour, backdrop]);
    if (look === drawn) return;
    drawn = look;
    paint("figure-you", store.data);
  }
  const drawCompany = () => paint("figure-shop", COMPANY);
  store.addEventListener("change", draw);
  window.addEventListener("pw:locale", write);
  function redraw() {
    drawn = "";
    draw();
    drawCompany();
  }
  window.addEventListener("pw:theme", redraw);
  redraw();
  loadScenery().then(redraw);
  $("wire").classList.add("has-figures");
  const watcher = new MutationObserver(lookThere);
  watcher.observe($("wire"), { attributeFilter: ["data-state"] });
  watcher.observe($("story"), { attributeFilter: ["class"] });
  lookThere();
}
