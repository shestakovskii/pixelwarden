// As much of a page as the parts of ours need, for the tests.
class Node extends EventTarget {
  children = [];
  hidden = false;
  textContent = "";
  dataset = {};
  classes = new Set();
  classList = { toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)) };
  #attributes = {};
  setAttribute = (name, value) => (this.#attributes[name] = value);
  getAttribute = (name) => this.#attributes[name] ?? null;
  removeAttribute = (name) => delete this.#attributes[name];
  append = (...nodes) => this.children.push(...nodes);
  replaceChildren = (...nodes) => (this.children = nodes);
  contains = () => false;
  querySelectorAll = () => [];
  getBoundingClientRect = () => ({ width: 10, height: 10, left: 0, right: 10, top: 0, bottom: 10 });
  focus() {}
  click = () => this.dispatchEvent(new Event("click"));
}

/** Runs work() with a page around it, and takes the page away again. */
export async function onPage(work) {
  const page = Object.assign(new EventTarget(), { body: new Node(), hidden: false, createElement: () => new Node() });
  const globals = { document: page, window: new EventTarget(), innerWidth: 1000, innerHeight: 800 };
  Object.assign(globalThis, globals);
  try {
    return await work(page);
  } finally {
    for (const name of Object.keys(globals)) delete globalThis[name];
  }
}
