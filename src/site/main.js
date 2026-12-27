/**
 * VINCI Builders — boot sequence and scroll choreography.
 *
 * Structure follows vertex3d.asia: the Hero is one continuous camera move
 * around a single 3D object (the house). The Sketchbook then takes that same
 * drawing over — it folds down into the print on a book's cover — and Trust,
 * Statement and Contact follow.
 */

import { isSupported, showGate } from './core/gate.js';
import {
  initScroll,
  gsap,
  ScrollTrigger,
  stopScroll,
  startScroll,
  scrollTo,
  REDUCED_MOTION,
} from './core/scroll.js';
import {
  initStage,
  startRenderLoop,
  prepareStage,
  watchFrameRate,
  setActActive,
  setBloom,
  stage,
  THREE,
} from './core/stage.js';
import { initCursor } from './core/cursor.js';
import { createHeroModel } from './scenes/hero-model.js';
import { loadModelWireframe } from './scenes/model-wire.js';
import { createBackdrop } from './scenes/backdrop.js';
import { initForm } from './ui/form.js';
import { initReveal, revealHero, revealSectionHeadlines, initScrollRipple } from './ui/reveal.js';
import { initSketchbook } from './ui/sketchbook.js';
import { projectWire } from './ui/cover-print.js';
import { initLampGlow } from './ui/lamp-glow.js';
import { initNav } from './ui/nav.js';

const acts = {};

const BACKDROP_LAYERS = ['horizon', 'pulse', 'blueprint', 'skyline', 'reflect', 'vignette'];

// The hero camera is shared by two drivers: the load-time fly-through
// (`intro`, 0 -> 1) and the hero ScrollTrigger (`heroP`). Both write here and
// call applyHeroCamera(), which blends them, so neither can stomp the other —
// previously a scroll update during the intro snapped the camera straight to
// the wide shot and the fly-through was simply never seen. `fold` (0 -> 1) is
// the sketchbook handoff shrinking the house onto the book's cover.
const heroCam = { intro: 0, heroP: 0, fold: 0 };

// Where the cover drawing is seen from, relative to the middle of the house: a
// long, slightly raised three-quarter view, which flattens it like an elevation.
const COVER_VIEW = [-15, 7, 38];

/** The house as printed on the cover: { view, wire }. Set once the model loads. */
/** @type {null | {view: {position: number[], lookAt: number[]}, wire: ReturnType<typeof projectWire>}} */
let print = null;

/** The sketchbook controller (ui/sketchbook.js); null if its markup is missing. */
let sketch = null;

/* HERO — the fly-through plays on load (runIntro) and lands on cameraRest;
   scroll continues forward from that same anchor into a slow push/orbit.
   Set by wireTimeline() once the hero act exists. */
let HERO_END = null;

// The intro always starts from the top of the page. With the browser's
// default "auto" restoration, a refresh while scrolled lands mid-hero (or
// further), the hero trigger takes the camera immediately, and the intro is
// lost. Set before anything measures scroll, and before the load event, which
// is when browsers apply a restored position. Through ScrollTrigger, not
// history directly: it snapshots history.scrollRestoration when registered
// and writes that snapshot back (plus its own remembered offsets) on every
// refresh, which silently put "auto" back.
ScrollTrigger.clearScrollMemory('manual');
window.scrollTo(0, 0);

boot().catch((err) => {
  console.error('[VINCI] boot failed:', err);
  /** @type {any} */ (window).__vinciBootError = err;
});

