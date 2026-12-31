// His real picture in the drawings, without clothes and in the visitor's colour; his head follows the pointer, as on page 01.
import { createPace, still } from "../motion.js";
import { paintWhenSeen } from "../seen.js";

const TURN = 0.44; // how far his head turns, about 25 degrees
const POSES = 7; // to each side; each is painted once and kept
const STEP = 60; // ms from one to the next

export function createHim({ store, warden }) {
  const pace = createPace();
  let poses = {};
  let pose = 0;
  let goal = 0;
  let drawn = "";
  const canvases = () => document.querySelectorAll("canvas[data-him]");

  function picture(number, { width, height }) {
    if (!poses[number]) {
      poses[number] = new OffscreenCanvas(width, height);
      warden.paintPicture(poses[number], {}, store.data.colour, (TURN * number) / POSES);
    }
    return poses[number];
  }
  function show() {
    for (const canvas of canvases()) {
      paintWhenSeen(canvas, () => {
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(picture(pose, canvas), 0, 0);
      });
    }
  }
  function step() {
    if (still.matches) goal = 0;
    if (pose === goal) return;
    pose = still.matches ? goal : pose + Math.sign(goal - pose);
    show();
    pace.next(step, STEP);
  }
  addEventListener("pointermove", ({ clientX, pointerType }) => {
    if (pointerType === "touch" || still.matches) return;
    const canvas = document.getElementById(document.documentElement.dataset.chapter)?.querySelector("canvas[data-him]");
    if (!canvas) return;
    const { left, width } = canvas.getBoundingClientRect();
    const share = (clientX - left - width / 2) / (innerWidth * 0.45);
    goal = Math.round(Math.min(Math.max(share, -1), 1) * POSES);
    if (!pace.waiting) pace.next(step);
  }, { passive: true });
  function redraw() {
    poses = {};
    warden.ready.then(show);
  }
  store.addEventListener("change", () => {
    if (drawn === store.data.colour) return;
    drawn = store.data.colour;
    redraw();
  });
  still.addEventListener("change", step);
  addEventListener("pw:theme", redraw);
  addEventListener("pw:graphics", show); // another drawing has been put there
  drawn = store.data.colour;
  redraw();
}
