// What the flowers behind the page and the garden at its end have in common: a grey picture drawn as letters.
export const LETTERS = " .,:;-~+=*<>xo%&#@";

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

/** A context for one triangle over the whole canvas, or null. */
export const openGl = (canvas) => canvas.getContext("webgl2", { alpha: true, antialias: false, powerPreference: "low-power" });

function drawLetters(cell) {
  const canvas = document.createElement("canvas");
  canvas.width = cell[0] * LETTERS.length;
  canvas.height = cell[1];
  const context = canvas.getContext("2d");
  context.font = `700 ${Math.round(cell[1] * 0.92)}px "JetBrains Mono Variable", Consolas, monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#fff";
  [...LETTERS].forEach((letter, i) => context.fillText(letter, (i + 0.5) * cell[0], cell[1] * 0.54));
  return canvas;
}

export async function loadPicture(url) {
  const picture = new Image();
  picture.src = url;
  await Promise.all([picture.decode(), document.fonts.load('700 12px "JetBrains Mono Variable"')]);
  return picture;
}

/** Links the program with the picture in unit 0 (uPicture) and room for the letters in unit 1 (uLetters). Gives back its uniforms by name. */
export function setUpGl(gl, fragment, picture) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program) || "the picture did not link");
  }
  gl.useProgram(program);
  const at = new Proxy({}, { get: (known, name) => (known[name] ??= gl.getUniformLocation(program, name)) });
  for (const unit of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, unit ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
    for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, unit ? gl.NEAREST : gl.LINEAR);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.uniform1i(at.uPicture, 0);
  gl.uniform1i(at.uLetters, 1);
  gl.uniform1f(at.uCount, LETTERS.length);
  return at;
}

/** Gives the canvas this size in CSS pixels and the letters theirs. Gives back how many real pixels one of them has. */
export function resizeGl(gl, at, [width, height], letter) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const cell = letter.map((side) => Math.round(side * ratio));
  Object.assign(gl.canvas, { width: Math.round(width * ratio), height: Math.round(height * ratio) });
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.uniform2f(at.uSize, gl.canvas.width, gl.canvas.height);
  gl.uniform2f(at.uCell, ...cell);
  gl.uniform1f(at.uScale, ratio);
  gl.activeTexture(gl.TEXTURE1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawLetters(cell));
  return ratio;
}

export function readColor(name) {
  const context = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }); // or the graphics card has to be asked
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

export function drawGl(gl) {
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