async function boot() {
  document.getElementById('year').textContent = String(new Date().getFullYear());

  if (!isSupported()) {
    showGate();
    return;
  }

  // A window that starts wide enough can still be resized narrower than the
  // gate's floor afterward (e.g. dragging it onto a smaller monitor) — catch
  // that instead of leaving an unsupported layout running silently.
  let gated = false;
  window.addEventListener('resize', () => {
    if (!gated && !isSupported()) {
      gated = true;
      showGate();
    }
  });

  document.documentElement.classList.add('is-locked');
  startPreloaderAnimation();

  initScroll();
  stopScroll();
  const loader = startPreloader();

  // The hero wireframe loads in the background from a small baked bin/json
  // pair; the fly-through intro waits for it separately, right before it plays.
  const heroModelPromise = loadModelWireframe().then((m) => {
    loader.set('wire', 1);
    return m;
  });
  // Fonts and every image the page asked for (the gallery's photos included), so
  // nothing pops in or decodes mid-scroll once the curtain lifts.
  const pagePromise = Promise.all([document.fonts.ready, windowLoaded()]).then(() =>
    loader.set('page', 1)
  );

  initStage(document.getElementById('gl-canvas'));
  initCursor();
  initScrollRipple();

  acts.hero = createHeroModel();

  acts.hero.setCameraForIntro();
  setActActive('hero', true);
  // Matches the hero ScrollTrigger's p=0 value — otherwise the composer's
  // default bloom strength (tuned for the dark walkthrough footage) holds
  // until the first scroll event and blows out anything pale on load.
  setBloom(0.04);
  startRenderLoop();

  initForm();
  sketch = initSketchbook();
  sketch?.layout();
  wireTimeline();
  ScrollTrigger.refresh();

  const heroModel = await heroModelPromise;
  // Attached while still hidden behind the preloader, not after it lifts —
  // otherwise the wireframe used to pop into existence fully-formed the
  // instant the curtain cleared, read as a jarring cut rather than a reveal.
  acts.hero.attachModel(heroModel);
  if (heroModel) {
    // The layers and strength chosen for the hero's backdrop.
    const backdrop = createBackdrop(acts.hero, heroModel);
    for (const layer of BACKDROP_LAYERS) backdrop.set(layer, true);
    backdrop.setIntensity(0.55);

    printCover(heroModel);
  }
  // The backdrop's shaders compile now, behind the curtain, rather than on the
  // first frame after it lifts.
  await prepareStage();
  loader.set('stage', 1);

  await pagePromise;
  await sketch?.warm();
  await loader.finish();
  // Not awaited: the fly-through starts moving the instant the curtain
  // begins lifting, so the model is never seen sitting frozen mid-fade —
  // awaiting here left a static wireframe on screen for the ~1.4s the
  // preloader took to dissolve before any motion began.
  dismissPreloader();

  document.documentElement.classList.remove('is-locked');
  startScroll();
  initReveal();
  revealSectionHeadlines();
  initLampGlow();
  initNav();
  watchFrameRate();
  runIntro();
}

/**
 * The opening beat: the camera pulls back from inside the house to the wide
 * establishing shot while the hero copy resolves alongside it.
 */
async function runIntro() {
  // gsap's ticker runs with lagSmoothing(0), so a tab that is hidden while it
  // boots (refresh, then switch away) would jump the whole tween on return and
  // the visitor would never see it. Hold the start until the page is visible.
  if (document.hidden) {
    await new Promise((resolve) => {
      const onVisible = () => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', onVisible);
        resolve();
      };
      document.addEventListener('visibilitychange', onVisible);
    });
  }

  gsap.to(heroCam, {
    intro: 1,
    duration: REDUCED_MOTION ? 0 : 3.2,
    ease: 'power2.inOut',
    onUpdate: applyHeroCamera,
    onComplete: scrollToInitialHash,
  });

  revealHero();
}

/** A shared #contact / #trust link still lands there, just after the intro. */
function scrollToInitialHash() {
  const id = window.location.hash;
  if (id.length < 2) return;
  const target = document.getElementById(id.slice(1));
  if (target) scrollTo(target);
}

/**
 * Camera for the hero act: the intro pose blended toward wherever the hero
 * scroll position says the camera should be.
 */
function applyHeroCamera() {
  const { cameraIntro, cameraRest } = acts.hero;
  const restPos = lerp3(cameraRest.position, HERO_END.pos, heroCam.heroP);
  const restLook = lerp3(cameraRest.lookAt, HERO_END.look, heroCam.heroP);
  let pos = lerp3(cameraIntro.position, restPos, heroCam.intro);
  let look = lerp3(cameraIntro.lookAt, restLook, heroCam.intro);
  const { camera } = stage;
  const { fold } = heroCam;
  if (print && fold > 0) {
    pos = lerp3(pos, print.view.position, fold);
    look = lerp3(look, print.view.lookAt, fold);
  }
  camera.position.set(...pos);
  camera.lookAt(...look);
  camera.updateProjectionMatrix();
  if (print && fold > 0) foldOntoCover(fold);
}

