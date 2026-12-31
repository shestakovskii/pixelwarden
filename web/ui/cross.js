// One look of the page goes over into another: the browser lays a picture of the old page over the new one and takes it
// away again. Meanwhile it gives every press to the root of the page, so this hands them on to what is really there.
const root = document.documentElement;
let current = null;
let lost = false; // the hand came down on the picture

/** name: the attribute of the root that tells styles/colours.css which way this is. change(): makes the new look. */
export function cross(name, change) {
  root.dataset[name] = "";
  const own = (current = document.startViewTransition(change));
  own.name = name;
  own.ready.catch(() => {}); // another one has begun, or the window was hidden: the look is right all the same
  own.finished.finally(() => {
    if (current?.name !== name || current === own) delete root.dataset[name];
    if (current === own) current = null;
  });
  return own;
}

export const canCross = () => !document.hidden && Boolean(document.startViewTransition);

addEventListener("pointerdown", (event) => {
  lost = Boolean(current) && event.target === root;
  if (!lost) return;
  current.skipTransition();
  event.stopImmediatePropagation();
}, { capture: true });
addEventListener("click", (event) => {
  if (!lost || event.target !== root) return;
  lost = false;
  event.stopImmediatePropagation();
  const { clientX, clientY, detail } = event;
  document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY, detail, view: window }));
}, { capture: true });
