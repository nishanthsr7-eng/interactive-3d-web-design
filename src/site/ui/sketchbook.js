/**
 * The sketchbook — a red cloth-bound book in a dark studio, where the hero house scrolls
 * out (see the `#sketchbook` trigger in main.js, which feeds update() its scroll position).
 *
 *   in       the hero house shrinks and flattens into the drawing on the cover, and the
 *            cover comes up around it in the dark.
 *   lights   the studio lights come on as the camera drops to a low three-quarter view.
 *   spreads  the cover swings over, the pages riffle after it, and three leaves turn. The
 *            camera takes a new angle on each spread.
 *   out      the lights go down before Trust.
 *
 * Scroll sets the camera and the light, but only *triggers* the pages: each turn then
 * plays out in its own time, so none is ever left standing half-turned.
 *
 * The book is scenes/book.js. Everything readable is HTML beside it (index.html), so it is
 * sharp, selectable and there for screen readers. Nothing is drawn while nothing moves.
 */

import { gsap, scrollTo, REDUCED_MOTION } from '../core/scroll.js';
import { createGovernor } from '../core/quality.js';
import { createBook, clamp01, lerp, smooth, span } from '../scenes/book.js';
import { coverArtBox, paintCover, paintSpread } from '../scenes/book-pages.js';

/* ── Content: the pictures, and where across each one the fold falls ───── */

const DIR = 'assets/sketchbook/';
const PLATES = [
  { img: 'project-1.jpeg', gutter: 0.472 },
  { img: 'project-2.jpeg', gutter: 0.591 },
  { img: 'project-3.jpeg', gutter: 0.42 },
  { img: 'project-4.jpeg', gutter: 0.5 },
];

/* ── Tuning ────────────────────────────────────────────────────────────── */

/* Where things happen, in viewport heights since the section's top met the bottom of
   the screen. The section slides in over the first one and is pinned from there. */
const T = {
  fold: [0.05, 1.05],
  book: [1, 1.25],
  lights: [1.25, 1.75],
  spreads: [2.5, 3.3, 4.1, 4.9],
  out: [5.7, 6.2],
  end: 6.3,
};

/* The camera: degrees round (az) and above (el) the book, distance, and what it looks at.
   It eases from each to the next as you scroll, and holds between equal ones. */
const MID = 0.369; // the middle of the closed cover
const SHOTS = [
  { at: 1.25, az: 0, el: 90, dist: 3.9, x: MID, z: 0 },
  { at: 2.0, az: -34, el: 27, dist: 3.5, x: MID - 0.02, z: 0.12 },
  { at: 2.3, az: -31, el: 28, dist: 3.5, x: MID - 0.02, z: 0.12 },
  { at: 2.65, az: -20, el: 48, dist: 4.1, x: 0.05, z: 0.1 },
  { at: 3.15, az: -9, el: 58, dist: 3.6, x: 0, z: 0.13 },
  { at: 3.8, az: 9, el: 54, dist: 3.55, x: 0, z: 0.13 },
  { at: 4.6, az: -6, el: 64, dist: 3.45, x: 0, z: 0.12 },
  { at: 5.4, az: 10, el: 52, dist: 3.6, x: 0, z: 0.14 },
  { at: 6.3, az: 15, el: 46, dist: 3.9, x: 0, z: 0.14 },
];

const COVER_S = 1.5;
const LEAF_S = 1.15;

/* Quality steps for slower GPUs. */
const SCALE = [1, 0.8, 0.65];

/* ── Pure timing (tested) ──────────────────────────────────────────────── */

/**
 * The spread showing at a scroll position: -1 with the book closed, else 0 to 3.
 * @param {number} at  viewport heights, as in T
 */
export function spreadAt(at) {
  let i = -1;
  while (i + 1 < T.spreads.length && at >= T.spreads[i + 1]) i++;
  return i;
}

/** The camera at a scroll position. */
export function shotAt(at) {
  let i = 0;
  while (i < SHOTS.length - 2 && at > SHOTS[i + 1].at) i++;
  const a = SHOTS[i];
  const b = SHOTS[i + 1];
  const k = smooth(span(at, a.at, b.at));
  const mix = (p) => lerp(a[p], b[p], k);
  return { az: mix('az'), el: mix('el'), dist: mix('dist'), x: mix('x'), z: mix('z') };
}

/* ── Controller ────────────────────────────────────────────────────────── */

