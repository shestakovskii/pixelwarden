// Who pays and who is paid in the story: the visitor's own warden, and a company as an example.
// There is no directory of profiles, so the look of the company is made up, and the page says so.
import { $ } from "./dom.js";
import { t } from "./i18n/i18n.js";

const COMPANY = { outfit: { hat: "tophat", glasses: "moustache", scarf: "tie" }, colour: "amber" };

export function createFigures({ store, warden }) {
  function write() {
    $("figure-you-name").textContent = store.data.plate || t("story.yours");
  }
  function draw() {
    warden.drawPortrait($("figure-you").querySelector("canvas"), store.data.outfit, store.data.colour);
    write();
  }
  function drawCompany() {
    warden.drawPortrait($("figure-shop").querySelector("canvas"), COMPANY.outfit, COMPANY.colour);
  }
  store.addEventListener("change", draw);
  window.addEventListener("pw:locale", write);
  window.addEventListener("pw:theme", () => {
    draw();
    drawCompany();
  });
  draw();
  drawCompany();
  $("wire").classList.add("has-figures");
}
