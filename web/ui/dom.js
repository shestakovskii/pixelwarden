export const $ = (id) => document.getElementById(id);

export function element(tag, text = "", attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

/** An element whose text comes from the language files: applyI18n fills it in. */
export function labelled(key, attributes = {}, tag = "span") {
  return element(tag, "", { "data-i18n": key, ...attributes });
}

export function button(key, onClick, attributes = {}) {
  const node = labelled(key, { type: "button", ...attributes }, "button");
  node.addEventListener("click", onClick);
  return node;
}

/** The label is a span inside it: the metal rim lives next to it. */
export function metalButton(key, onClick, attributes = {}) {
  const node = element("button", "", { type: "button", class: "metal", ...attributes });
  node.append(labelled(key));
  node.addEventListener("click", onClick);
  return node;
}

/** A canvas that is not on the page. Older Safari has no OffscreenCanvas. */
export function drawing(width, height) {
  if (globalThis.OffscreenCanvas) return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement("canvas"), { width, height });
}

/** A flag as it is: stars and stripes made of squares would run together at this size. */
export const flagOf = (url) => element("img", "", { class: "flag", src: url, alt: "", width: 24, height: 18, loading: "lazy" });

/** Is some of it in the window? The clip of a page that is being turned does not count. */
export function inWindow(node) {
  const { width, height, left, right, top, bottom } = node.getBoundingClientRect();
  return width > 0 && height > 0 && bottom > 0 && top < innerHeight && right > 0 && left < innerWidth;
}

/** Enough of a contract address to tell it from another. */
export const short = (id) => `${id.slice(0, 6)}…${id.slice(-6)}`;

/** A picture made of squares, in the colour of the text around it. */
export function pixels(path, size = 9) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(svg.namespaceURI, "path");
  shape.setAttribute("fill", "currentColor");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}
