// A heap of letters under the address field. It grows while someone types and works while the ledger is read.
// While nothing happens a wave of light runs through it now and then.
import { inWindow } from "./dom.js";
import { still } from "./motion.js";

const LETTERS = ".:;~+=*<>xo%&#@01";
const CELL = [8, 13]; // CSS pixels
const FRAME = 1000 / 20;
const REST = 0.16; // how much of the heap is there when nothing happens
const PAUSE = [9000, 16000]; // ms from one wave to the next
const WAVE = 2.2; // seconds one takes from side to side

export function createMound(canvas) {
  const context = canvas.getContext("2d");
  let columns = 0;
  let rows = 0;
  let level = REST;
  let push = 0; // from typing, fades by itself
  let state = "rest"; // "rest", "busy", "ok" or "bad"
  let clock = 0;
  let timer = 0;
  let wave = null; // where it is on its way, from 0 to 1; null: there is none
  let pause = 0;
  let seen = false;
  let colors = {};

  const random = (a, b) => Math.abs(Math.sin(a * 12.99 + b * 78.23) * 43758.55) % 1;

  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas;
    context.clearRect(0, 0, width, height);
    context.font = `700 ${CELL[1] * 0.9}px "JetBrains Mono Variable", Consolas, monospace`;
    context.textAlign = "center";
    const beat = Math.floor(clock * 6);
    // The metal of the frames: a light edge that runs with the wave, and else stands still.
    const at = wave === null ? 0.5 : wave * 1.4 - 0.2;
    const metal = context.createLinearGradient(0, 0, width, 0);
    for (const [place, colour] of [[at - 0.22, colors.body], [at, colors.light], [at + 0.22, colors.body]]) metal.addColorStop(Math.min(Math.max(place, 0), 1), colour);
    for (let column = 0; column < columns; column++) {
      const x = (column + 0.5) / columns;
      // Reading: the top runs from side to side. Otherwise the heap stands in the middle.
      const top = state === "busy" ? 0.5 + 0.36 * Math.sin(clock * 2.6) : 0.5;
      const slope = Math.exp(-(((x - top) / 0.2) ** 2)) * 0.8 + Math.exp(-(((x - 0.5) / 0.42) ** 2)) * 0.35;
      const lift = wave === null ? 0 : 0.5 * Math.exp(-(((x - at) / 0.09) ** 2));
      const tall = Math.min(Math.min(slope, 1) * level + lift, 1) * rows * (0.85 + 0.3 * random(column, beat));
      for (let row = 0; row < tall; row++) {
        const share = row / Math.max(tall, 1);
        const letter = LETTERS[Math.floor(random(column + row * 31, beat + row) * LETTERS.length)];
        context.globalAlpha = 0.25 + 0.75 * (1 - share) * (0.6 + 0.4 * random(row, column));
        context.fillStyle = share > 0.55 ? colors.top : metal;
        context.fillText(letter, (column + 0.5) * CELL[0], height - row * CELL[1] - 3);
      }
    }
    context.globalAlpha = 1;
  }

  const wanted = () => (state === "busy" ? 0.95 : state === "rest" ? REST : 0.5);

  function step() {
    timer = 0;
    clock += FRAME / 1000;
    push *= 0.9;
    const goal = Math.min(wanted() + push, 1);
    level += (goal - level) * 0.22;
    if (wave !== null && (wave += FRAME / 1000 / WAVE) >= 1) wave = null;
    draw();
    const resting = state !== "busy" && push < 0.01 && Math.abs(goal - level) < 0.005;
    if (!resting || wave !== null) wake();
    else rest();
  }
  /** Nothing happens: after a while a wave runs through it. */
  function rest() {
    clearTimeout(pause);
    if (!seen || document.hidden || still.matches) return;
    pause = setTimeout(() => {
      if (state !== "busy") wave ??= 0;
      wake();
    }, PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]));
  }
  function wake() {
    if (timer || !seen || document.hidden) return;
    if (still.matches) {
      wave = null;
      level = wanted();
      draw();
      return;
    }
    timer = setTimeout(() => requestAnimationFrame(step), FRAME);
  }

  function paint() {
    const style = getComputedStyle(document.documentElement);
    const read = (name) => style.getPropertyValue(name).trim();
    const main = state === "bad" ? "--danger" : "--blue";
    colors = { body: read(main), light: read(state === "bad" ? main : "--rim"), top: read("--ink") };
    if (seen) draw();
  }
  function measure() {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = clientWidth * ratio;
    canvas.height = clientHeight * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    columns = Math.floor(clientWidth / CELL[0]);
    rows = Math.floor(clientHeight / CELL[1]);
    draw();
  }

  new ResizeObserver(measure).observe(canvas);
  const look = (now) => {
    seen = now;
    if (!seen) wave = null;
    wake();
  };
  new IntersectionObserver(([entry]) => look(entry.isIntersecting)).observe(canvas);
  addEventListener("pw:page", () => look(inWindow(canvas)));
  addEventListener("pw:theme", paint);
  document.addEventListener("visibilitychange", wake);
  still.addEventListener("change", wake);
  document.fonts.ready.then(() => seen && draw());
  paint();

  return {
    typed() {
      push = Math.min(push + 0.16, 0.6);
      wake();
    },
    set(next) {
      if (next === state) return;
      state = next;
      paint();
      wake();
    },
  };
}
