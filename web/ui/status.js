// A status in two parts: what it is about and how it stands. The sign says the same as the colour.
import { element, pixels } from "./dom.js";

const SIGNS = {
  ok: "M7 1h1v2H7zM6 3h1v1H6zM5 4h1v1H5zM4 5h1v1H4zM3 6h1v1H3zM2 5h1v1H2zM1 4h1v1H1z",
  bad: "M1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM7 7h1v1H7zM7 1h1v1H7zM6 2h1v1H6zM5 3h1v1H5zM3 5h1v1H3zM2 6h1v1H2zM1 7h1v1H1z",
  held: "M1 1h7v4H1zM2 5h5v1H2zM3 6h3v1H3zM4 7h1v1H4z", // a shield: refused, so nothing was lost
  info: "M4 1h1v1H4zM3 3h2v1H3zM4 4h1v3H4zM3 7h3v1H3z",
  live: "M3 2h3v1h1v3H6v1H3V6H2V3h1z",
};

/** kind: "ok", "bad", "held", "info" or "live". */
export function statusIcon(kind) {
  const holder = element("span", "", { class: "sign" });
  holder.append(pixels(SIGNS[kind]));
  return holder;
}

/** label may be empty: then the status is a single word. */
export function status(kind, label, value) {
  const node = element("span", "", { class: `status ${kind}` });
  node.append(statusIcon(kind));
  if (label) node.append(element("span", label), " ");
  node.append(element("b", value));
  return node;
}

export function statusRow(statuses) {
  const row = element("p", "", { class: "statuses" });
  row.append(...statuses);
  return row;
}
