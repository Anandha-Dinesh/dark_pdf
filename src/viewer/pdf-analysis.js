// A small rendered sample also works for compressed streams and scanned pages.
// Check the edges separately so a large photo on white paper doesn't decide alone.
const sample = document.createElement("canvas");
sample.width = sample.height = 48;
const context = sample.getContext("2d", { willReadFrequently: true });

export function hasDarkPaper(canvas) {
  context.drawImage(canvas, 0, 0, 48, 48);
  const { data } = context.getImageData(0, 0, 48, 48);
  let dark = 0;
  let edge = 0;
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) {
      const i = (y * 48 + x) * 4;
      if (.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2] < 100) {
        dark++;
        if (x < 4 || y < 4 || x >= 44 || y >= 44) edge++;
      }
    }
  }
  return dark > .55 * 48 * 48 && edge > .5 * (48 * 48 - 40 * 40);
}

export function applyTone(element, mode) {
  const dark = element.dataset.paper === "dark";
  element.dataset.tone = mode === "auto" ? (dark ? "original" : "invert") :
    mode === "dark" ? "invert" : mode;
}

export function preparePage(element, canvas, mode) {
  if (!element.dataset.paper) {
    element.dataset.paper = hasDarkPaper(canvas) ? "dark" : "light";
  }
  applyTone(element, mode);
}
