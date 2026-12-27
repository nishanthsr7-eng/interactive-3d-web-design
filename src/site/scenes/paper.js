/**
 * How the book's paper lies and moves: pure numbers, no three.js.
 *
 * A page is a strip of fixed length running out from the spine. Its shape is the angle
 * of the paper at each point along that length, added up — so however it bends, it never
 * stretches, which is most of what makes paper look like paper.
 */

export const PAGE_W = 0.72;
export const PAGE_H = 1;
export const COLS = 34;
export const ROWS = 8;
const STEP = PAGE_W / COLS;

/* An open page dives into the spine, swells just beyond it, then runs out flat. */
const DIVE = 0.05;
const SWELL = 0.02;
const SWELL_AT = 0.15;

/** Height of a resting page at `x` from the spine, on a stack `h` tall. `open` 0 -> 1. */
function restHeight(x, h, open) {
  const dive = 1 - open * Math.exp(-x / DIVE);
  const k = x / SWELL_AT;
  return h * dive + open * SWELL * k * Math.exp(1 - k);
}

/**
 * Writes one page's vertices, row by row from its top edge.
 *
 * @param {Float32Array} pos
 * @param {Float32Array} nor
 * @param {number} t      0 lying on the right, 1 lying on the left
 * @param {number} right  height of the stack under it on the right
 * @param {number} left   and on the left
 * @param {number} open   how open the book is, 0 -> 1
 */
export function layPage(pos, nor, t, right, left, open) {
  const flying = Math.sin(Math.PI * t);
  const y0 = restHeight(0, right + (left - right) * t, open);
  let i = 0;
  for (let r = 0; r <= ROWS; r++) {
    const v = r / ROWS;
    // Tucked a hair past the fold, so no light shows between facing pages.
    let x = 0.002 * (2 * t - 1);
    let y = y0;
    for (let c = 0; c <= COLS; c++) {
      const s = c / COLS;
      const at = c * STEP;
      // The slopes of the two resting shapes, and the turn between them.
      const a = slope(at, right, open);
      const b = Math.PI - slope(at, left, open);
      // A hand lifts the outer, lower corner first; coming down, air holds it back.
      const lead = 0.3 * s * (0.55 + 0.45 * v) * Math.sin(2 * Math.PI * t);
      const w = Math.min(1, Math.max(0, t + lead * flying));
      const angle = a + (b - a) * w;
      if (c) {
        x += Math.cos(angle) * STEP;
        y += Math.sin(angle) * STEP;
      }
      pos[i] = x;
      pos[i + 1] = y;
      pos[i + 2] = (v - 0.5) * PAGE_H;
      nor[i] = -Math.sin(angle);
      nor[i + 1] = Math.cos(angle);
      nor[i + 2] = 0;
      i += 3;
    }
  }
}

function slope(x, h, open) {
  const e = STEP / 2;
  const from = Math.max(0, x - e);
  return Math.atan2(restHeight(x + e, h, open) - restHeight(from, h, open), x + e - from);
}
