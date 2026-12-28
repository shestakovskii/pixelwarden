// Who pays and who is paid in the story: the visitor's own warden, and a company as an example.
// There is no directory of profiles, so the look of the company is made up, and the page says so.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { loadScenery, paintBackdrop } from "./profile/scenery.js";
import { paintWhenSeen } from "./seen.js";
import { COLOURS } from "./profile/things.js";

const COMPANY = { outfit: { hat: "tophat", nose: "moustache", scarf: "tie" }, colour: "amber", backdrop: "grid" };

export function createFigures({ store, warden }) {
  function write() {
    $("figure-you-name").textContent = store.data.plate || t("story.yours");
  }
  function paint(id, { outfit, colour, backdrop }) {
    const canvas = $(id).querySelector("canvas");
    paintWhenSeen(canvas, () => paintNow(canvas, { outfit, colour, backdrop }));
  }
  function paintNow(canvas, { outfit, colour, backdrop }) {
    const context = canvas.getContext("2d");
    const lamp = COLOURS[colour][document.documentElement.dataset.theme === "light" ? 1 : 0];
    context.clearRect(0, 0, canvas.width, canvas.height);
    paintBackdrop(context, backdrop, { cell: [10, 16], colours: [lamp, lamp], strength: () => 0.6 });
    warden.paintPicture(canvas, outfit, colour);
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
}