/** Fixes the cover's viewpoint and hands the book the house as seen from it. */
function printCover(model) {
  if (!sketch) return;
  const { group, bounds } = acts.hero;
  group.updateMatrixWorld(true);
  const centre = group.localToWorld(bounds.getCenter(new THREE.Vector3())).toArray();
  const view = { position: centre.map((c, i) => c + COVER_VIEW[i]), lookAt: centre };
  print = { view, wire: projectWire(model.positions, group.matrixWorld, view) };
  sketch.setWire(print.wire);
}

/**
 * Shrinks and shifts the finished picture (not the camera), so that at fold 1 the
 * house covers its own print on the book, line for line.
 */
function foldOntoCover(fold) {
  const to = sketch?.landing();
  if (!to) return;
  const { camera } = stage;
  const { wire } = print;
  const ky = 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const kx = ky / camera.aspect;
  // The canvas as laid out: whether 100vw includes the scrollbar depends on the browser.
  const { clientWidth: vw, clientHeight: h } = stage.renderer.domElement;
  const end = {
    sx: to.w / (wire.w * kx * (vw / 2)),
    sy: to.h / (wire.h * ky * (h / 2)),
  };
  const x = (2 * to.x) / vw - 1;
  const y = 1 - (2 * to.y) / h;
  // Scale eases by ratio, so the house shrinks at an even rate.
  const sx = Math.pow(end.sx, fold);
  const sy = Math.pow(end.sy, fold);
  const ox = (x - end.sx * kx * wire.x) * fold;
  const oy = (y - end.sy * ky * wire.y) * fold;
  // prettier-ignore
  const m = new THREE.Matrix4().set(
    sx, 0, 0, ox,
    0, sy, 0, oy,
    0, 0, 1, 0,
    0, 0, 0, 1
  );
  camera.projectionMatrix.premultiply(m);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/* ── Preloader ─────────────────────────────────────────────────────────── */

function startPreloaderAnimation() {
  const paths = /** @type {NodeListOf<SVGGeometryElement>} */ (
    document.querySelectorAll('.preloader__mark .pl-line')
  );
  paths.forEach((p) => {
    const len = p.getTotalLength();
    p.style.setProperty('--len', String(len));
  });

  gsap.to('.preloader__mark .pl-line', {
    strokeDashoffset: 0,
    duration: 1.5,
    stagger: 0.14,
    ease: 'power2.inOut',
  });
}

/** What each part of the load is worth on the counter. */
const LOAD_WEIGHTS = { wire: 0.35, stage: 0.25, page: 0.4 };

/**
 * The preloader's counter. Each part reports 0 -> 1 as it goes; the number eases
 * toward the weighted total every frame, so it climbs smoothly instead of jumping
 * from report to report, and keeps creeping on slowly through a long single step
 * (a shader compile, say) so it never sits still. It stops at 99 and only shows 100
 * once finish() is called, when everything really is ready.
 *
 * A floor under the duration: on a fast connection everything resolves almost
 * instantly, which used to cut the mark's draw-on animation short and dismiss
 * before it read as a "load" at all. Under reduced motion the draw-on animation the
 * floor exists to protect is not playing, so the floor is just a wait — a beat.
 */
function startPreloader() {
  const MIN_PRELOAD_MS = REDUCED_MOTION ? 300 : 2400;
  const el = document.getElementById('preloader-pct');
  const fill = document.getElementById('preloader-fill');
  const parts = { wire: 0, stage: 0, page: 0 };
  const t0 = performance.now();
  let shown = 0;
  let written = -1;
  let finishing = false;
  /** @type {(value?: any) => void} */
  let done = () => {};

  const write = (v) => {
    if (v === written) return;
    written = v;
    if (el) el.textContent = String(v);
    if (fill) fill.style.transform = `scaleX(${v / 100})`;
  };

  const tick = (_time, deltaMs) => {
    const elapsed = performance.now() - t0;
    let real = 0;
    for (const k in parts) real += LOAD_WEIGHTS[k] * parts[k];
    const creep = 0.9 * (1 - Math.exp(-elapsed / 6000));
    const floor = 1 - Math.pow(1 - Math.min(1, elapsed / MIN_PRELOAD_MS), 2);
    const goal = 99 * Math.min(Math.max(real, creep), floor, 1);
    const k = 1 - Math.exp(-(deltaMs / 1000) * (finishing ? 6 : 3));
    shown += (goal - shown) * k;
    if (finishing && elapsed >= MIN_PRELOAD_MS && shown > 98.6) {
      write(100);
      gsap.ticker.remove(tick);
      done();
      return;
    }
    write(Math.min(99, Math.floor(shown)));
  };
  gsap.ticker.add(tick);

  return {
    /** @param {keyof typeof parts} part  @param {number} v  0 -> 1 */
    set(part, v) {
      parts[part] = Math.max(parts[part], Math.min(1, v));
    },
    /** Everything is ready: run the counter out to 100, then resolve. */
    finish() {
      for (const k in parts) parts[k] = 1;
      finishing = true;
      return new Promise((resolve) => (done = resolve));
    },
  };
}

function windowLoaded() {
  return document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
}

function dismissPreloader() {
  return gsap
    .timeline()
    .to('.preloader__inner', { autoAlpha: 0, y: -14, duration: 0.6, ease: 'power2.in' })
    .to('.preloader', { autoAlpha: 0, duration: 0.8, ease: 'power2.inOut' }, '-=0.2')
    .set('.preloader', { display: 'none' })
    .then();
}

/* ── Scroll choreography ───────────────────────────────────────────────── */

function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function wireTimeline() {
  const { position: heroPos, lookAt: heroLook } = acts.hero.cameraRest;

  HERO_END = {
    pos: [heroPos[0] + 1.6, heroPos[1] - 2.2, heroPos[2] - 13],
    look: [heroLook[0] - 1.4, heroLook[1] - 0.4, heroLook[2]],
  };
  // Not assigned to acts.hero.trigger: that property drives stage.js's
  // per-frame auto-activation reconcile, which would deactivate the hero
  // group the instant scroll passes this section — activation here is fully
  // manual instead (see the sketchbook fade-out below).
  // scrub: true — Lenis already smooths the scroll itself; a scrub lag on top
  // of it made the camera trail the page and feel floaty. The sketchbook
  // trigger starts exactly where this one ends, so only one of them ever
  // drives the camera.
  ScrollTrigger.create({
    trigger: '#hero',
    start: 'top top',
    end: 'bottom bottom',
    scrub: true,
    onUpdate(self) {
      const p = self.progress;
      heroCam.heroP = p;
      applyHeroCamera();
      setBloom(0.04 * (1 - p * 0.5));
    },
  });

  wireSketchbookHandoff();

  // Anchor links go through Lenis so they inherit the smooth scroll.
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      scrollTo(target);
    });
  });
}

