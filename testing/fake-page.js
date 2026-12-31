// As much of a page as the parts of ours need, for the tests.
class Node extends EventTarget {
  children = [];
  hidden = false;
  textContent = "";
  dataset = {};
  classes = new Set();
  classList = { toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)) };
  #attributes = {};
  style = { setProperty() {} };
  value = "";
  /** The fields of a form, each there as soon as somebody asks for it. */
  elements = new Proxy({}, { get: (fields, name) => (fields[name] ??= new Node()) });
  setAttribute = (name, value) => (this.#attributes[name] = value);
  getAttribute = (name) => this.#attributes[name] ?? null;
  removeAttribute = (name) => delete this.#attributes[name];
  append = (...nodes) => this.children.push(...nodes);
  /** Every text in it, as somebody reads it. */
  get words() {
    return [this.textContent, ...this.children.map((one) => one.words ?? one)].filter(Boolean).join(" ");
  }
  get innerHTML() {
    return this.words;
  }
  get childNodes() {
    return this.children;
  }
  replaceChildren = (...nodes) => (this.children = nodes);
  contains = () => false;
  querySelector = () => null;
  querySelectorAll = () => [];
  getBoundingClientRect = () => ({ width: 10, height: 10, left: 0, right: 10, top: 0, bottom: 10 });
  focus() {}
  click = () => this.dispatchEvent(new Event("click"));
}

/** Runs work() with a page around it, and takes the page away again. */
export async function onPage(work) {
  const named = new Map();
  const getElementById = (id) => named.get(id) ?? named.set(id, new Node()).get(id);
  const create = { createElement: () => new Node(), createElementNS: () => new Node(), getElementById, querySelectorAll: () => [] };
  const page = Object.assign(new EventTarget(), { body: new Node(), hidden: false, ...create });
  const globals = { document: page, window: new EventTarget(), innerWidth: 1000, innerHeight: 800 };
  Object.assign(globalThis, globals);
  try {
    return await work(page);
  } finally {
    for (const name of Object.keys(globals)) delete globalThis[name];
  }
}
