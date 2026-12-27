// The cursor is a native CSS cursor with our picture, so it never lags behind the hand.
// style.css decides who gets it: fine pointers, no forced colours, no reduced motion.

const ARROW = [
  "#.........",
  "##........",
  "#o#.......",
  "#oo#......",
  "#ooo#.....",
  "#oooo#....",
  "#ooooo#...",
  "#oooooo#..",
  "#ooo####..",
  "#o#oo#....",
  "##.#oo#...",
  "#...##....",
];
const HAND = [
  "...##.......",
  "..#oo#......",
  "..#oo#......",
  "..#oo###....",
  "..#oo#oo##..",
  "###oo#oo#o#.",
  "#o#oooooooo#",
  "#oooooooooo#",
  ".#ooooooooo#",
  ".#oooooooo#.",
  "..#ooooooo#.",
  "..#########.",
];
const PIXEL = 2;

function picture(rows, edge, fill, [x, y], fallback) {
  const squares = rows
    .flatMap((row, r) =>
      [...row].map((cell, c) =>
        cell === "." ? "" : `<path fill="${cell === "#" ? edge : fill}" d="M${c} ${r}h1v1h-1z"/>`,
      ),
    )
    .join("");
  const [w, h] = [rows[0].length, rows.length];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * PIXEL}" height="${h * PIXEL}" ` +
    `viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${squares}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x * PIXEL} ${y * PIXEL}, ${fallback}`;
}

export function startCursor() {
  const root = document.documentElement;
  const draw = () => {
    const style = getComputedStyle(root);
    const color = (name) => style.getPropertyValue(name).trim();
    root.style.setProperty("--cursor", picture(ARROW, color("--ink"), color("--brand-1"), [0, 0], "auto"));
    root.style.setProperty("--cursor-hand", picture(HAND, color("--ink"), color("--accent"), [3, 0], "pointer"));
  };
  draw();
  addEventListener("pw:theme", draw);
}
