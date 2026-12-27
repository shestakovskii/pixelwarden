// A still picture of the warden for browsers without WebGL: the same cubes seen from the front.
const BOTTOM = -52;
const WIDTH = 71;
const SUN = [-0.72, 0.5, 0.52].map((value) => value / Math.hypot(0.72, 0.5, 0.52));

export function createFlat(canvas) {
  const context = canvas.getContext("2d");
  let cubes = [];
  let palette;
  let size = [1, 1];

  function paint() {
    if (!palette) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const [width, height] = size.map((value) => Math.max(1, Math.round(value * ratio)));
    canvas.width = width;
    canvas.height = height;
    const nearest = new Map();
    let top = 0;
    for (const cube of cubes) {
      const key = `${cube.x}:${cube.y}`;
      if (!(nearest.get(key)?.z > cube.z)) nearest.set(key, cube);
      top = Math.max(top, cube.y + 4);
    }
    const step = Math.max(1, Math.floor(Math.min(width / WIDTH, height / (top - BOTTOM))));
    const middle = Math.round(width / 2);
    const zero = Math.round((height + (top + BOTTOM) * step) / 2);
    for (const cube of nearest.values()) {
      const facing = cube.normal.reduce((sum, value, i) => sum + value * SUN[i], 0);
      const light = cube.kind ? 1 : Math.min(Math.max((facing + 0.5) / 1.5, 0), 1) * (0.5 + cube.open / 2);
      const strength = cube.kind ? 1 : 0.55 + light * 0.5;
      const from = palette.shadow[cube.tone];
      const to = palette.lit[cube.tone];
      const rgb = from.map((value, i) => Math.min(255, (value + (to[i] - value) * light) * strength * 255));
      context.fillStyle = `rgb(${rgb.map(Math.round).join(" ")})`;
      context.fillRect(middle + (cube.x - 0.5) * step, zero - (cube.y + 0.5) * step, step - (step > 3), step - (step > 3));
    }
  }

  return {
    setCubes(list) {
      cubes = list;
      paint();
    },
    setPalette(next) {
      palette = next;
      paint();
    },
    resize(width, height) {
      size = [width, height];
      paint();
    },
    headArea: () => ({ x: 0.5, y: 0.35, radius: 0.25 }),
    draw() {},
    destroy() {},
  };
}
