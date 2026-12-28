// Whether the page may move. The system decides until the visitor presses the button in the header.
// Speaks like a matchMedia result: `matches` is true when movement is not wanted, "change" tells about a switch.
const KEY = "pixelwarden.motion";
const system = matchMedia("(prefers-reduced-motion: reduce)");

class Motion extends EventTarget {
  #choice = null;

  constructor() {
    super();
    try {
      this.#choice = localStorage.getItem(KEY);
    } catch {
      // No storage: the system decides.
    }
    system.addEventListener("change", () => this.#tell());
    this.#mark();
  }

  get matches() {
    return this.#choice === "on" ? false : this.#choice === "off" ? true : system.matches;
  }

  toggle() {
    this.#choice = this.matches ? "on" : "off";
    try {
      localStorage.setItem(KEY, this.#choice);
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
    this.#tell();
  }

  #mark() {
    document.documentElement.dataset.motion = this.matches ? "off" : "on";
  }

  #tell() {
    this.#mark();
    this.dispatchEvent(new Event("change"));
  }
}

export const still = new Motion();
