// The black strip with the links lies over his layer, also while that layer is above the words.
/** Cuts the layer off where the strip begins. Gives back floor(): the lowest line of the window that is still his. */
export function keepAbove(strip, layer) {
  let floor = innerHeight;
  function measure() {
    const { top, bottom } = strip.getBoundingClientRect();
    floor = bottom > 0 && top < innerHeight ? Math.max(Math.round(top), 0) : innerHeight;
    const cut = floor < innerHeight ? `inset(0 0 ${innerHeight - floor}px 0)` : "";
    if (layer.style.clipPath !== cut) layer.style.clipPath = cut;
  }
  addEventListener("scroll", measure, { passive: true });
  addEventListener("resize", measure);
  new ResizeObserver(measure).observe(strip);
  measure();
  return () => floor;
}
