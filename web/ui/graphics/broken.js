// The shields of page 06: each square of the logo that is missing stands for about 5 million dollars, and lies beside it.
// One that was not counted in dollars has none missing: it is only drawn as an outline, with the coin that was made.
const SVG = "http://www.w3.org/2000/svg";
const SPREAD = 0.62; // how far they have flown, of their way from where it broke
const HIT = { x: 27, y: 5 }; // where it broke, in squares of the logo
// A single one would be lost on the page: it leaves a hole one can see, and small squares lead from there to it.
const ALONE = { from: { x: 25, y: 10 }, to: { x: 33, y: 5 }, steps: [0.25, 0.42, 0.59, 0.76] };

function cellsOf(logo) {
  const cells = [];
  for (const path of logo.querySelectorAll("path")) {
    let [x, y] = [0, 0];
    for (const [, big, dx, dy, wide] of path.getAttribute("d").matchAll(/([Mm])(-?\d+) ?(-?\d+)h(\d+)/g)) {
      [x, y] = big === "M" ? [Number(dx), Number(dy)] : [x + Number(dx), y + Number(dy)];
      for (let i = 0; i < Number(wide); i++) cells.push({ x: x + i, y });
    }
  }
  return cells;
}
/** The same for the same square, so the picture never changes. */
const chance = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
const square = (x, y, size) => `M${x.toFixed(2)} ${y.toFixed(2)}h${size}v${size}h-${size}z`;

function shape(d, fill, more = {}) {
  const path = document.createElementNS(SVG, "path");
  for (const [name, value] of Object.entries({ d, fill, ...more })) path.setAttribute(name, value);
  return path;
}

export function drawBroken(svg, logo = document.getElementById("shield")) {
  const lost = Number(svg.dataset.lost);
  const cells = cellsOf(logo)
    .map((cell) => ({ ...cell, far: lost === 1 ? Math.hypot(cell.x - ALONE.from.x, cell.y - ALONE.from.y) : Math.hypot(cell.x - HIT.x, cell.y - HIT.y) + chance(cell.x, cell.y) * 7 }))
    .sort((a, b) => a.far - b.far);
  svg.setAttribute("viewBox", "-6 0 46 33");
  const left = cells.slice(lost);
  const parts = lost
    ? [["var(--rim)", ({ x }) => x < 16], ["var(--blue)", ({ x }) => x >= 16]].map(([fill, isHere]) => shape(left.filter(isHere).map(({ x, y }) => square(x, y, 1)).join(""), fill))
    : [shape(cells.map(({ x, y }) => square(x + 0.3, y + 0.3, 0.4)).join(""), "var(--rim)")];
  if (lost === 1) {
    const { from, to, steps } = ALONE;
    const way = steps.map((share) => square(from.x + (to.x - from.x) * share + 0.25, from.y + (to.y - from.y) * share + 0.25, 0.5));
    parts.push(shape([...way, square(to.x, to.y, 1)].join(""), "var(--danger)"));
    svg.replaceChildren(...parts);
    return;
  }
  const away = cells.slice(0, lost).map(({ x, y }, i) => {
    const way = SPREAD * (0.4 + chance(y, x)) * (1 - i / cells.length);
    return square(x + 0.2 + (x - 8) * way * 0.7, y + 0.2 + (y - 12) * way * 0.5 + way * 3, 0.62);
  });
  if (away.length) parts.push(shape(away.join(""), "var(--danger)"));
  svg.replaceChildren(...parts);
  if (lost) return;
  const coin = document.createElementNS(SVG, "use");
  for (const [name, value] of Object.entries({ href: "#p-coin-p", x: 9, y: 9, width: 14, height: 14 })) coin.setAttribute(name, value);
  svg.append(coin);
}
