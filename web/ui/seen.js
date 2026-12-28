// Pictures are painted when somebody can see them. There are more than a hundred of them, most in closed windows, and a new
// theme or light changes them all: painted at once they would stop the page for a third of a second.
const waiting = new WeakMap(); // canvas: how to paint it
const inSight = new WeakSet();

const watcher = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) {
      inSight.delete(target);
      continue;
    }
    inSight.add(target);
    waiting.get(target)?.();
    waiting.delete(target);
  }
}, { rootMargin: "120px" });

/** paint() runs now if the canvas is in sight, or as soon as it is. Of several calls only the last one counts. */
export function paintWhenSeen(canvas, paint) {
  if (inSight.has(canvas)) return paint();
  waiting.set(canvas, paint);
  watcher.observe(canvas); // once more is no harm
}
