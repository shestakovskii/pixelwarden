// The first page behind him: the shield of the logo in large squares, on one axis with his head.
// The squares of its edge are bright, white at the left and his colour at the right as on him; inside they get smaller.
import { $ } from "./dom.js";

const SIDE = 32; // squares of the logo
const DEEP = 6; // squares from the edge until nothing is left inside

/** The outline of the logo: in each row all from its first square to its last. */
function shieldOf(logo) {
  const rows = Array.from({ length: SIDE }, () => [SIDE, -1]);
  for (const path of logo.querySelectorAll("path")) {
    let [x, y] = [0, 0];
    for (const [, big, dx, dy, wide] of path.getAttribute("d").matchAll(/([Mm])(-?\d+) ?(-?\d+)h(\d+)/g)) {
      // After "z" the pen is back where this square began.
      [x, y] = big === "M" ? [Number(dx), Number(dy)] : [x + Number(dx), y + Number(dy)];
      rows[y][0] = Math.min(rows[y][0], x);
      rows[y][1] = Math.max(rows[y][1], x + Number(wide) - 1);
    }
  }
  return rows;
}

export function drawShield(host = $("hero-shield")) {
  const rows = shieldOf(document.querySelector(".logo svg"));
  const has = (x, y) => Boolean(rows[y]) && x >= rows[y][0] && x <= rows[y][1];
  const depth = (x, y) => {
    for (let far = 1; far <= DEEP; far++) {
      for (let i = -far; i <= far; i++) if (!has(x + i, y - far) || !has(x + i, y + far) || !has(x - far, y + i) || !has(x + far, y + i)) return far;
    }
    return DEEP + 1;
  };
  const parts = { left: "", right: "" };
  for (let y = 0; y < SIDE; y++) {
    for (let x = rows[y][0]; x <= rows[y][1]; x++) {
      const deep = depth(x, y);
      if (deep > DEEP) continue;
      const size = deep === 1 ? 0.8 : 0.5 * (1 - (deep - 1) / DEEP);
      const at = (value) => (value + (1 - size) / 2).toFixed(2);
      parts[x < SIDE / 2 ? "left" : "right"] += `M${at(x)} ${at(y)}h${size.toFixed(2)}v${size.toFixed(2)}h-${size.toFixed(2)}z`;
    }
  }
  host.innerHTML = Object.entries(parts).map(([side, d]) => `<path class="${side}" d="${d}"/>`).join("");
}