export function initSketchbook() {
  const section = document.getElementById('sketchbook');
  const pin = /** @type {HTMLElement} */ (section?.querySelector('.sketchbook__pin'));
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('bkCanvas'));
  if (!section || !pin || !canvas) return null;
  const studio = /** @type {HTMLElement} */ (pin.querySelector('.bk-studio'));
  const captions = /** @type {HTMLElement[]} */ ([...pin.querySelectorAll('.bk-caption')]);

  const book = createBook(canvas, PLATES.length);
  const { cover, leaves } = book;

  /** @type {any} */
  let wire = null;
  /** @type {null | {vw: number, vh: number}} */
  let L = null;
  let lastY = 0;
  let at = 0;
  let spread = -1;
  let alpha = 0;
  let dirty = true;
  const touch = () => (dirty = true);
  const pointer = { x: 0, y: 0 };
  /** Where the camera is; it follows shotAt() with some weight. */
  const eye = shotAt(0);

  /* ── Pages ── */

  function turnTo(next) {
    if (next === spread) return;
    const opening = spread < 0;
    spread = next;
    const still = REDUCED_MOTION ? 0 : 1;
    const run = (o, to, duration, delay, ease) => {
      if (o.t === to && !gsap.isTweening(o)) return false;
      gsap.to(o, { t: to, duration, delay, ease, overwrite: true, onUpdate: touch });
      return true;
    };
    const first = book.riffle - 1; // the leaf whose back is the first spread's left page
    if (next < 0) {
      // Everything runs back, last leaf first, and the cover follows it down.
      let k = 0;
      for (let i = leaves.length - 1; i >= 0; i--)
        if (run(leaves[i], 0, 0.8 * still, 0.045 * k * still, 'power2.inOut')) k++;
      run(cover, 0, COVER_S * still, 0.3 * still, 'power2.inOut');
      return;
    }
    run(cover, 1, COVER_S * still, 0, 'power2.inOut');
    let k = 0;
    leaves.forEach((leaf, i) => {
      const to = i <= first + next ? 1 : 0;
      // Opening straight to a later spread, its leaves join the end of the riffle: started
      // any sooner they would pass through the ones still in the air.
      const riffling = opening && to === 1;
      const delay = riffling ? 0.42 + 0.06 * i : 0.08 * k;
      if (run(leaf, to, LEAF_S * still, delay * still, riffling ? 'power1.inOut' : 'sine.inOut'))
        k++;
    });
  }

  // Tabbing to the link in the last caption brings that spread up.
  for (const a of pin.querySelectorAll('a'))
    a.addEventListener('focus', () => {
      if (!L || spread === PLATES.length - 1 || !a.matches(':focus-visible')) return;
      const top = section.getBoundingClientRect().top + window.scrollY;
      scrollTo(top + (T.spreads[PLATES.length - 1] - 1 + 0.4) * L.vh);
    });

  if (!REDUCED_MOTION) {
    const ease = { duration: 1.1, ease: 'power3', onUpdate: touch };
    const toX = gsap.quickTo(pointer, 'x', ease);
    const toY = gsap.quickTo(pointer, 'y', ease);
    window.addEventListener('pointermove', (e) => {
      if (alpha <= 0) return;
      toX((e.clientX / window.innerWidth) * 2 - 1);
      toY((e.clientY / window.innerHeight) * 2 - 1);
    });
  }

  /* ── Drawing ── */

  const governor = createGovernor(SCALE.length, () => L && size());
  let drew = false;
  let warming = false;

  function frame(_time, deltaMs) {
    if (warming || !L) return;
    if (alpha <= 0) {
      drew = false;
      return;
    }
    // The camera has weight: it closes on its mark rather than being pinned to the wheel.
    const to = shotAt(at);
    const k = REDUCED_MOTION ? 1 : 1 - Math.exp(-Math.min(deltaMs, 50) / 130);
    for (const p in to) {
      const d = to[p] - eye[p];
      if (Math.abs(d) > 1e-4) {
        eye[p] += d * k;
        dirty = true;
      } else eye[p] = to[p];
    }
    if (dirty) {
      dirty = false;
      draw();
      // Only back-to-back frames say anything about speed.
      if (drew) governor.sample(deltaMs);
      drew = true;
    } else {
      if (!drew) governor.rest(deltaMs);
      drew = false;
    }
  }
  // Added after Lenis and GSAP's own tweens, so a frame draws that same frame's state.
  gsap.ticker.add(frame);

  function draw() {
    // The pointer moves the viewer's head a little, but never while the hero's drawing
    // is still landing on the cover.
    const free = smooth(span(at, 1.35, 1.9));
    book.lay();
    book.view({ ...eye, az: eye.az + pointer.x * 5 * free, el: eye.el - pointer.y * 3 * free });
    book.render();
  }

  /* ── Layout ── */

  function size() {
    book.resize(L.vw, L.vh, Math.min(window.devicePixelRatio || 1, 2) * SCALE[governor.level]);
    touch();
  }

  /** Size everything to the viewport. */
  function layout() {
    const vw = pin.clientWidth;
    const vh = pin.clientHeight;
    // Not rendered (the desktop gate has hidden the page): keep the last layout.
    if (!vw || !vh) return;
    const same = L && L.vw === vw && L.vh === vh;
    L = { vw, vh };
    section.style.height = `${Math.round(T.end * vh)}px`;
    if (!same) size();
    update(lastY);
  }

  /**
   * One scroll position, in px since the section's top met the bottom of the viewport.
   * Returns what the hero act should be doing.
   */
  function update(y) {
    lastY = y;
    if (!L) return { hero: true, fold: 0, env: 1, wire: 1, pinFade: 1 };
    at = y / L.vh;
    const out = smooth(span(at, T.out[0], T.out[1]));
    const lit = smooth(span(at, T.lights[0], T.lights[1])) * (1 - out);
    alpha = smooth(span(at, T.book[0], T.book[1])) * (1 - smooth(span(out, 0.55, 1)));

    canvas.style.opacity = alpha.toFixed(3);
    studio.style.opacity = lit.toFixed(3);
    // Fully lit, the studio hides the page's own backdrop, so that need not be drawn at all.
    document.documentElement.classList.toggle('is-studio', lit > 0.999);
    book.light(lerp(0.3, 1, lit));
    turnTo(spreadAt(at));
    // Caption 0 belongs to the closed book, then one to each spread.
    const now = at < 1.7 || at > 5.8 ? -1 : spread + 1;
    captions.forEach((el, i) => el.classList.toggle('is-on', i === now));
    touch();

    const fold = smooth(span(at, T.fold[0], T.fold[1]));
    return {
      // The hero is off once the cover is solid over it.
      hero: at < T.book[1],
      fold,
      // The same lines in a fraction of the space add up to a glare, so they dim as they fold.
      wire: lerp(1, 0.2, fold),
      env: 1 - smooth(span(at, 0.05, 0.6)),
      pinFade: 1 - span(at, 0, 0.3),
    };
  }

  /* ── Loading ── */

  const pages = Promise.all(
    PLATES.map(async ({ img, gutter }, i) => {
      const el = new Image();
      el.src = DIR + img;
      await el.decode();
      const [left, right] = paintSpread(el, gutter);
      book.setSpread(i, left, right);
    })
  ).catch((err) => console.error('[VINCI] sketchbook pictures failed:', err));

  /**
   * Runs the book through its real poses behind the preloader, so every texture is uploaded
   * and every shader compiled before anyone scrolls.
   */
  async function warm() {
    // The cover is lettered in Inter; the canvas needs it loaded.
    await Promise.all([
      pages,
      ...[300, 600, 700].map((w) => document.fonts.load(`${w} 40px Inter`)),
    ]);
    book.setCover(paintCover(wire, book.coverAspect));
    warming = true;
    book.light(1);
    book.lay();
    await book.compile();
    for (const open of [0, 0.4, 1, 1]) {
      cover.t = open;
      leaves.forEach((leaf, i) => (leaf.t = clamp01(open * 1.6 - i * 0.05)));
      draw();
      await new Promise((r) => requestAnimationFrame(r));
    }
    cover.t = 0;
    leaves.forEach((leaf) => (leaf.t = 0));
    warming = false;
    update(lastY);
  }

  return {
    warm,
    layout,
    update,
    /** The hero house, projected flat (ui/cover-print.js), for the cover. */
    setWire(w) {
      wire = w;
    },
    /** The cover drawing's place on screen (centre and size, px), once the book is pinned. */
    landing() {
      if (!wire || !L) return null;
      const b = coverArtBox(wire, book.coverAspect);
      book.view(shotAt(0));
      const p = book.onCover(b.x - b.w / 2, b.y - b.h / 2);
      const q = book.onCover(b.x + b.w / 2, b.y + b.h / 2);
      return {
        x: ((p.x + q.x) / 2) * L.vw,
        y: ((p.y + q.y) / 2) * L.vh,
        w: (q.x - p.x) * L.vw,
        h: (q.y - p.y) * L.vh,
      };
    },
  };
}
