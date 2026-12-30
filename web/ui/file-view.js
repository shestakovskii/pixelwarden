// "Is this the code I reviewed?": a file from the visitor's disk, fingerprinted in the browser.
import { fingerprint } from "../../src/wasm-file.js";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";

/** onChange(): another file was chosen, or none. */
export function createFileView({ onChange }) {
  const zone = $("own-file");
  const input = zone.querySelector("input");
  const answer = $("own-file-answer");
  const clear = $("own-file-clear");
  let state = { name: "", hash: null, bytes: null, error: null };
  let latest = 0;

  function render() {
    zone.classList.toggle("is-filled", Boolean(state.hash));
    clear.hidden = !state.hash;
    answer.className = state.error ? "error" : "note";
    if (state.error) return answer.replaceChildren(t(state.error));
    if (!state.hash) return answer.replaceChildren();
    answer.replaceChildren(element("b", state.name), element("code", state.hash));
  }
  function show(next) {
    state = { name: "", hash: null, bytes: null, error: null, ...next };
    render();
    onChange();
  }

  async function read(file) {
    const mine = ++latest;
    let next;
    try {
      next = { name: file.name, hash: await fingerprint(file), bytes: new Uint8Array(await file.arrayBuffer()) };
    } catch (error) {
      next = { error: error.code === "large" ? "file.large" : error.code === "notWasm" ? "file.notWasm" : "file.failed" };
    }
    if (mine === latest) show(next);
  }

  input.addEventListener("change", () => {
    if (input.files[0]) read(input.files[0]);
    input.value = ""; // the same file can be chosen again after it was built anew
  });
  function remove() {
    latest++;
    show({});
  }
  clear.addEventListener("click", () => {
    remove();
    input.focus();
  });

  // The whole chapter takes the file. Anywhere else a dropped file must not replace the page.
  const chapter = zone.closest("section");
  const carriesFile = (event) => event.dataTransfer?.types.includes("Files");
  addEventListener("dragover", (event) => {
    if (!carriesFile(event)) return;
    event.preventDefault();
    const over = chapter.contains(event.target);
    event.dataTransfer.dropEffect = over ? "copy" : "none";
    zone.classList.toggle("is-over", over);
    // The browser sends no pointermove while a file is carried: without this the warden and the backdrop stand still.
    const { clientX, clientY } = event;
    event.target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX, clientY }));
  });
  addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) zone.classList.remove("is-over");
  });
  addEventListener("drop", (event) => {
    if (!carriesFile(event)) return;
    event.preventDefault();
    zone.classList.remove("is-over");
    if (chapter.contains(event.target) && event.dataTransfer.files[0]) read(event.dataTransfer.files[0]);
  });
  addEventListener("pw:locale", render);

  return {
    get hash() {
      return state.hash;
    },
    get bytes() {
      return state.bytes;
    },
    read,
    remove,
  };
}
