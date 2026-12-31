// Whether the page may move. The system of the visitor says so, until the button in the header is pressed: then that counts.
// Speaks like a matchMedia result: `matches` is true when movement is not wanted, "change" tells about a switch.
const KEY = "pixelwarden.motion";
const system = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

/** A page turns in this time, and the warden changes together with it. In milliseconds. */
export const LEAVE = 170;
export const COME = 340;
export const TURN = LEAVE + COME;

/**
 * A row of frames that leaves the browser alone in between: on a fast screen a bare requestAnimationFrame would wake it
 * up to 240 times a second only to find that there is nothing to do yet.
 */
export function createPace() {
  let timer = 0;
  let frame = 0;
  const pace = {
    /** Is there a next one? */
    get waiting() {
      return Boolean(timer || frame);
    },
    /** step(time) comes with the first picture of the screen at least `ms` after `from`. */
    next(step, ms = 0, from = performance.now()) {
      pace.stop();
      const ask = () => {
        timer = 0;
        frame = requestAnimationFrame((time) => {
          frame = 0;
          step(time);
        });
      };
      const left = ms - (performance.now() - from);
      if (left > 1) timer = setTimeout(ask, left);
      else ask();
    },
    stop() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      timer = frame = 0;
    },
  };
  return pace;
}

class Motion extends EventTarget {
  #choice = null;

  constructor() {
    super();
    try {
      this.#choice = localStorage.getItem(KEY);
    } catch {
      // No storage: the system decides.
    }
    system?.addEventListener("change", () => this.#choice || this.#tell());
    this.#mark();
  }

  get matches() {
    return this.#choice ? this.#choice === "off" : Boolean(system?.matches);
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
