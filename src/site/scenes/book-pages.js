/** What is printed in and on the sketchbook, painted to canvases for scenes/book.js. */

import { PAGE_H, PAGE_W } from './paper.js';
import { drawWire } from '../ui/cover-print.js';

const PX = 1400; // pixels per page height
const INK = '#fdf1ee'; // on the cover

function sheet(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  return { c, g };
}

/**
 * One picture run across a spread. `gutter` is where across the picture the fold falls
 * (0 to 1): each of these is part drawing, part building, and the fold is the seam.
 *
 * @param {HTMLImageElement} img
 * @param {number} gutter
 * @returns {[HTMLCanvasElement, HTMLCanvasElement]}  left and right page
 */
export function paintSpread(img, gutter) {
  const w = PAGE_W * PX;
  const h = PAGE_H * PX;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  // The widest crop, in the spread's proportions, that is centred on the fold.
  const half = Math.min(Math.min(gutter, 1 - gutter) * iw, (ih * PAGE_W) / PAGE_H);
  const sh = (half * PAGE_H) / PAGE_W;
  const sy = (ih - sh) / 2;
  return /** @type {any} */ (
    [0, 1].map((right) => {
      const { c, g } = sheet(w, h);
      g.drawImage(img, gutter * iw - (right ? 0 : half), sy, half, sh, 0, 0, c.width, c.height);
      // Paper rolling down into the fold.
      const s = g.createLinearGradient(right ? 0 : c.width, 0, right ? c.width : 0, 0);
      s.addColorStop(0, 'rgba(24, 18, 20, .5)');
      s.addColorStop(0.025, 'rgba(24, 18, 20, .24)');
      s.addColorStop(0.08, 'rgba(24, 18, 20, .08)');
      s.addColorStop(0.2, 'rgba(24, 18, 20, 0)');
      g.fillStyle = s;
      g.fillRect(0, 0, c.width, c.height);
      return c;
    })
  );
}

/** Where the house sits on the cover, as fractions of it. */
const COVER_ART = { x: 0.52, y: 0.6, w: 0.78, h: 0.56 };

/** The house's box on a cover of the given proportions, as fractions of the cover. */
export function coverArtBox(wire, aspect) {
  const k = Math.min((COVER_ART.w * aspect) / wire.w, COVER_ART.h / wire.h);
  return { x: COVER_ART.x, y: COVER_ART.y, w: (wire.w * k) / aspect, h: wire.h * k };
}

/** @param {any} wire  the projected house (ui/cover-print.js), or null if it never loaded */
export function paintCover(wire, aspect) {
  const { c, g } = sheet(PX * aspect, PX);
  const W = c.width;
  const H = c.height;
  const m = W * 0.1;
  g.fillStyle = g.strokeStyle = INK;
  g.textBaseline = 'alphabetic';
  const size = W * 0.092;
  g.letterSpacing = `${(-0.01 * size).toFixed(1)}px`;
  g.font = `300 ${size}px Inter, sans-serif`;
  g.fillText('FROM DRAWING', m, H * 0.075 + size * 0.75);
  g.font = `700 ${size}px Inter, sans-serif`;
  g.fillText('TO DELIVERY', m, H * 0.075 + size * 1.8);
  g.font = `600 ${W * 0.026}px Inter, sans-serif`;
  g.letterSpacing = `${(W * 0.026 * 0.3).toFixed(1)}px`;
  g.fillText('VINCI', m, H * 0.945);
  if (wire) {
    const b = coverArtBox(wire, aspect);
    drawWire(g, wire, b.x * W, b.y * H, b.w * W);
  }
  // The hinge pressed into the cloth beside the spine.
  const s = g.createLinearGradient(W * 0.03, 0, W * 0.052, 0);
  s.addColorStop(0, 'rgba(40, 0, 8, 0)');
  s.addColorStop(0.45, 'rgba(40, 0, 8, .4)');
  s.addColorStop(0.75, 'rgba(255, 190, 190, .16)');
  s.addColorStop(1, 'rgba(255, 190, 190, 0)');
  g.fillStyle = s;
  g.fillRect(0, 0, W * 0.06, H);
  return c;
}
