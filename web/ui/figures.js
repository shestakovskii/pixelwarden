// Who pays and who is paid in the story: the visitor's own warden, and a company as an example.
// There is no directory of profiles, so the look of the company is made up, and the page says so.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";

const COMPANY = { outfit: { hat: "tophat", nose: "moustache", scarf: "tie" }, colour: "amber" };

export function createFigures({ store, warden }) {
  function write() {
    $("figure-you-name").textContent = store.data.plate || t("story.yours");
  }
  function paint(id, { outfit, colour }) {
    const canvas = $(id).querySelector("canvas");
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    warden.paintPicture(canvas, outfit, colour);
  }
  // The profile changes often, his look seldom.
  let drawn = "";
  function draw() {
    write();
    const { outfit, colour } = store.data;
    const look = JSON.stringify([outfit, colour]);
    if (look === drawn) return;
    drawn = look;
    paint("figure-you", store.data);
  }
  const drawCompany = () => paint("figure-shop", COMPANY);
  store.addEventListener("change", draw);
  window.addEventListener("pw:locale", write);
  window.addEventListener("pw:theme", () => {
    drawn = "";
    draw();
    drawCompany();
  });
  draw();
  drawCompany();
  $("wire").classList.add("has-figures");
}
