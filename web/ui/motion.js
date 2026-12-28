// Whether the page may move. It does until the visitor presses the button in the header.
// Speaks like a matchMedia result: `matches` is true when movement is not wanted, "change" tells about a switch.
const KEY = "pixelwarden.motion";

/** A page turns in this time, and the warden changes together with it. In milliseconds. */
export const LEAVE = 240;
export const COME = 480;
export const TURN = LEAVE + COME;

class Motion extends EventTarget {
  #choice = null;

  constructor() {
    super();
    try {
      this.#choice = localStorage.getItem(KEY);
    } catch {
      // No storage: it moves.
    }
    this.#mark();
  }

  get matches() {
    return this.#choice === "off";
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
