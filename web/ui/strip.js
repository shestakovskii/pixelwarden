// The black strip with the links lies over his layer, also while that layer is above the words.
/** Cuts the layer off where the strip begins. Gives back floor(): the lowest line of the window that is still his. */
export function keepAbove(strip, layer) {
  const page = document.documentElement;
  let floor = innerHeight;
  function measure() {
    const { top, bottom } = strip.getBoundingClientRect();
    // While a dialog is open the strip steps back with the other words, and he is there to be dressed.
    const shown = Math.round(bottom) > 0 && top < innerHeight && !page.classList.contains("is-profile");
    floor = shown ? Math.max(Math.round(top), 0) : innerHeight;
    const cut = shown ? `inset(0 0 ${innerHeight - floor}px 0)` : "";
    if (layer.style.clipPath !== cut) layer.style.clipPath = cut;
  }
  addEventListener("scroll", measure, { passive: true });
  addEventListener("resize", measure);
  const sizes = new ResizeObserver(measure);
  for (const node of [strip, document.body]) sizes.observe(node); // a page that grows above it moves the strip without a scroll
  new MutationObserver(measure).observe(page, { attributeFilter: ["class"] });
  measure();
  return () => floor;
}