/* ── Hero -> sketchbook: from drawing to delivery ──────────────────────── */

/* The house shrinks to the middle of the screen and flattens into the
   drawing on the book's cover. sketchbook.js owns the timing — this one
   trigger feeds it the scroll position and applies what it returns to the
   hero, so nothing else ever writes the camera during the handoff. */
function wireSketchbookHandoff() {
  if (!sketch) return;
  const heroPin = /** @type {HTMLElement} */ (document.querySelector('.hero__pin'));

  // The section's height comes from its own timeline (in viewport heights),
  // so it is laid out again before ScrollTrigger measures anything.
  ScrollTrigger.addEventListener('refreshInit', () => sketch.layout());

  ScrollTrigger.create({
    trigger: '#sketchbook',
    start: 'top bottom',
    end: 'bottom bottom',
    scrub: true,
    onUpdate(self) {
      const state = sketch.update(self.progress * (self.end - self.start));
      // .hero__pin::before's legibility gradient has to be gone before the
      // book arrives (see the CSS comment on it).
      heroPin.style.setProperty('--hero-pin-fade', String(state.pinFade));
      heroCam.fold = state.fold;
      applyHeroCamera();
      acts.hero.state.env = state.env;
      acts.hero.state.opacity = state.wire;
      setBloom(0.02 * state.wire);
      // The backdrop follows the hero on and off, so the render loop idles.
      setActActive('hero', state.hero);
      setActActive('backdrop', state.hero);
    },
  });
}
