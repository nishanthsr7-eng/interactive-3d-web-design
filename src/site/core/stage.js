/**
 * The shared 3D stage.
 *
 * One WebGLRenderer, one Scene, one PerspectiveCamera for the entire page.
 * Every 3D act contributes a THREE.Group and registers itself here; acts are
 * activated and deactivated by scroll range. Because there is only ever one
 * camera, an act can hand the camera to the next one and the move reads as a
 * continuous flight rather than a cut.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { gsap } from './scroll.js';
import { createGovernor } from './quality.js';

export const stage = {
  renderer: null,
  scene: null,
  camera: null,
  composer: null,
  clock: new THREE.Clock(),
  acts: new Map(),
  pointer: new THREE.Vector2(),
  /** Smoothed pointer, what parallax should actually follow. */
  pointerEased: new THREE.Vector2(),
  size: { w: 0, h: 0, dpr: 1 },
};

let bloomPass = null;

/* What a slower GPU gives up, in order: the bloom, which is barely there on the hero and
   the most expensive thing on the page, then some resolution. */
const QUALITY = [
  { bloom: true, scale: 1 },
  { bloom: false, scale: 1 },
  { bloom: false, scale: 0.75 },
];
let watching = false;
const governor = createGovernor(QUALITY.length, (level) => {
  bloomPass.enabled = QUALITY[level].bloom;
  resize();
});

/** Start judging frame times. Called once loading is over, so its stalls don't count. */
export function watchFrameRate() {
  watching = true;
}

export function initStage(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 2.2, 16);

  stage.renderer = renderer;
  stage.scene = scene;
  stage.camera = camera;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.75, 0.22);
  composer.addPass(bloomPass);

  composer.addPass(new OutputPass());
  stage.composer = composer;

  resize();
  window.addEventListener('resize', resize);

  window.addEventListener('pointermove', (e) => {
    stage.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    stage.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
  });

  return stage;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Cap DPR: at 2x the bloom pass alone costs more than it returns. 1.5:
  // a thin glowing wireframe gains nothing visible past it, and it is a quarter less fill.
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * QUALITY[governor.level].scale;

  stage.size = { w, h, dpr };
  stage.renderer.setPixelRatio(dpr);
  stage.renderer.setSize(w, h, false);
  stage.composer.setPixelRatio(dpr);
  stage.composer.setSize(w, h);
  bloomPass?.setSize(w * dpr, h * dpr);

  stage.camera.aspect = w / h;
  stage.camera.updateProjectionMatrix();

  for (const act of stage.acts.values()) act.resize?.(w, h);
}

/**
 * Register a 3D act.
 *
 * @param {string} id
 * @param {{group:THREE.Group, update?:Function, enter?:Function, exit?:Function, resize?:Function, [key: string]: any}} act
 */
export function registerAct(id, act) {
  act.id = id;
  act.active = false;
  act.group.visible = false;
  stage.scene.add(act.group);
  stage.acts.set(id, act);
  return act;
}

export function setActActive(id, active) {
  // Coerce: ScrollTrigger reports isActive as undefined (not false) when a
  // trigger is inactive, and three's projectObject tests `visible === false`
  // strictly — so an undefined here would render the group regardless.
  active = !!active;

  const act = stage.acts.get(id);
  if (!act || act.active === active) return;
  act.active = active;
  act.group.visible = active;
  if (active) act.enter?.();
  else act.exit?.();
}

/** Bloom needs to be dialled back over photographic content. */
export function setBloom(strength, radius = 0.75, threshold = 0.22) {
  if (!bloomPass) return;
  bloomPass.strength = strength;
  bloomPass.radius = radius;
  bloomPass.threshold = threshold;
}

/**
 * On GSAP's ticker rather than a requestAnimationFrame of its own: the ticker runs
 * Lenis (and through it every ScrollTrigger) first, so the frame drawn here is the
 * scroll position of this same frame — a separate rAF could run ahead of the scroll
 * update and draw everything one frame late.
 */
export function startRenderLoop() {
  let renderedIdle = false;
  const tick = (_time, deltaMs) => {
    const dt = Math.min(stage.clock.getDelta(), 0.05);
    const t = stage.clock.elapsedTime;

    stage.pointerEased.x += (stage.pointer.x - stage.pointerEased.x) * 0.055;
    stage.pointerEased.y += (stage.pointer.y - stage.pointerEased.y) * 0.055;

    // Reconcile activation from scroll position rather than trusting callbacks.
    // ScrollTrigger can skip onToggle across a large instant jump, and its
    // `isActive` is not true at the exact start boundary — which would leave
    // the hero hidden at scroll 0. An inclusive range test avoids both.
    const y = window.scrollY;
    for (const act of stage.acts.values()) {
      if (!act.trigger) continue;
      setActActive(act.id, y >= act.trigger.start && y <= act.trigger.end);
    }

    let anyActive = false;
    for (const act of stage.acts.values()) {
      if (!act.active) continue;
      anyActive = true;
      act.update?.(dt, t);
    }

    // With every act switched off the canvas is blank (and faded out), but
    // the composer's bloom passes still cost a full-screen GPU workload per
    // frame — enough to make the DOM sections below scroll less smoothly on
    // laptop GPUs. Render one final empty frame to clear it, then idle.
    if (anyActive || !renderedIdle) stage.composer.render();
    if (anyActive && watching) governor.sample(deltaMs);
    renderedIdle = !anyActive;
  };
  gsap.ticker.add(tick);
}

/**
 * Compile every shader the stage will draw (off the main thread where the driver
 * allows it), then draw one frame, so the first visible frame does no one-off work.
 */
export async function prepareStage() {
  // Compiled for the composer's target, which is where the scene is really drawn.
  stage.renderer.setRenderTarget(stage.composer.readBuffer);
  const compiled = stage.renderer.compileAsync(stage.scene, stage.camera);
  stage.renderer.setRenderTarget(null);
  await compiled;
  stage.composer.render();
}

export { THREE };
