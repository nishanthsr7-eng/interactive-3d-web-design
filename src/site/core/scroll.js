/**
 * Smooth scrolling (Lenis) wired into GSAP's ScrollTrigger.
 */

import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

let lenis = null;

/** Honoured by initScroll and by main.js's preloader floor. */
export const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initScroll() {
  lenis = new Lenis({
    // A damped follow (frame-rate independent) instead of a fixed 1.1 s ease per wheel
    // tick: it answers the wheel at once and settles in about a third of a second, so
    // the page stays smooth without trailing the hand.
    lerp: 0.12,
    // Smoothing is the page's biggest single piece of motion. Turning it off
    // hands scrolling back to the browser while leaving Lenis in place, so
    // ScrollTrigger and scrollTo() below keep working unchanged.
    smoothWheel: !REDUCED_MOTION,
    wheelMultiplier: 0.9,
    touchMultiplier: 1.5,
  });

  lenis.on('scroll', ScrollTrigger.update);

  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);

  return lenis;
}

export function scrollTo(target, opts = {}) {
  lenis?.scrollTo(target, { duration: REDUCED_MOTION ? 0 : 1.6, ...opts });
}

export function stopScroll() {
  lenis?.stop();
}

export function startScroll() {
  lenis?.start();
}

export { gsap, ScrollTrigger, SplitText };
