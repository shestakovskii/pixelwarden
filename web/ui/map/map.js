// Pixel world map: land squares, places with public Stellar nodes, the visitor's region and the ways from it to the nearest nodes.
import { t } from "../i18n/i18n.js";
import { still as reduced } from "../motion.js";
import data from "./data.json";
import zones from "./zones.json";
import { lookupZone, nearest, project, steps, unproject } from "./geo.js";

const STEP = 12; // degrees for one press of an arrow key
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const REGION = [6.5, 4.5]; // cells to each side: a time zone tells a region, not a place
const WAYS = 5;
const FRAME = 50; // ms, about 20 frames a second is enough for squares

export function createMap(container) {
  const { cols, rows, cells } = data.grid;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const you = lookupZone(zone, zones);
  const youCell = you && project(you[0], you[1], data.grid);
  const places = data.places.map(([lon, lat, count], i) => ({
    cell: project(lon, lat, data.grid),
    count,
    phase: (i * 2.4) % (Math.PI * 2),
  }));
  const targets = you ? nearest(you, data.places, WAYS, 7, data.grid, 4) : [];
  const lines = targets.map(([lon, lat]) => steps(youCell, project(lon, lat, data.grid)));
  const region = youCell ? regionOf(youCell) : [];

  const root = document.createElement("div");
  root.style.cssText = "position:relative;width:100%";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `display:block;width:100%;aspect-ratio:${cols}/${rows}`;
  canvas.setAttribute("role", "img");
  root.append(canvas);

  /** The land around a cell, each cell with its strength: soft towards the edge. */
  function regionOf([c0, r0]) {
    const found = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const far = Math.hypot((c - c0) / REGION[0], (r - r0) / REGION[1]);
        if (far < 1 && (cells[r][c] === "1" || (c === c0 && r === r0))) found.push({ cell: [c, r], share: 1 - far * far });
      }
    }
    return found;
  }

  let label = null;
  if (you) {
    const x = ((youCell[0] + 0.5) / cols) * 100;
    const y = ((youCell[1] + 0.5) / rows) * 100;
    label = document.createElement("span");
    // The label goes to the side the lines do not use.
    const up = lines.reduce((sum, line) => sum + line.at(-1)[1] - youCell[1], 0) < 0;
    const side = x > 65 ? `right:calc(${100 - x}% + 8px)` : `left:calc(${x}% + 8px)`;
    label.style.cssText =
      `position:absolute;${side};top:${y}%;transform:translateY(${up ? "35%" : "-135%"});white-space:nowrap;padding:1px 6px;` +
      "background:var(--bg);color:var(--ink);border:2px solid var(--ink);font:13px/1.4 var(--pixel-font,var(--mono,monospace))";
    root.append(label);
  }
  container.append(root);

  const ctx = canvas.getContext("2d");
  const land = document.createElement("canvas");
  let colors = {};
  let width = 0;
  let height = 0;
  let visible = false;
  let raf = 0;
  let last = 0;
  let steer = null; // turns the big Earth; null when there is none
  let facing = null; // the cell in the middle of what it shows
  let aim = null; // where it was sent last, and when
  const hint = document.createElement("p");
  hint.id = "map-hint";
  hint.className = "note";

  // A square inside grid cell (c, r); size is a share of the cell, at least one device pixel.
  function square(target, c, r, size) {
    const cw = width / cols;
    const ch = height / rows;
    const w = Math.max(1, Math.round(cw * size));
    const h = Math.max(1, Math.round(ch * size));
    target.fillRect(Math.round((c + 0.5) * cw - w / 2), Math.round((r + 0.5) * ch - h / 2), w, h);
  }

  function paintLand() {
    land.width = width;
    land.height = height;
    const target = land.getContext("2d");
    target.fillStyle = colors.soft;
    target.globalAlpha = 0.38;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) if (cells[r][c] === "1") square(target, c, r, 0.7);
  }

  function draw(time) {
    if (!width) return;
    const still = reduced.matches;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(land, 0, 0);

    for (const { cell, count, phase } of places) {
      const wave = still ? 1 : 0.5 + 0.5 * Math.sin(time / 700 + phase);
      const size = 1 + Math.min(0.9, Math.log10(count) * 0.8);
      ctx.fillStyle = colors.blue;
      ctx.globalAlpha = 0.18 + 0.14 * wave;
      square(ctx, ...cell, size + 1);
      ctx.globalAlpha = 0.75 + 0.25 * wave;
      square(ctx, ...cell, size);
    }

    ctx.fillStyle = colors.ink;
    const breath = still ? 1 : 0.85 + 0.15 * Math.sin(time / 900);
    for (const { cell, share } of region) {
      ctx.globalAlpha = (0.25 + 0.6 * share) * breath;
      square(ctx, ...cell, 0.7);
    }

    for (const line of lines) {
      ctx.fillStyle = colors.blue;
      ctx.globalAlpha = 1;
      for (const [c, r] of line) square(ctx, c, r, 0.45);
      if (!still) {
        ctx.fillStyle = colors.ink;
        const head = Math.floor(time / 90) % (line.length + 12);
        if (head < line.length) square(ctx, ...line[head], 1);
      }
    }

    // The corners of a frame: this is what the big Earth shows.
    if (facing) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.ink;
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) for (const [dx, dy] of [[4, 4], [3, 4], [4, 3]]) square(ctx, facing[0] + x * dx, facing[1] + y * dy, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(time) {
    raf = requestAnimationFrame(frame);
    if (time - last < FRAME) return;
    last = time;
    draw(time);
  }

  // Runs the loop only when it can be seen and motion is welcome; otherwise paints once.
  function update() {
    cancelAnimationFrame(raf);
    raf = 0;
    draw(performance.now());
    if (visible && !document.hidden && !reduced.matches) raf = requestAnimationFrame(frame);
  }

  function theme() {
    const style = getComputedStyle(canvas);
    const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
    const ink = read("--ink", "#14121f");
    colors = {
      ink,
      soft: read("--soft", ink),
      blue: read("--blue", "#4c82ff"),
    };
    if (width) paintLand();
    update();
  }

  function text() {
    canvas.setAttribute("aria-label", t("map.alt"));
    hint.textContent = t("map.turn");
    if (label) label.textContent = t("map.you");
    placeLabel();
  }

  // Long labels are pushed back inside the map, so a phone does not scroll sideways.
  function placeLabel() {
    if (!label) return;
    const { offsetLeft: left, offsetWidth: size } = label;
    const shift = Math.max(-left, Math.min(0, root.clientWidth - left - size));
    label.style.translate = `${shift}px 0`;
  }

  const resize = new ResizeObserver(([entry]) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    width = Math.round(entry.contentRect.width * dpr);
    height = Math.round((width * rows) / cols);
    canvas.width = width;
    canvas.height = height;
    if (width) paintLand();
    placeLabel();
    update();
  });
  const onScreen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });

  function send(lon, lat) {
    aim = { place: [lon, lat], time: performance.now() };
    steer(lon, lat);
  }
  canvas.addEventListener("click", (event) => {
    if (!steer) return;
    const box = canvas.getBoundingClientRect();
    send(...unproject((event.clientX - box.x) / box.width, (event.clientY - box.y) / box.height, data.grid));
  });
  canvas.addEventListener("keydown", (event) => {
    const way = ARROWS[event.key];
    if (!steer || !way || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    // Quick presses add up, although it is still on its way.
    const [lon, lat] = aim && performance.now() - aim.time < 1500 ? aim.place : (facing?.place ?? you ?? [0, 0]);
    send(((lon + way[0] * STEP + 540) % 360) - 180, Math.min(83, Math.max(-83, lat + way[1] * STEP)));
  });

  addEventListener("pw:theme", theme);
  addEventListener("pw:locale", text);
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
  text();
  theme();
  resize.observe(canvas);
  onScreen.observe(canvas);

  return {
    root,
    canvas,
    /** From the region to the nearest nodes, in degrees; null when the time zone says nothing. */
    ways: you && { from: you, to: targets },
    /** Where a point of the unit globe is on the map; height: above the ground, in radii of the Earth. */
    spot([x, y, z], height) {
      const { north, south } = data.grid;
      const across = Math.atan2(x, z) / (2 * Math.PI) + 0.5;
      const down = (north - (Math.asin(y) * 180) / Math.PI) / (north - south);
      const { clientWidth, clientHeight } = canvas;
      return { x: across * clientWidth, y: (down - height * 0.6) * clientHeight, front: true, facing: 1 };
    },
    /** From now on a press or an arrow key turns the big Earth. */
    setSteer(turnTo) {
      steer = turnTo;
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "application");
      canvas.setAttribute("aria-describedby", hint.id);
      canvas.style.cursor = "crosshair";
      root.after(hint);
    },
    /** The big Earth shows this place in its middle now. */
    setFacing(lon, lat) {
      const cell = project(lon, lat, data.grid);
      const same = facing && cell[0] === facing[0] && cell[1] === facing[1];
      facing = Object.assign(cell, { place: [lon, lat] });
      if (!same && !raf && visible) draw(performance.now());
    },
    stats: { nodes: data.nodes, places: data.places.length, day: data.day },
    destroy() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      onScreen.disconnect();
      removeEventListener("pw:theme", theme);
      removeEventListener("pw:locale", text);
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", update);
      root.remove();
      hint.remove();
    },
  };
}
