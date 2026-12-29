// Who pays and who is paid in the story: the visitor's own warden, and a company as an example.
// There is no directory of profiles, so the look of the company is made up, and the page says so.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createPace, still } from "./motion.js";
import { loadScenery, paintBackdrop } from "./profile/scenery.js";
import { paintWhenSeen } from "./seen.js";
import { COLOURS } from "./profile/things.js";

const COMPANY = { outfit: { hat: "tophat", nose: "moustache", scarf: "tie" }, colour: "amber", backdrop: "grid" };

// While a payment is under way the two look at each other, else straight ahead: how far the head turns, about 25 degrees.
const GAZE = { "figure-you": 0.44, "figure-shop": -0.44 };
const POSES = 7; // between ahead and turned; each is painted once and kept
const TURN = 420; // ms
const QUIET = 700; // ms after the last change of a look

export function createFigures({ store, warden }) {
  const poses = { "figure-you": [], "figure-shop": [] }; // id: pictures by pose
  const cards = {};
  const pace = createPace();
  let pose = 0;
  let waiting = 0;
  const later = (work) => warden.ready.then(() => (window.requestIdleCallback ?? ((idle) => setTimeout(idle, 60)))(work));
  function write() {
    $("figure-you-name").textContent = store.data.plate || t("story.yours");
  }
  function paint(id, card) {
    cards[id] = card;
    poses[id] = [];
    show(id);
    clearTimeout(waiting);
    waiting = setTimeout(() => later(fill), QUIET);
  }
  const picture = (id, number) => (poses[id][number] ??= paintPose($(id).querySelector("canvas"), cards[id], (GAZE[id] * number) / POSES));
  /** The pictures nobody has seen yet, one at a time while the page has nothing else to do. */
  function fill() {
    for (const id of Object.keys(cards)) {
      for (let number = 0; number <= POSES; number++) {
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
      context.drawImage(picture(id, pose), 0, 0);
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

  /** The squares on the line run: something is on its way. The same condition as for them in style.css. */
  const sending = () => $("wire").dataset.state === "ok" || $("story").classList.contains("is-running");
  function look() {
    const goal = sending() ? POSES : 0;
    if (goal === pose && !pace.waiting) return;
    const from = pose;
    const start = performance.now();
    const step = (time) => {
      const share = still.matches ? 1 : Math.min(Math.max(time - start, 0) / TURN, 1);
      const next = Math.round(from + (goal - from) * share * share * (3 - 2 * share));
      if (next !== pose) {
        pose = next;
        Object.keys(GAZE).forEach(show);
      }
      if (share < 1) pace.next(step);
    };
    pace.next(step);
  }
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
  const watcher = new MutationObserver(look);
  watcher.observe($("wire"), { attributeFilter: ["data-state"] });
  watcher.observe($("story"), { attributeFilter: ["class"] });
  look();
}
